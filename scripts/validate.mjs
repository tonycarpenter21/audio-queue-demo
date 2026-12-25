/**
 * Runs every check of the demo and prints a summary: npm run validate
 *   (npm run validate -- --skip-e2e to leave out the browser walkthrough)
 *
 * Checks, in order: the installed audioq version, compiler strictness, lint strictness,
 * formatting, spelling (US English), lint (zero warnings), stylelint, types, unit tests, unused
 * code (knip, a warning only), the public build (what `npm run deploy` would publish, which must
 * have no device-testing tools), the device-testing build and the Chromium end-to-end walkthrough
 * of both builds.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import deviceTestingCode from './device-testing-code.js';
import { root, runShell, runTool } from './tools.mjs';

const { findDeviceTestingCode } = deviceTestingCode;
const skipE2e = process.argv.includes('--skip-e2e');
const readJson = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const PUBLIC_BUILD = join(root, 'build-public');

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
  ['formatting', () => runTool('prettier', ['--check', 'src', 'scripts', 'deploy.js'])],
  // US English; project terms go in cspell.json "words", British spellings are in "flagWords"
  ['spelling', () => runTool('cspell', ['--no-progress', '--no-summary', '**', '.github/**'])],
  ['lint', () => runTool('eslint', ['src', '--max-warnings', '0'])],
  ['stylelint', () => runTool('stylelint', ['src/**/*.css'])],
  ['types', () => runTool('tsc', ['--noEmit', '-p', '.'])],
  ['unit tests', () => runTool('vitest', ['run'])],
  [
    'unused code (knip)',
    () => {
      // A warning, not a failure: work in progress is often unused for a while. Aim for zero.
      const result = runTool('knip', ['--no-progress']);
      if (result.ok) return { ok: true, summary: 'no unused files, exports or dependencies' };
      if (!result.started) return result;
      return { ok: true, output: result.output, summary: 'warning: knip found unused code (npm run knip)', warn: true };
    }
  ],
  [
    'public build',
    () => {
      // The command `npm run deploy` builds with, in this shell's environment and with the same
      // .env files, so this is the build it would publish. It stays for the walkthrough.
      rmSync(PUBLIC_BUILD, { force: true, recursive: true });
      const result = runShell('npm run build -- --outDir build-public');
      if (!result.ok) return result;
      const found = findDeviceTestingCode(PUBLIC_BUILD);
      return found.length === 0
        ? { ok: true, summary: 'no device-testing tools' }
        : {
            ok: false,
            output:
              `npm run deploy would publish the device-testing tools: ${found.join(', ')}.\n` +
              'VITE_DEVICE_QA is "true" in this shell or in .env.local. Remove it there (PowerShell: ' +
              'Remove-Item Env:VITE_DEVICE_QA); for npm start, set it in .env.development.local, which builds do not read.'
          };
    }
  ],
  [
    // The device-testing build: the public one plus /diagnostics, ?trace and ?record.
    'build',
    () => {
      const result = runTool('vite', ['build'], { VITE_DEVICE_QA: 'true' });
      if (!result.ok) return result;
      // The same search that guards the public build and the deploy must recognize this one.
      return findDeviceTestingCode(join(root, 'build')).length > 0
        ? { ok: true, summary: 'with device-testing tools' }
        : { ok: false, output: 'The device-testing build was not recognized as one: update scripts/device-testing-code.js.' };
    }
  ],
  ...(skipE2e
    ? []
    : [
        [
          'end-to-end',
          () => {
            const result = spawnSync(process.execPath, ['scripts/e2e/run.js'], { cwd: root, encoding: 'utf8' });
            const printed = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error ? `Could not start: ${result.error.message}` : ''}`;
            // Of a long walkthrough, show what failed, not the checks that passed
            const output = printed.split('\n').filter((line) => !/^(✔|Diagnostics report saved)/.test(line));
            return { ok: result.status === 0, output: output.join('\n') };
          }
        ]
      ])
];

const BUILDS = ['public build', 'build'];
let failed = 0;
let buildFailed = false;
for (const [name, check] of checks) {
  if (name === 'end-to-end' && buildFailed) {
    failed++;
    console.log(`✖ ${name.padEnd(20)}         not run: a build failed`);
    continue;
  }
  const started = Date.now();
  const result = await check();
  if (BUILDS.includes(name) && !result.ok) buildFailed = true;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const mark = result.ok ? (result.warn === true ? '⚠' : '✔') : '✖';
  console.log(`${mark} ${name.padEnd(20)} ${seconds.padStart(5)}s  ${result.summary ?? ''}`);
  if (!result.ok) failed++;
  // Failures and warnings both show their output; only failures fail the run.
  if (!result.ok || result.warn === true) console.log(tail(result.output ?? '').replace(/^/gm, '      '));
}
rmSync(PUBLIC_BUILD, { force: true, recursive: true });
console.log(failed === 0 ? `\nPASSED: ${checks.length} checks` : `\nFAILED: ${failed} of ${checks.length} checks`);
process.exit(failed === 0 ? 0 : 1);
