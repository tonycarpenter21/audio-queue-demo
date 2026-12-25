/**
 * Publishes build/ to the gh-pages branch: npm run deploy (it builds first). The branch ends up
 * holding exactly the build, so files of earlier deploys are removed. A build that contains the
 * device-testing tools is refused, and a deploy that fails exits with an error code.
 */
const path = require('node:path');
const { findDeviceTestingCode } = require('./scripts/device-testing-code');

/** Publishes `dir` with gh-pages, which reports a failure only to its callback. */
const publishWithGhPages = (dir, options) =>
  new Promise((resolve, reject) => {
    require('gh-pages').publish(dir, options, (error) => (error ? reject(error) : resolve()));
  });

/** Publishes the build in `dir` with `publish`; rejects when it must not or could not be published. */
const deploy = async (dir, publish) => {
  const found = findDeviceTestingCode(dir);
  if (found.length > 0) {
    throw new Error(
      `the build contains the device-testing tools (${found.join(', ')}). They are built in when VITE_DEVICE_QA is ` +
        '"true": by npm run phone and npm run e2e, or by that setting in this shell or in .env.local. Remove the setting ' +
        '(PowerShell: Remove-Item Env:VITE_DEVICE_QA) and run npm run deploy again; it builds first.'
    );
  }
  // nojekyll: GitHub Pages serves the files as they are. Not `add`, which would keep every old file.
  await publish(dir, { nojekyll: true });
};

/** The command: reports the result and leaves an error code for the shell when the deploy failed. */
const main = (dir, publish) =>
  deploy(dir, publish).then(
    () => console.log('Deploy complete.'),
    (error) => {
      console.error(`Deploy failed: ${error.message}`);
      process.exitCode = 1;
    }
  );

// Only as the command itself: loading this file (the tests do) publishes nothing.
if (require.main === module) void main(path.join(__dirname, 'build'), publishWithGhPages);

module.exports = { deploy, main };
