/**
 * Generated sounds as WAV Blobs, the same kind of Blob you get from a recording, a text-to-speech
 * service or a file input.
 */

/** Encodes mono samples (-1 to 1) as a 16-bit PCM WAV Blob. */
function toWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const writeText = (offset: number, text: string): void => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeText(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((value, i) => view.setInt16(44 + i * 2, value * 0x7fff, true));
  return new Blob([buffer], { type: 'audio/wav' });
}

/** Writes a sine tone into `samples` from `startSample`, with 10 ms fades against clicks. */
function writeTone(samples: Float32Array, startSample: number, length: number, frequency: number, sampleRate: number): void {
  const fadeSamples: number = Math.min(length / 2, sampleRate / 100);
  for (let i = 0; i < length && startSample + i < samples.length; i++) {
    const envelope: number = Math.min(1, i / fadeSamples, (length - i) / fadeSamples);
    samples[startSample + i] = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * envelope * 0.4;
  }
}

/** Makes a short sine-wave tone. */
export function createBeep(frequency: number, durationMs: number = 300, sampleRate: number = 44100): Blob {
  const length: number = Math.round((sampleRate * durationMs) / 1000);
  const samples = new Float32Array(length);
  writeTone(samples, 0, length, frequency, sampleRate);
  return toWav(samples, sampleRate);
}

/**
 * Makes a track of `seconds` seconds with a short beep at the start of every second, so it is easy
 * to hear whether it is playing. The last `warningBeeps` beeps are higher, so you hear it ending.
 */
export function createBeepTrack(seconds: number, warningBeeps: number = 5, sampleRate: number = 22050): Blob {
  const samples = new Float32Array(seconds * sampleRate);
  for (let second = 0; second < seconds; second++) {
    const frequency: number = second >= seconds - warningBeeps ? 1320 : 880;
    writeTone(samples, second * sampleRate, Math.round(sampleRate * 0.12), frequency, sampleRate);
  }
  return toWav(samples, sampleRate);
}
