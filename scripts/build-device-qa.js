/**
 * Builds the demo with its device-testing tools (the /diagnostics page, ?trace and ?record):
 * REACT_APP_DEVICE_QA=true. Used by npm run phone and npm run e2e. The plain `npm run build`, which
 * `npm run deploy` publishes to GitHub Pages, leaves them out.
 */
const { execSync } = require('node:child_process');
const path = require('node:path');

execSync('npm run build', {
  cwd: path.join(__dirname, '..'),
  env: { ...process.env, REACT_APP_DEVICE_QA: 'true' },
  stdio: 'inherit'
});
