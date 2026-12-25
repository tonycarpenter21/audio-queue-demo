/**
 * Finds the device-testing tools (the /diagnostics page, ?trace, ?record) in a build folder. The
 * public site must not have them: validate checks the build that `npm run deploy` would publish,
 * and the deploy itself refuses a folder that contains any.
 */
const fs = require('node:fs');
const path = require('node:path');

/** Texts only the device-testing tools contain: the page, the recorder, the trace, and where they send reports. */
const MARKERS = [
  'Device diagnostics',
  'Device Diagnostics',
  'session-recording',
  'progress-trace',
  'Send recording',
  'diagnostics-item',
  '__qa'
];

/** The file name of the diagnostics page's own chunk and style sheet. */
const PAGE_FILE = /DiagnosticsPage/;
const TEXT_FILE = /\.(js|css|html)$/;

/** Every file under `dir`, as a path relative to it with forward slashes. */
const listFiles = (dir, prefix = '') =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory() ? listFiles(path.join(dir, entry.name), `${prefix}${entry.name}/`) : [`${prefix}${entry.name}`]
    )
    .sort();

/**
 * Where device-testing code shows in the build folder `dir`, one line per find; empty for a
 * public build. Throws when the folder has no build in it.
 */
const findDeviceTestingCode = (dir) => {
  if (!fs.existsSync(path.join(dir, 'index.html'))) throw new Error(`No build in ${dir} (run npm run build).`);
  return listFiles(dir).flatMap((file) => {
    if (PAGE_FILE.test(file)) return [`the file ${file}`];
    if (!TEXT_FILE.test(file)) return [];
    const text = fs.readFileSync(path.join(dir, file), 'utf8');
    return MARKERS.filter((marker) => text.includes(marker)).map((marker) => `"${marker}" in ${file}`);
  });
};

module.exports = { findDeviceTestingCode };
