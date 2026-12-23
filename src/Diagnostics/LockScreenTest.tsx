/**
 * A lock-screen test with two channels: a beep track on channel 0 (the channel connected to the
 * lock screen) and music on channel 1. Both end on their own at known times, and neither loops,
 * so the same steps give the same result every time. Starting the test turns on the session
 * recording, which logs each lock-screen button press and what the lock screen was told.
 */
import { queueAudio, stopAllAudio } from 'audioq';
import { type JSX, useState } from 'react';
import { backgroundMusic } from '../audio/audioFilesAndUtils';
import { createBeepTrack } from '../audio/beep';
import { recordTestStep, startSessionRecording } from './sessionRecorder';

/** Length of the beep track, in seconds: time to lock the phone, pause and play, then hear it end. */
const BEEP_SECONDS: number = 40;

/** Starts both channels (and the recording), from the tap. */
const startBoth = (): void => {
  startSessionRecording(true);
  void stopAllAudio();
  recordTestStep(`lock-screen test started: beeps on channel 0 (${String(BEEP_SECONDS)} s), music on channel 1`);
  void queueAudio(createBeepTrack(BEEP_SECONDS), 0, {
    metadata: { artist: 'audioq diagnostics', title: `Beeps (channel 0, ${String(BEEP_SECONDS)} s)` }
  });
  void queueAudio(backgroundMusic, 1, { metadata: { artist: 'audioq diagnostics', title: 'Music (channel 1)' } });
};

const stopBoth = (): void => {
  recordTestStep('lock-screen test stopped');
  void stopAllAudio();
};

/** The diagnostics page section for the two-channel lock-screen test. */
function LockScreenTest(): JSX.Element {
  const [started, setStarted] = useState<boolean>(false);
  return (
    <section className="lock-screen-test">
      <h3>Lock screen with two channels</h3>
      <p>
        Plays a beep track on channel 0 (one beep a second for {BEEP_SECONDS} seconds; the last five beeps are higher) and music on channel
        1 at the same time. The lock screen is connected to channel 0. Starting turns on the session recording (the panel at the bottom).
      </p>
      <div className="diagnostics-head">
        <button
          className="button"
          onClick={() => {
            startBoth();
            setStarted(true);
          }}
        >
          {started ? 'Start again' : 'Start'}
        </button>
        <button className="button" disabled={!started} onClick={stopBoth}>
          Stop
        </button>
      </div>
      <ol className="diagnostics-list">
        <li>
          Tap <strong>Start</strong>. You hear beeps and music.
        </li>
        <li>
          Lock the phone straight away. On the lock screen, press <strong>pause</strong>: both should stop. Count to three, then press{' '}
          <strong>play</strong>: both should continue. (Waiting longer is a separate test, below.)
        </li>
        <li>
          Stay on the lock screen and let the beeps run out (higher beeps, then no more). The music keeps playing. Look at the lock screen:
          which title, and a play or a pause button?
        </li>
        <li>Press the lock-screen button once and note what the music does. Press it again and note it.</li>
        <li>
          Unlock, write what you saw in the panel (for example “after the beeps ended it showed play; pressing it did nothing”), and tap{' '}
          <strong>Send recording</strong>.
        </li>
      </ol>
      <p>
        <strong>Separate test, a long pause:</strong> tap <strong>Start again</strong>, lock, press <strong>pause</strong>, and wait 30
        seconds before pressing <strong>play</strong>. Note whether both continue, whether the lock screen switches to another app, and what
        you hear when you unlock. Send that recording on its own.
      </p>
    </section>
  );
}

export default LockScreenTest;
