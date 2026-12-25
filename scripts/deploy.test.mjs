import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, describe, expect, test, vi } from 'vitest';

// Nothing here publishes: every test hands deploy.js a stand-in for gh-pages.
const { deploy, main } = createRequire(import.meta.url)('../deploy.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const folder = mkdtempSync(join(tmpdir(), 'demo-deploy-'));
afterAll(() => rmSync(folder, { force: true, recursive: true }));
afterEach(() => vi.restoreAllMocks());

const build = (name, files) => {
  const dir = join(folder, name);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text);
  }
  return dir;
};
const publicBuild = () => build('public', { 'assets/index-abc.js': 'x("Queue Management")', 'index.html': 'page' });
const deviceTestingBuild = () => build('device-testing', { 'assets/DiagnosticsPage-abc.js': 'x("Send recording")', 'index.html': 'page' });

/** Stands in for gh-pages: notes what it was asked to publish, and fails with `error` if given. */
const publisher = (error) => {
  const calls = [];
  const publish = (dir, options) => {
    calls.push({ dir, options });
    return error ? Promise.reject(error) : Promise.resolve();
  };
  return { calls, publish };
};

describe('deploy', () => {
  test('publishes the build so the branch holds exactly its files', async () => {
    const { calls, publish } = publisher();
    const dir = publicBuild();
    await deploy(dir, publish);
    expect(calls).toHaveLength(1);
    expect(calls[0].dir).toBe(dir);
    // gh-pages removes the files of earlier deploys unless it is told to add to them
    expect(calls[0].options.add).toBeUndefined();
    // GitHub Pages serves the files as they are (Jekyll would leave out names starting with "_")
    expect(calls[0].options.nojekyll).toBe(true);
  });

  test('a build with the device-testing tools is refused before anything is published', async () => {
    const { calls, publish } = publisher();
    await expect(deploy(deviceTestingBuild(), publish)).rejects.toThrow(/device-testing tools.*DiagnosticsPage-abc\.js/s);
    expect(calls).toEqual([]);
  });

  test('a folder that is not a build is refused', async () => {
    const { calls, publish } = publisher();
    await expect(deploy(join(folder, 'missing'), publish)).rejects.toThrow(/no build/i);
    expect(calls).toEqual([]);
  });

  test('a publish that fails is an error', async () => {
    const { publish } = publisher(new Error('fatal: repository not found'));
    await expect(deploy(publicBuild(), publish)).rejects.toThrow('fatal: repository not found');
  });
});

describe('npm run deploy', () => {
  /** Runs the command's body and answers with the exit code it leaves and what it printed. */
  const run = async (dir, publish) => {
    const printed = [];
    vi.spyOn(console, 'error').mockImplementation((line) => printed.push(line));
    vi.spyOn(console, 'log').mockImplementation((line) => printed.push(line));
    const before = process.exitCode;
    await main(dir, publish);
    const exitCode = process.exitCode;
    process.exitCode = before;
    return { exitCode, printed: printed.join('\n') };
  };

  test('a deploy that works leaves the exit code alone', async () => {
    const result = await run(publicBuild(), publisher().publish);
    expect(result.exitCode).toBeUndefined();
    expect(result.printed).toMatch(/Deploy complete/);
  });

  test('a deploy that fails exits with an error code and says why', async () => {
    const result = await run(publicBuild(), publisher(new Error('fatal: repository not found')).publish);
    expect(result.exitCode).toBe(1);
    expect(result.printed).toMatch(/Deploy failed: fatal: repository not found/);
  });

  test('a build with the device-testing tools exits with an error code', async () => {
    const result = await run(deviceTestingBuild(), publisher().publish);
    expect(result.exitCode).toBe(1);
    expect(result.printed).toMatch(/Deploy failed: .*device-testing tools/s);
  });

  test('builds first, and the build stops at a type error before it bundles', () => {
    const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    expect(scripts.predeploy).toBe('npm run build');
    expect(scripts.build).toBe('tsc --noEmit -p . && vite build');
    expect(scripts.deploy).toBe('node deploy.js');
  });
});
