/**
 * Runs the project's command-line tools for validate.mjs. Each tool's JavaScript file is run with
 * the Node that runs this script, not through `npx`: on Windows `npx` is a .cmd file, which Node
 * cannot start without a shell.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The demo's folder. */
export const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/** The tools validate runs, with the package each one comes from. */
export const TOOLS = {
  cspell: 'cspell',
  eslint: 'eslint',
  knip: 'knip',
  prettier: 'prettier',
  stylelint: 'stylelint',
  tsc: 'typescript',
  vite: 'vite',
  vitest: 'vitest'
};

/** The JavaScript file behind a tool's command: the "bin" entry of its package. */
export const toolEntry = (tool) => {
  const packageName = TOOLS[tool];
  if (packageName === undefined) throw new Error(`"${tool}" is not one of the tools in scripts/tools.mjs`);
  const dir = join(root, 'node_modules', packageName);
  const { bin } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const entry = typeof bin === 'string' ? bin : bin?.[tool];
  if (entry === undefined) throw new Error(`the ${packageName} package has no "${tool}" command`);
  return join(dir, entry);
};

/** A command that could not be started: a failed check that says why. */
const notStarted = (name, error) => ({ ok: false, output: `Could not start ${name}: ${error.message}`, started: false });

/** What a finished command gives validate: whether it worked, and what it printed. */
const result = (name, spawned) => {
  if (spawned.error) return notStarted(name, spawned.error);
  return { ok: spawned.status === 0, output: `${spawned.stdout ?? ''}${spawned.stderr ?? ''}`, started: true };
};

/** Runs one of the tools in the demo's folder. Never throws. */
export const runTool = (tool, args, env = {}, node = process.execPath) => {
  try {
    const spawned = spawnSync(node, [toolEntry(tool), ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
    return result(tool, spawned);
  } catch (error) {
    return notStarted(tool, error);
  }
};

/** Runs a command line through the shell (cmd.exe on Windows, which finds npm.cmd), in the demo's folder. */
export const runShell = (commandLine, env = {}) =>
  result(commandLine, spawnSync(commandLine, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env }, shell: true }));
