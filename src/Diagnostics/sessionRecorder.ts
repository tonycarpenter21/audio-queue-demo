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
import { postReport } from './report';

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

let started = false;
let events: RecordedEvent[] = [];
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

/** The floating panel: event count, a note field and Send. Plain DOM, outside React. */
const showPanel = (): void => {
  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;left:8px;right:8px;bottom:8px;z-index:9999;padding:8px;border-radius:8px;' +
    'background:#1f2937;color:#fff;font:13px sans-serif;display:flex;flex-direction:column;gap:6px;box-shadow:0 2px 10px #0008';
  const status = document.createElement('div');
  const note = document.createElement('textarea');
  note.placeholder = 'What did you do, and what did you hear? (e.g. "paused on lock screen, opened Messages, audio started by itself")';
  note.rows = 2;
  note.style.cssText = 'width:100%;box-sizing:border-box;font:13px sans-serif;';
  const send = document.createElement('button');
  send.textContent = 'Send recording';
  send.style.cssText = 'padding:8px;font:14px sans-serif;';
  const refresh = (message?: string): void => {
    status.textContent = message ?? `● Recording: ${String(events.length)} events. Do the test, then describe it and send.`;
  };
  send.addEventListener('click', () => {
    const body = { events, kind: 'session-recording', note: note.value };
    void postReport(body).then((saved) => {
      if (saved?.ok === true) {
        events = [];
        note.value = '';
      }
      refresh(saved?.message);
    });
  });
  panel.append(status, note, send);
  document.body.appendChild(panel);
  // The page keeps this much room at its end, and the phone layout's dock stays above the panel
  const reserveRoom = (): void =>
    document.documentElement.style.setProperty('--recording-panel-height', `${String(panel.offsetHeight + 16)}px`);
  new ResizeObserver(reserveRoom).observe(panel);
  reserveRoom();
  refresh();
  setInterval(() => {
    if (document.activeElement !== note && status.textContent.startsWith('●')) refresh();
  }, 1000);
};

/** Adds a line to the recording, e.g. which step of a test was started. */
export const recordTestStep = (text: string): void => {
  if (started) record('test', text);
};

/** Whether the page was opened with `?record`. */
export const recordingRequested = (): boolean => requestedAtStartup;

/**
 * Starts recording if the page was opened with `?record`, or always when `always` is true (a
 * diagnostics test that needs a recording). Safe to call more than once.
 */
export const startSessionRecording = (always: boolean = false): void => {
  if (import.meta.env.VITE_DEVICE_QA !== 'true' || (!requestedAtStartup && !always) || started) return;
  started = true;
  // audioq's debug log goes to the recording, and on to the on-page debug console as before.
  setQueueConfig({
    debug: true,
    logger: {
      debug: (...args: unknown[]): void => {
        record('audioq', String(args[0]), args[1]);
        console.debug(...args);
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
};
