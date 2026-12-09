/**
 * Does the first fade on iOS start with a gap? A fade needs Web Audio on iOS (it ignores element
 * volume), and audioq creates its AudioContext the first time it routes a sound, which is when the
 * first fade starts. These runs play music, then 1.5 s later route it through Web Audio and fade it
 * out over 2 s, either with a context created at that moment ("cold", what audioq does now) or one
 * created and resumed during the tap ("warm"). The page asks what was heard; the report also has
 * the context's state changes and the playback position around the switch.
 */
import { createAudioQueue, destroyAllChannels, getCurrentAudioInfo, pauseWithFade, queueAudio } from 'audioq/queue';
import { FadeType } from 'audioq';
import { backgroundMusic } from '../audio/audioFilesAndUtils';
import { Experiment, ExperimentResult } from './experiments';

const FADE_AT_MS: number = 1500;
const FADE_MS: number = 2000;
/** Position samples are taken this often from shortly before the fade until it ends. */
const SAMPLE_EVERY_MS: number = 50;

const ANSWERS: readonly string[] = ['Smooth fade', 'A brief gap before the fade', 'Something else'];

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

interface Sample {
  currentTimeMs: number;
  durationMs: number;
  paused: boolean;
  readyState: number;
  wallMs: number;
}

/** Records the position every SAMPLE_EVERY_MS until `stop` is called. */
const sampler = (position: () => number, start: number): { samples: Sample[]; stop: () => void } => {
  const samples: Sample[] = [];
  const timer = setInterval(() => {
    samples.push({
      currentTimeMs: position(),
      durationMs: -1,
      paused: false,
      readyState: 4,
      wallMs: Math.round(performance.now() - start)
    });
  }, SAMPLE_EVERY_MS);
  return { samples, stop: (): void => clearInterval(timer) };
};

/** The longest time the position stood still, from the fade's start on (ms). */
const longestStall = (samples: Sample[]): number => {
  let longest = 0;
  let since: number | undefined;
  samples
    .filter((sample) => sample.wallMs >= FADE_AT_MS - SAMPLE_EVERY_MS)
    .forEach((sample, index, list) => {
      const previous = list[index - 1];
      if (previous && sample.currentTimeMs === previous.currentTimeMs) {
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

/**
 * Plays music on a plain element, then at FADE_AT_MS routes it through Web Audio and fades it out
 * with a timer (as audioq does). `warm` creates and resumes the context during the tap instead of
 * at the fade.
 */
const runElementFade = async (id: string, title: string, warm: boolean): Promise<ExperimentResult> => {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const now = (): number => Math.round(performance.now() - start);
  const log: string[] = [];
  let context = warm ? newContext() : undefined;
  const watch = (target: AudioContext): void => {
    log.push(`${now()} ms context created (${target.state})`);
    target.addEventListener('statechange', () => log.push(`${now()} ms context ${target.state}`));
    void target.resume();
  };
  if (context) watch(context);
  const element = new Audio(backgroundMusic);
  element.play().catch(() => undefined);
  const recorder = sampler(() => Math.round(element.currentTime * 1000), start);
  await delay(FADE_AT_MS);
  if (!context) {
    context = newContext();
    if (context) watch(context);
  }
  let runningAfter = -1;
  if (context) {
    const gain = context.createGain();
    context.createMediaElementSource(element).connect(gain);
    gain.connect(context.destination);
    log.push(`${now()} ms routed through Web Audio (context ${context.state})`);
    const fadeStart = performance.now();
    await new Promise<void>((resolve) => {
      const timer = setInterval(() => {
        const progress = Math.min(1, (performance.now() - fadeStart) / FADE_MS);
        gain.gain.value = 1 - progress;
        if (runningAfter < 0 && context?.state === 'running') runningAfter = now();
        if (progress >= 1) {
          clearInterval(timer);
          resolve();
        }
      }, 16);
    });
  }
  element.pause();
  recorder.stop();
  void context?.close();
  const stall = longestStall(recorder.samples);
  return {
    clips: [],
    durationMs: now(),
    id,
    log,
    samples: recorder.samples,
    startedAt,
    summary: `${warm ? 'context started in the tap' : 'context created at the fade'}; position stood still for up to ${stall} ms after the fade began${runningAfter >= 0 ? `; context running at ${runningAfter} ms` : ''}`,
    title
  };
};

/** The same through audioq: music at full volume, then pauseWithFade 1.5 s in. */
const runAudioqFade = async (): Promise<ExperimentResult> => {
  const startedAt = new Date().toISOString();
  const start = performance.now();
  const queue = createAudioQueue({ logger: null });
  void queueAudio(queue, backgroundMusic);
  const recorder = sampler(() => Math.round(getCurrentAudioInfo(queue, 0)?.currentTime ?? 0), start);
  await delay(FADE_AT_MS);
  await pauseWithFade(queue, FadeType.Linear, 0, FADE_MS);
  recorder.stop();
  await destroyAllChannels(queue);
  const stall = longestStall(recorder.samples);
  return {
    clips: [],
    durationMs: Math.round(performance.now() - start),
    id: 'fade-audioq',
    log: [],
    samples: recorder.samples,
    startedAt,
    summary: `audioq pauseWithFade; position stood still for up to ${stall} ms after the fade began`,
    title: 'First fade: audioq'
  };
};

export const FADE_START_EXPERIMENTS: readonly Experiment[] = [
  {
    description:
      'Music, then 1.5 s in a 2 s fade-out through Web Audio with an AudioContext created at that moment (what audioq does for the first fade). Reload the page before running it again.',
    id: 'fade-cold-context',
    run: () => runElementFade('fade-cold-context', 'First fade: context created at the fade', false),
    title: 'First fade: context created at the fade'
  },
  {
    description: 'The same, but the AudioContext is created and started during your tap, before the music begins.',
    id: 'fade-warm-context',
    run: () => runElementFade('fade-warm-context', 'First fade: context started in the tap', true),
    title: 'First fade: context started in the tap'
  },
  {
    description: 'audioq as it is: music at full volume, then pauseWithFade 1.5 s in. Reload the page first so it is the first fade.',
    id: 'fade-audioq',
    run: runAudioqFade,
    title: 'First fade: audioq'
  }
].map((experiment) => ({ ...experiment, answers: ANSWERS, askWhatYouHeard: true }));
