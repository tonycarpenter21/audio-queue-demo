/**
 * Can the first fade on iOS avoid its gap by handing off to a second element? Routing a playing
 * element through Web Audio makes iOS stall it for 150-500 ms (see fadeStartExperiments). An
 * element routed before it starts plays without that stall. These runs play music on a plain
 * element ("A"), then 1.5 s in start a twin ("B") of the same file, routed through Web Audio at gain
 * 0 before it plays, line it up with A (by nudging B's playback rate while it is silent), then mute
 * A and fade B out over 2 s. A itself is never routed, so it would keep lock-screen playback. A
 * control run starts the twin silently and never switches, to see whether starting it disturbs A.
 */
import { backgroundMusic } from '../audio/audioFilesAndUtils';
import { Experiment, ExperimentResult } from './experiments';

const SWITCH_AT_MS: number = 1500;
const FADE_MS: number = 2000;
const SAMPLE_EVERY_MS: number = 50;
/** B is started this far ahead of A, roughly what an element takes to start playing. */
const START_LEAD_S: number = 0.3;
/** Wait after B starts before trusting its clock (iOS stands it still ~100 ms after starting). */
const SETTLE_MS: number = 400;
/** Close enough to switch (ms). */
const ALIGNED_WITHIN_MS: number = 10;
/** Give up lining up after this long, and switch anyway. */
const ALIGN_TIMEOUT_MS: number = 4000;

const SWITCH_ANSWERS: readonly string[] = [
  'Smooth fade',
  'A gap before the fade',
  'A small skip or echo where the fade began',
  'Something else'
];
const CONTROL_ANSWERS: readonly string[] = ['Music never stopped', 'A gap or stutter', 'Something else'];

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Resolves on the element's event, or after timeoutMs; true if the event came. */
const once = (element: HTMLAudioElement, type: string, timeoutMs: number): Promise<boolean> =>
  new Promise((resolve) => {
    const timer = setTimeout(() => {
      element.removeEventListener(type, onEvent);
      resolve(false);
    }, timeoutMs);
    const onEvent = (): void => {
      clearTimeout(timer);
      resolve(true);
    };
    element.addEventListener(type, onEvent, { once: true });
  });

interface Sample {
  currentTimeMs: number;
  durationMs: number;
  paused: boolean;
  readyState: number;
  wallMs: number;
}

/** The longest time a position stood still between two wall-clock times (ms). */
const longestStall = (samples: Sample[], from: number, to: number): number => {
  let longest = 0;
  let since: number | undefined;
  samples
    .filter((sample) => sample.wallMs >= from && sample.wallMs <= to)
    .forEach((sample, index, list) => {
      const previous = list[index - 1];
      if (previous && !sample.paused && sample.currentTimeMs === previous.currentTimeMs) {
        since ??= previous.wallMs;
        longest = Math.max(longest, sample.wallMs - since);
      } else {
        since = undefined;
      }
    });
  return longest;
};

const newContext = (): AudioContext | undefined => {
  const scope = window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext };
  const Context = scope.AudioContext ?? scope.webkitAudioContext;
  return Context ? new Context() : undefined;
};

/** How much later Web Audio output is heard than a plain element's (ms), as far as Safari says. */
const contextLatencyMs = (context: AudioContext): number => {
  const latency = context as unknown as { baseLatency?: number; outputLatency?: number };
  return Math.round(((latency.baseLatency ?? 0) + (latency.outputLatency ?? 0)) * 1000);
};

interface HandoffOptions {
  /** Create and resume the AudioContext in the tap, instead of when the twin is needed. */
  warm: boolean;
  /** Mute A and fade B out; false keeps A audible and B silent (control). */
  switchToTwin: boolean;
}

const runHandoff = async (id: string, title: string, options: HandoffOptions): Promise<ExperimentResult> => {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const now = (): number => Math.round(performance.now() - start);
  const log: string[] = [];
  const watch = (target: AudioContext): void => {
    log.push(`${now()} ms context created (${target.state})`);
    target.addEventListener('statechange', () => log.push(`${now()} ms context ${target.state}`));
    void target.resume();
  };
  let context = options.warm ? newContext() : undefined;
  if (context) watch(context);

  const plain = new Audio(backgroundMusic);
  plain.play().catch((error: unknown) => log.push(`${now()} ms A play() rejected: ${String(error)}`));
  const twin: { element?: HTMLAudioElement } = {};
  const samplesA: Sample[] = [];
  const samplesB: Sample[] = [];
  const sample = (element: HTMLAudioElement, into: Sample[]): void => {
    into.push({
      currentTimeMs: Math.round(element.currentTime * 1000),
      durationMs: Number.isFinite(element.duration) ? Math.round(element.duration * 1000) : -1,
      paused: element.paused,
      readyState: element.readyState,
      wallMs: now()
    });
  };
  const sampler = setInterval(() => {
    sample(plain, samplesA);
    if (twin.element) sample(twin.element, samplesB);
  }, SAMPLE_EVERY_MS);

  await delay(SWITCH_AT_MS);
  context ??= newContext();
  if (!context) {
    clearInterval(sampler);
    plain.pause();
    return { clips: [], durationMs: now(), id, log: ['no AudioContext'], samples: samplesA, startedAt, summary: 'no Web Audio', title };
  }
  if (!options.warm) watch(context);
  const latencyMs = contextLatencyMs(context);
  log.push(`${now()} ms context latency ${latencyMs} ms (base + output, as reported)`);

  const element = new Audio();
  element.preload = 'auto';
  element.src = backgroundMusic;
  const gain = context.createGain();
  gain.gain.value = 0;
  context.createMediaElementSource(element).connect(gain);
  gain.connect(context.destination);
  twin.element = element;
  const requestedAt = now();
  log.push(`${requestedAt} ms twin B created and routed at gain 0 (A at ${Math.round(plain.currentTime * 1000)} ms)`);

  if (!(await once(element, 'loadedmetadata', 3000))) log.push(`${now()} ms B loadedmetadata timed out`);
  element.currentTime = plain.currentTime + START_LEAD_S;
  element.play().catch((error: unknown) => log.push(`${now()} ms B play() rejected: ${String(error)}`));
  if (!(await once(element, 'playing', 3000))) log.push(`${now()} ms B playing timed out`);
  log.push(`${now()} ms B playing`);
  await delay(SETTLE_MS);

  // B position minus A position, minus how much later B is heard: 0 means they sound together.
  const offset = (): number => Math.round((element.currentTime - plain.currentTime) * 1000) - latencyMs;
  const alignStart = performance.now();
  const offsets: string[] = [];
  let seekedAgain = false;
  let current = offset();
  while (performance.now() - alignStart < ALIGN_TIMEOUT_MS) {
    current = offset();
    offsets.push(`${now()}:${current}`);
    if (Math.abs(current) <= ALIGNED_WITHIN_MS) break;
    if (Math.abs(current) > 400 && !seekedAgain) {
      seekedAgain = true;
      element.currentTime = element.currentTime - current / 1000;
      log.push(`${now()} ms B re-seeked by ${-current} ms`);
      await delay(SETTLE_MS);
      continue;
    }
    // Nudge the silent twin: slower if ahead, faster if behind.
    element.playbackRate = current > 0 ? 0.92 : 1.08;
    await delay(SAMPLE_EVERY_MS);
  }
  element.playbackRate = 1;
  const alignedAt = now();
  log.push(`${alignedAt} ms offsets (wall:ms) ${offsets.join(' ')}`);

  if (options.switchToTwin) {
    plain.muted = true;
    gain.gain.value = 1;
    log.push(`${now()} ms switched to B (offset ${current} ms; ${alignedAt - requestedAt} ms after the fade was asked for)`);
    const fadeStart = performance.now();
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        const progress = Math.min(1, (performance.now() - fadeStart) / FADE_MS);
        gain.gain.value = 1 - progress;
        if (progress >= 1) {
          clearInterval(timer);
          resolve();
        }
      }, 16);
    });
  } else {
    await delay(FADE_MS);
  }
  const end = now();
  clearInterval(sampler);
  element.pause();
  plain.pause();
  void context.close();

  const stallA = longestStall(samplesA, requestedAt - SAMPLE_EVERY_MS, options.switchToTwin ? alignedAt : end);
  const stallB = longestStall(samplesB, alignedAt, end);
  log.push(`B positions (wall:ms) ${samplesB.map((s) => `${s.wallMs}:${s.currentTimeMs}`).join(' ')}`);
  const what = options.switchToTwin
    ? `switched ${alignedAt - requestedAt} ms after asking, offset ${current} ms; B stood still up to ${stallB} ms during the fade`
    : 'never switched';
  return {
    clips: [],
    durationMs: end,
    id,
    log,
    samples: samplesA,
    startedAt,
    summary: `${options.warm ? 'context started in the tap' : 'context created at 1.5 s'}; A stood still up to ${stallA} ms while the twin started; ${what}`,
    title
  };
};

export const HANDOFF_EXPERIMENTS: readonly Experiment[] = [
  {
    answers: SWITCH_ANSWERS,
    askWhatYouHeard: true,
    description:
      'Music on a plain element. 1.5 s in, a second copy starts silently through Web Audio, is lined up with the first, then takes over and fades out over 2 s. The fade starts a second or two after 1.5 s; listen for a gap, or a skip or echo where it begins. Reload the page first.',
    id: 'handoff-twin-warm',
    run: () =>
      runHandoff('handoff-twin-warm', 'Fade by handing off to a routed twin (context started in the tap)', {
        switchToTwin: true,
        warm: true
      }),
    title: 'Fade by handing off to a routed twin (context started in the tap)'
  },
  {
    answers: SWITCH_ANSWERS,
    askWhatYouHeard: true,
    description: 'The same, but the AudioContext is created 1.5 s in, when the twin is needed (as audioq would). Reload the page first.',
    id: 'handoff-twin-cold',
    run: () =>
      runHandoff('handoff-twin-cold', 'Fade by handing off to a routed twin (context created at the fade)', {
        switchToTwin: true,
        warm: false
      }),
    title: 'Fade by handing off to a routed twin (context created at the fade)'
  },
  {
    answers: CONTROL_ANSWERS,
    askWhatYouHeard: true,
    description:
      'Control: the silent twin starts 1.5 s in but never takes over; the music should just keep playing, about 5 s in all. Tests whether starting a second, routed element disturbs the first. Reload the page first.',
    id: 'handoff-twin-silent',
    run: () => runHandoff('handoff-twin-silent', 'Silent routed twin started during playback', { switchToTwin: false, warm: false }),
    title: 'Silent routed twin started during playback'
  }
];
