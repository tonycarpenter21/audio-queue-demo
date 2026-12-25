import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { runShell, runTool, toolEntry, TOOLS } from './tools.mjs';

describe('the command-line tools validate runs', () => {
  test.each(Object.keys(TOOLS))('%s has a JavaScript entry that Node can run directly', (tool) => {
    expect(existsSync(toolEntry(tool)), toolEntry(tool)).toBe(true);
  });

  test('a tool runs, and its result and output come back', () => {
    const version = runTool('prettier', ['--version']);
    expect(version.ok).toBe(true);
    expect(version.output).toMatch(/^\d+\.\d+\.\d+/);
    const failing = runTool('prettier', ['--check', 'no-such-file.xyz']);
    expect(failing.ok).toBe(false);
    expect(failing.output).toMatch(/no-such-file\.xyz/);
  });

  test('a tool that cannot be started says why', () => {
    const result = runTool('prettier', ['--version'], {}, '/no/such/folder/node');
    expect(result).toMatchObject({ ok: false, started: false });
    expect(result.output).toMatch(/Could not start prettier: .*ENOENT/);
  });

  test('a tool that is not installed says which', () => {
    const result = runTool('no-such-tool', []);
    expect(result.ok).toBe(false);
    expect(result.output).toMatch(/Could not start no-such-tool: /);
  });
});

describe('command lines run through the shell', () => {
  test('the result and output come back', () => {
    const version = runShell('node --version');
    expect(version).toMatchObject({ ok: true, started: true });
    expect(version.output.trim()).toBe(process.version);
    expect(runShell('node -e "process.exit(3)"').ok).toBe(false);
  });
});
