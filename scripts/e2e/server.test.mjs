import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';

const { startServer } = createRequire(import.meta.url)('./server.js');

/** A build folder with a page, a sound and a 404 page, next to a file that is not part of it. */
const folder = mkdtempSync(join(tmpdir(), 'demo-server-'));
const root = join(folder, 'build');
const SOUND = '0123456789'.repeat(10);
mkdirSync(join(root, 'assets'), { recursive: true });
writeFileSync(join(root, 'index.html'), '<title>the app</title>');
writeFileSync(join(root, '404.html'), '<title>redirect</title>');
writeFileSync(join(root, 'assets', 'sound.mp3'), SOUND);
writeFileSync(join(folder, 'secret.txt'), 'NOT-PART-OF-THE-BUILD');

const listen = (options) =>
  new Promise((resolve) => {
    const server = startServer(root, 0, { host: '127.0.0.1', reportDir: join(folder, 'reports'), ...options });
    server.on('listening', () => resolve(server));
  });

/**
 * Sends one request exactly as written (a browser or fetch would tidy up `..` and bad escapes
 * first) and answers with its status line, headers and body.
 */
const request = (server, target, headers = {}) =>
  new Promise((resolve, reject) => {
    const lines = [`GET ${target} HTTP/1.1`, 'Host: demo', 'Connection: close'];
    Object.entries(headers).forEach(([name, value]) => lines.push(`${name}: ${value}`));
    const socket = connect(server.address().port, '127.0.0.1', () => socket.write(`${lines.join('\r\n')}\r\n\r\n`));
    let received = '';
    socket.on('data', (chunk) => (received += chunk));
    socket.on('error', reject);
    socket.on('close', () => {
      const [head = '', body = ''] = received.split('\r\n\r\n');
      const [statusLine = '', ...headerLines] = head.split('\r\n');
      resolve({
        body,
        headers: Object.fromEntries(headerLines.map((line) => line.split(': ')).map(([name, value]) => [name.toLowerCase(), value])),
        status: Number(statusLine.split(' ')[1])
      });
    });
  });

let server;
let pagesServer;
beforeAll(async () => {
  server = await listen();
  pagesServer = await listen({ missing: '404-page' });
});
afterAll(() => {
  server.close();
  pagesServer.close();
  rmSync(folder, { force: true, recursive: true });
});

describe('files', () => {
  test('a file in the build is served with its type and length', async () => {
    const response = await request(server, '/audio-queue-demo/assets/sound.mp3');
    expect(response.status).toBe(200);
    expect(response.headers['content-type']).toBe('audio/mpeg');
    expect(response.headers['content-length']).toBe('100');
    expect(response.body).toBe(SOUND);
  });

  test('a page address without a file answers with the app, so the router can show it', async () => {
    for (const target of ['/audio-queue-demo/', '/audio-queue-demo', '/audio-queue-demo/playlist?x=1']) {
      const response = await request(server, target);
      expect(response.status, target).toBe(200);
      expect(response.body, target).toContain('the app');
    }
  });

  test('a missing file with an extension is 404, not the app', async () => {
    const response = await request(server, '/audio-queue-demo/assets/no-such-file.mp3');
    expect(response.status).toBe(404);
    expect(response.body).not.toContain('the app');
  });

  test('an address outside /audio-queue-demo/ is 404', async () => {
    expect((await request(server, '/')).status).toBe(404);
    expect((await request(server, '/audio-queue-demo-other/index.html')).status).toBe(404);
  });
});

describe('addresses that try to leave the build folder', () => {
  // cspell:ignore fsecret csecret
  const attempts = [
    '/audio-queue-demo/../secret.txt',
    '/audio-queue-demo/assets/../../secret.txt',
    '/audio-queue-demo/%2e%2e/secret.txt',
    '/audio-queue-demo/..%2fsecret.txt',
    '/audio-queue-demo/..%5csecret.txt',
    '/audio-queue-demo//../secret.txt'
  ];
  test.each(attempts)('%s does not answer with the file', async (target) => {
    const response = await request(server, target);
    expect(response.body).not.toContain('NOT-PART-OF-THE-BUILD');
    expect(response.status).toBe(404);
  });
});

describe('requests that are not well formed', () => {
  test('a broken % escape is answered with 400, and the server keeps running', async () => {
    expect((await request(server, '/audio-queue-demo/assets/x%ZZ')).status).toBe(400);
    expect((await request(server, '/audio-queue-demo/assets/sound.mp3')).status).toBe(200);
  });

  test('a NUL character in the address is answered with 400', async () => {
    expect((await request(server, '/audio-queue-demo/assets/sound.mp3%00.html')).status).toBe(400);
  });
});

describe('Range requests', () => {
  const range = (value) => request(server, '/audio-queue-demo/assets/sound.mp3', { Range: value });

  test('a first and last byte answer with that part', async () => {
    const response = await range('bytes=10-19');
    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 10-19/100');
    expect(response.body).toBe('0123456789');
  });

  test('an open end runs to the end of the file', async () => {
    const response = await range('bytes=95-');
    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 95-99/100');
    expect(response.body).toBe('56789');
  });

  test('a suffix range answers with the last bytes', async () => {
    const response = await range('bytes=-7');
    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 93-99/100');
    expect(response.body).toBe('3456789');
  });

  test('a suffix longer than the file answers with the whole file', async () => {
    const response = await range('bytes=-500');
    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 0-99/100');
  });

  test('a last byte past the end is cut to the end of the file', async () => {
    const response = await range('bytes=90-5000');
    expect(response.status).toBe(206);
    expect(response.headers['content-range']).toBe('bytes 90-99/100');
    expect(response.body).toBe('0123456789');
  });

  test('a start past the end is answered with 416, and the server keeps running', async () => {
    for (const value of ['bytes=100-', 'bytes=5000000-', 'bytes=-0']) {
      const response = await range(value);
      expect(response.status, value).toBe(416);
      expect(response.headers['content-range'], value).toBe('bytes */100');
    }
    expect((await range('bytes=0-0')).body).toBe('0');
  });

  test('a range that is not understood answers with the whole file', async () => {
    for (const value of ['bytes=20-10', 'bytes=-', 'bytes=abc', 'lines=1-2', 'bytes=0-1,5-6']) {
      const response = await range(value);
      expect(response.status, value).toBe(200);
      expect(response.body, value).toBe(SOUND);
    }
  });
});

describe('answering like GitHub Pages (missing: "404-page")', () => {
  test('a page address without a file is 404 with the 404 page', async () => {
    const response = await request(pagesServer, '/audio-queue-demo/playlist?x=1');
    expect(response.status).toBe(404);
    expect(response.body).toContain('redirect');
  });

  test('the folder itself answers with the app', async () => {
    const response = await request(pagesServer, '/audio-queue-demo/?/playlist&x=1');
    expect(response.status).toBe(200);
    expect(response.body).toContain('the app');
  });

  test('files and ranges are served as usual', async () => {
    const response = await request(pagesServer, '/audio-queue-demo/assets/sound.mp3', { Range: 'bytes=0-4' });
    expect(response.status).toBe(206);
    expect(response.body).toBe('01234');
  });
});
