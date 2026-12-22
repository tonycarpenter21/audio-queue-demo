/**
 * Runs every check of the demo and prints a summary: npm run validate
 *   (npm run validate -- --skip-e2e to leave out the browser walkthrough)
 *
 * Checks, in order: the installed audioq version, compiler strictness, lint strictness,
 * formatting, spelling (US English), lint (zero warnings), stylelint, types, unit tests, unused
 * code (knip, a warning only), the public build (no device-testing tools), the device-testing build and the Chromium
 * end-to-end walkthrough.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const skipE2e = process.argv.includes('--skip-e2e');
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

const run = (command, args, env = {}) => {
  const result = spawnSync(command, args, { cwd: root, encoding: 'utf8', env: { ...process.env, ...env } });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  return { ok: result.status === 0, output };
};

const tail = (text, lines = 25) => text.trim().split('\n').slice(-lines).join('\n');

/** Compiler options that must stay on (and off). */
const REQUIRED_ON = [
  'strict',
  'noUncheckedIndexedAccess',
  'exactOptionalPropertyTypes',
  'noImplicitOverride',
  'noImplicitReturns',
  'noPropertyAccessFromIndexSignature',
  'noUnusedLocals',
  'noUnusedParameters',
  'noFallthroughCasesInSwitch',
  'forceConsistentCasingInFileNames',
  'isolatedModules'
];
const REQUIRED_OFF = ['allowJs', 'allowUnreachableCode', 'allowUnusedLabels'];

/** Strict preset rules that may be off, and why (anything else off or a warning fails). */
const ALLOWED_OFF = {
  '@typescript-eslint/no-confusing-void-expression': 'readability: `() => doThing()` shorthands',
  '@typescript-eslint/no-inferrable-types': 'house style: explicit types',
  '@typescript-eslint/non-nullable-type-assertion-style': 'conflicts with no-non-null-assertion'
};

const sourceFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts') ? [path] : [];
  });

const jsFiles = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return jsFiles(path);
    return name.endsWith('.js') ? [path] : [];
  });

const checks = [
  [
    'audioq version',
    () => {
      const version = readJson('node_modules/audioq/package.json').version;
      return version.startsWith('3.')
        ? { ok: true, summary: `audioq ${version}` }
        : {
            ok: false,
            output:
              `node_modules has audioq ${version}; the demo needs 3.x. Until it is published, install ` +
              'the sibling ../audioq checkout: node scripts/use-local-audioq.js (another npm install ' +
              'removes it again).'
          };
    }
  ],
  [
    'compiler strictness',
    () => {
      const options = readJson('tsconfig.json').compilerOptions;
      const problems = [
        ...REQUIRED_ON.filter((flag) => options[flag] !== true).map((flag) => `"${flag}" must be true`),
        ...REQUIRED_OFF.filter((flag) => options[flag] !== false).map((flag) => `"${flag}" must be false`)
      ];
      return problems.length === 0
        ? { ok: true, summary: `${REQUIRED_ON.length + REQUIRED_OFF.length} flags` }
        : { ok: false, output: problems.join('\n') };
    }
  ],
  [
    'lint strictness',
    async () => {
      // ESLint 8's default class reads legacy .eslintrc config; load the flat config lint uses.
      const { loadESLint } = await import('eslint');
      const ESLint = await loadESLint({ useFlatConfig: true });
      const tseslint = (await import('typescript-eslint')).default;
      const preset = [...tseslint.configs.strictTypeChecked, ...tseslint.configs.stylisticTypeChecked];
      const rules = new Set(
        preset.flatMap((config) =>
          Object.entries(config.rules ?? {})
            .filter(([, setting]) => (Array.isArray(setting) ? setting[0] : setting) !== 'off')
            .map(([rule]) => rule)
        )
      );
      rules.add('react-hooks/rules-of-hooks');
      rules.add('react-hooks/exhaustive-deps');
      rules.add('perfectionist/sort-objects');
      const config = await new ESLint({ cwd: root }).calculateConfigForFile(join(root, 'src/App.tsx'));
      const problems = [...rules].filter((rule) => {
        const setting = config.rules?.[rule];
        const level = Array.isArray(setting) ? setting[0] : setting;
        return level !== 2 && level !== 'error' && !(rule in ALLOWED_OFF);
      });
      return problems.length === 0
        ? { ok: true, summary: `${rules.size} rules enforced` }
        : { ok: false, output: problems.map((rule) => `${rule} is not "error"`).join('\n') };
    }
  ],
  ['formatting', () => run('npx', ['prettier', '--check', 'src', 'scripts'])],
  // US English; project terms go in cspell.json "words", British spellings are in "flagWords"
  ['spelling', () => run('npx', ['cspell', '--no-progress', '--no-summary', '**', '.github/**'])],
  ['lint', () => run('npx', ['eslint', 'src', '--max-warnings', '0'])],
  ['stylelint', () => run('npx', ['stylelint', 'src/**/*.css'])],
  ['types', () => run('npx', ['tsc', '--noEmit', '-p', '.'])],
  ['unit tests', () => run('npx', ['vitest', 'run'])],
  [
    'unused code (knip)',
    () => {
      // A warning, not a failure: work in progress is often unused for a while. Aim for zero.
      const result = run('npx', ['knip', '--no-progress']);
      return result.ok
        ? { ok: true, summary: 'no unused files, exports or dependencies' }
        : { ok: true, output: result.output, summary: 'warning: knip found unused code (npm run knip)', warn: true };
    }
  ],
  [
    'public build',
    async () => {
      // What GitHub Pages serves: no device-testing tools (diagnostics, ?trace, ?record).
      const result = await run('npx', ['vite', 'build', '--outDir', 'build-public'], { VITE_DEVICE_QA: 'false' });
      if (!result.ok) return result;
      const dir = join(root, 'build-public');
      const js = jsFiles(dir)
        .map((path) => readFileSync(path, 'utf8'))
        .join('\n');
      rmSync(dir, { force: true, recursive: true });
      const leaks = ['Device diagnostics', 'Device Diagnostics', 'session-recording', 'progress-trace'].filter((text) => js.includes(text));
      return leaks.length === 0
        ? { ok: true, summary: 'no device-testing tools' }
        : { ok: false, output: `The public build contains: ${leaks.join(', ')}` };
    }
  ],
  // The build the end-to-end walkthrough tests: the device-testing build, a superset of the public one.
  ['build', () => run('npx', ['vite', 'build'], { VITE_DEVICE_QA: 'true' })],
  ...(skipE2e ? [] : [['end-to-end', () => run('node', ['scripts/e2e/run.js'])]])
];

let failed = 0;
let buildFailed = false;
for (const [name, check] of checks) {
  if (name === 'end-to-end' && buildFailed) {
    console.log(`- ${name.padEnd(20)}         skipped: the build failed`);
    continue;
  }
  const started = Date.now();
  const result = await check();
  if (name === 'build' && !result.ok) buildFailed = true;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const mark = result.ok ? (result.warn === true ? '⚠' : '✔') : '✖';
  console.log(`${mark} ${name.padEnd(20)} ${seconds.padStart(5)}s  ${result.summary ?? ''}`);
  if (!result.ok) failed++;
  // Failures and warnings both show their output; only failures fail the run.
  if (!result.ok || result.warn === true) console.log(tail(result.output ?? '').replace(/^/gm, '      '));
}
console.log(failed === 0 ? `\nPASSED: ${checks.length} checks` : `\nFAILED: ${failed} of ${checks.length} checks`);
process.exit(failed === 0 ? 0 : 1);
