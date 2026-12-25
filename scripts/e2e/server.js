/**
 * Static server for the demo build, used by `npm run phone` and the end-to-end walkthrough. It
 * answers HTTP Range requests like GitHub Pages (seeking and sprites need them), serves only files
 * inside the build folder, and saves the reports the device-testing pages send.
 */
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const base = '/audio-queue-demo';
const types = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.mp3': 'audio/mpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain'
};
const REPORT_LIMIT_BYTES = 5 * 1024 * 1024;
const defaultReportDir = path.join(__dirname, '..', '..', 'qa-reports');

/** Saves a diagnostics report POSTed by the /diagnostics page; answers with its path. */
const saveReport = (req, res, reportDir) => {
  const chunks = [];
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > REPORT_LIMIT_BYTES) req.destroy();
    else chunks.push(chunk);
  });
  req.on('end', () => {
    try {
      JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      res.writeHead(400);
      return res.end('not JSON');
    }
    fs.mkdirSync(reportDir, { recursive: true });
    const name = `report-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const file = path.join(reportDir, name);
    fs.writeFileSync(file, Buffer.concat(chunks));
    console.log(`Diagnostics report saved: ${file}`);
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end(path.join(path.basename(reportDir), name));
  });
};

/** Answers with a short text instead of a file. */
const answer = (res, status, text, headers = {}) => {
  res.writeHead(status, { 'Content-Type': 'text/plain', ...headers });
  res.end(text);
};

/** The file an address names inside `root`, or undefined when the address leads out of it (`..`). */
const fileInside = (root, relative) => {
  const file = path.resolve(root, `.${relative}`);
  return file === root || file.startsWith(root + path.sep) ? file : undefined;
};

const isFile = (file) => file !== undefined && fs.statSync(file, { throwIfNoEntry: false })?.isFile() === true;

/**
 * What to send for an address under /audio-queue-demo: `{ file, status }`, or undefined for a plain 404.
 * - `missing: 'app'` (the default): an address that names no file gets the app (index.html), so
 *   its router shows the page; a missing file with an extension (a sound, a script) is a 404.
 * - `missing: '404-page'`: like GitHub Pages, every address without a file is a 404 with 404.html,
 *   which redirects to the app.
 */
const pick = (root, relative, missing) => {
  const file = fileInside(root, relative);
  if (isFile(file)) return { file, status: 200 };
  const index = path.join(root, 'index.html');
  if (missing === '404-page') {
    if (file !== undefined && isFile(path.join(file, 'index.html'))) return { file: path.join(file, 'index.html'), status: 200 };
    return { file: path.join(root, '404.html'), status: 404 };
  }
  return file !== undefined && path.extname(relative) === '' && isFile(index) ? { file: index, status: 200 } : undefined;
};

/**
 * The bytes a Range header asks for: `{ start, end }`, 'unsatisfiable' when it starts past the end
 * of the file, or undefined without a header or for one this server does not understand (HTTP
 * allows answering those with the whole file).
 */
const parseRange = (header, size) => {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header ?? '');
  if (!match || (match[1] === '' && match[2] === '')) return undefined;
  if (match[1] === '') {
    // bytes=-N: the last N bytes
    const length = Number(match[2]);
    return length === 0 || size === 0 ? 'unsatisfiable' : { end: size - 1, start: Math.max(0, size - length) };
  }
  const start = Number(match[1]);
  if (start >= size) return 'unsatisfiable';
  const end = match[2] === '' ? size - 1 : Math.min(Number(match[2]), size - 1);
  return end < start ? undefined : { end, start };
};

/** Sends a file, or the part of it the Range header asks for. */
const sendFile = (req, res, file, status) => {
  const size = fs.statSync(file).size;
  const headers = { 'Accept-Ranges': 'bytes', 'Content-Type': types[path.extname(file)] || 'application/octet-stream' };
  const range = status === 200 ? parseRange(req.headers.range, size) : undefined;
  if (range === 'unsatisfiable') return answer(res, 416, 'Range not satisfiable', { 'Content-Range': `bytes */${size}` });
  if (range) {
    res.writeHead(206, {
      ...headers,
      'Content-Length': range.end - range.start + 1,
      'Content-Range': `bytes ${range.start}-${range.end}/${size}`
    });
  } else {
    res.writeHead(status, { ...headers, 'Content-Length': size });
  }
  if (req.method === 'HEAD') return res.end();
  return fs
    .createReadStream(file, range)
    .on('error', () => res.destroy())
    .pipe(res);
};

const handle = (req, res, root, { missing, reportDir }) => {
  let pathname;
  try {
    pathname = decodeURIComponent(req.url.split('?')[0]);
  } catch {
    return answer(res, 400, 'Bad request');
  }
  if (pathname.includes('\0')) return answer(res, 400, 'Bad request');
  if (pathname !== base && !pathname.startsWith(`${base}/`)) return answer(res, 404, 'Not found');
  if (req.method === 'POST' && pathname === `${base}/__qa`) return saveReport(req, res, reportDir);
  const found = pick(root, pathname.slice(base.length), missing);
  return found && isFile(found.file) ? sendFile(req, res, found.file, found.status) : answer(res, 404, 'Not found');
};

/**
 * Serves the build in `root` at /audio-queue-demo/; POST /audio-queue-demo/__qa saves a
 * diagnostics report. Options:
 * - `host`: the interface to listen on (every interface when left out, which a phone needs).
 * - `missing`: what an address without a file gets, 'app' (the default) or '404-page' (see `pick`).
 * - `reportDir`: where reports are saved (qa-reports/ in the demo by default).
 * A request that cannot be answered never stops the server.
 */
const startServer = (root, port, { host, missing = 'app', reportDir = defaultReportDir } = {}) =>
  http
    .createServer((req, res) => {
      try {
        handle(req, res, path.resolve(root), { missing, reportDir });
      } catch (error) {
        console.error(`Could not answer ${req.method} ${req.url}: ${error.message}`);
        if (res.headersSent) res.destroy();
        else answer(res, 500, 'Server error');
      }
    })
    .listen(port, host);

module.exports = { startServer };
