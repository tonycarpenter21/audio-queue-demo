/* eslint-disable no-console -- the recorder passes audioq's log on to the console, like the default logger */
/**
 * Records a whole testing session for device QA: audioq's debug log (events, lock-screen button
 * presses, and pauses or plays the OS made by itself), page lifecycle events (locking the phone,
 * switching apps), and every channel's position and what the lock screen was told every second.
 * Turned on by opening any demo page with `?record` (the diagnostics page links to it), or by a
 * diagnostics test that needs it. A small panel at the bottom of the page sends the recording, with
 * a note of what you did and heard, to the computer running `npm run phone`.
 */
import { getAllChannelsInfo, setQueueConfig } from 'audioq';
import type { AudioInfo } from 'audioq';
import { downloadReport, postReport } from './report';

/** One line of the recording. `t` is milliseconds since recording started. */
interface RecordedEvent {
  data?: unknown;
  kind: 'audioq' | 'page' | 'position' | 'test';
  t: number;
  text: string;
  time: string;
}

const MAX_EVENTS: number = 3000;
const POSITION_EVERY_MS: number = 1000;
const PAGE_EVENTS: readonly string[] = ['pagehide', 'pageshow', 'focus', 'blur', 'freeze', 'resume'];

/**
 * Read once at startup (the app's redirects drop the query string), and only in device-testing
 * builds (npm run phone sets VITE_DEVICE_QA).
 */
const requestedAtStartup: boolean =
  import.meta.env.VITE_DEVICE_QA === 'true' && typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('record');

/** Sent on `window` when a recording starts, for the debug console's button. */
export const RECORDING_STARTED_EVENT: string = 'audioq-demo:recording-started';

let started = false;
let events: RecordedEvent[] = [];

/**
 * Whether audioq's event lines also go to the browser's console, and so to the on-page debug
 * console, while a recording runs. The debug console's "audioq events" button sets it; the
 * recording gets every line either way.
 */
let eventsShownInConsole: boolean = requestedAtStartup;
const start = typeof performance === 'undefined' ? 0 : performance.now();

const record = (kind: RecordedEvent['kind'], text: string, data?: unknown): void => {
  if (events.length >= MAX_EVENTS) events.shift();
  events.push({
    kind,
    t: Math.round(performance.now() - start),
    text,
    time: new Date().toISOString().slice(11, 23),
    ...(data === undefined ? {} : { data })
  });
};

/** A position line for every channel with audio, written only when something changed (and once a minute regardless). */
let lastPosition = '';
let lastPositionAt = 0;
const describeChannel = (info: AudioInfo, channel: number): string =>
  `channel ${channel}: ${info.fileName} ${Math.round(info.currentTime)} ms ${info.isPaused ? 'paused' : info.isPlaying ? 'playing' : 'loading'}`;
const samplePosition = (): void => {
  const channels = getAllChannelsInfo().flatMap((info, channel) => (info ? [{ channel, info }] : []));
  const session = 'mediaSession' in navigator ? navigator.mediaSession : undefined;
  const title = session?.metadata?.title;
  const state = session ? `${session.playbackState}${title === undefined ? ', no title' : `, "${title}"`}` : 'n/a';
  const described = channels.map(({ channel, info }) => describeChannel(info, channel)).join('; ');
  const text = `${described === '' ? 'nothing playing' : described}; lock screen: ${state}`;
  const now = performance.now();
  const anyPlaying = channels.some(({ info }) => info.isPlaying);
  // The position moves every second while playing, so compare without it.
  const comparable = text.replace(/ \d+ ms /g, ' ');
  if (comparable === lastPosition && !anyPlaying && now - lastPositionAt < 60000) return;
  lastPosition = comparable;
  lastPositionAt = now;
  record('position', text);
};

const PANEL_STYLE: string =
  'position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;padding:8px;border-radius:8px;' +
  'background:#1f2937;color:#fff;font:13px sans-serif;display:flex;flex-direction:column;gap:6px;box-shadow:0 2px 10px #0008';
const BUTTON_STYLE: string = 'padding:8px;font:14px sans-serif;';

/** An element of the panel. The class names are for the end-to-end checks; the look is `style`. */
const panelElement = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, style: string = ''): HTMLElementTagNameMap[K] => {
  const element = document.createElement(tag);
  element.className = className;
  element.style.cssText = style;
  return element;
};

const panelButton = (className: string, text: string): HTMLButtonElement => {
  const button = panelElement('button', className, BUTTON_STYLE);
  button.textContent = text;
  return button;
};

/** The page keeps this much room at its end, and the dock and the debug console stay above the panel. */
const reserveRoomFor = (panel: HTMLElement): void => {
  const reserve = (): void =>
    document.documentElement.style.setProperty('--recording-panel-height', `${String(panel.offsetHeight + 16)}px`);
  new ResizeObserver(reserve).observe(panel);
  reserve();
};

/**
 * The floating panel. Plain DOM, outside React. From the top: what is being recorded (always, so a
 * recording that follows a send shows as running), what became of the last send, a note field,
 * Send, and Download once a send has failed (no computer to send to).
 */
const showPanel = (): void => {
  const panel = panelElement('div', 'recording-panel', PANEL_STYLE);
  const status = panelElement('div', 'recording-status');
  const result = panelElement('div', 'recording-result', 'display:none;');
  const note = panelElement('textarea', 'recording-note', 'width:100%;box-sizing:border-box;font:13px sans-serif;');
  note.placeholder = 'What did you do, and what did you hear? (e.g. "paused on lock screen, opened Messages, audio started by itself")';
  note.rows = 2;
  const send = panelButton('recording-send', 'Send recording');
  const download = panelButton('recording-download', 'Download recording');
  download.style.display = 'none';
  let handedOver = false;
  const refresh = (): void => {
    const name = handedOver ? 'New recording' : 'Recording';
    status.textContent = `● ${name}: ${String(events.length)} events. Do the test, then describe it and send.`;
  };
  const report = (): object => ({ events, kind: 'session-recording', note: note.value });
  /** After a send or a download: says what became of it, and the recording starts over. */
  const startNextRecording = (message: string): void => {
    events = [];
    note.value = '';
    handedOver = true;
    result.textContent = message;
    result.style.display = '';
    refresh();
  };
  send.addEventListener('click', () => {
    void postReport(report()).then((saved) => {
      if (saved.ok) return startNextRecording(saved.message);
      // Nothing is lost: the recording goes on, and can be saved on the device itself
      result.textContent = `${saved.message} Or use Download recording.`;
      result.style.display = '';
      download.style.display = '';
    });
  });
  download.addEventListener('click', () => {
    const fileName = `audioq-recording-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    downloadReport(report(), fileName);
    startNextRecording(`Downloaded: ${fileName}`);
  });
  panel.append(status, result, note, send, download);
  document.body.appendChild(panel);
  reserveRoomFor(panel);
  refresh();
  setInterval(() => {
    if (document.activeElement !== note) refresh();
  }, 1000);
};

/** Adds a line to the recording, e.g. which step of a test was started. */
export const recordTestStep = (text: string): void => {
  if (started) record('test', text);
};

/** Whether the page was opened with `?record`. */
export const recordingRequested = (): boolean => requestedAtStartup;

/** Whether a recording is running (it runs until the page is closed). */
export const isSessionRecording = (): boolean => started;

/** Shows or hides audioq's event lines in the console while a recording runs; the recording keeps them. */
export const setEventsShownInConsole = (shown: boolean): void => {
  eventsShownInConsole = shown;
};

/**
 * Starts recording if the page was opened with `?record`, or always when `always` is true (a
 * diagnostics test that needs a recording). Safe to call more than once.
 */
export const startSessionRecording = (always: boolean = false): void => {
  if (import.meta.env.VITE_DEVICE_QA !== 'true' || (!requestedAtStartup && !always) || started) return;
  started = true;
  // The recording needs audioq's debug log, so it turns it on and keeps it on; the debug console's
  // button only decides whether the event lines are also passed on to the console.
  setQueueConfig({
    debug: true,
    logger: {
      debug: (...args: unknown[]): void => {
        record('audioq', String(args[0]), args[1]);
        if (eventsShownInConsole) console.debug(...args);
      },
      error: (...args: unknown[]): void => {
        record('audioq', `error: ${String(args[0])}`, args[1]);
        console.error(...args);
      },
      warn: (...args: unknown[]): void => {
        record('audioq', `warning: ${String(args[0])}`, args[1]);
        console.warn(...args);
      }
    }
  });
  document.addEventListener('visibilitychange', () => record('page', `page ${document.visibilityState}`));
  PAGE_EVENTS.forEach((type) => window.addEventListener(type, () => record('page', type)));
  setInterval(samplePosition, POSITION_EVERY_MS);
  record('page', `recording started on ${window.location.pathname}`);
  showPanel();
  window.dispatchEvent(new Event(RECORDING_STARTED_EVENT));
};
