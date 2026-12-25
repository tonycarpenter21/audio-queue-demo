import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, expect, test } from 'vitest';

const { findDeviceTestingCode } = createRequire(import.meta.url)('./device-testing-code.js');

const folder = mkdtempSync(join(tmpdir(), 'demo-build-'));
afterAll(() => rmSync(folder, { force: true, recursive: true }));

/** Writes a build folder: file names (under the folder) and their text. */
const build = (name, files) => {
  const dir = join(folder, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
};

test('a build without the device-testing tools has nothing to report', () => {
  const dir = build('public', {
    'assets/index-abc.js': 'console.log("Queue Management")',
    'assets/index.abc.css': '.app{padding-bottom:var(--recording-panel-height,0)}',
    'assets/music.abc.mp3': 'session-recording',
    'index.html': '<div id="root"></div>'
  });
  expect(findDeviceTestingCode(dir)).toEqual([]);
});

test('the diagnostics page is found by its file name', () => {
  const dir = build('page', { 'assets/DiagnosticsPage-abc.js': 'export{}', 'index.html': '' });
  expect(findDeviceTestingCode(dir)).toEqual(['the file assets/DiagnosticsPage-abc.js']);
});

test.each([
  'Device diagnostics',
  'Device Diagnostics',
  'session-recording',
  'progress-trace',
  'Send recording',
  'diagnostics-item',
  '__qa'
])('code containing "%s" is found, with the file it is in', (text) => {
  const dir = build(`text-${text.replace(/\W/g, '')}`, { 'assets/index-abc.js': `x("${text}")`, 'index.html': '' });
  expect(findDeviceTestingCode(dir)).toEqual([`"${text}" in assets/index-abc.js`]);
});

test('style sheets and pages are searched too', () => {
  const dir = build('styles', { 'assets/index.abc.css': '.diagnostics-item{}', 'index.html': '<a>Device diagnostics</a>' });
  expect(findDeviceTestingCode(dir)).toEqual(['"diagnostics-item" in assets/index.abc.css', '"Device diagnostics" in index.html']);
});

test('a folder that does not exist is an error, not a clean build', () => {
  expect(() => findDeviceTestingCode(join(folder, 'missing'))).toThrow(/no build/i);
});
