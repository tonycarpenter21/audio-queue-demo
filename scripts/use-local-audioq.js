/**
 * Installs the audioq checkout next to this repository (../audioq) instead of the published
 * package, without changing package.json or the lockfile: builds it, packs it, and installs the
 * tarball with --no-save. Used by `npm run phone:local`; any later `npm install` puts the
 * published version back. Set AUDIOQ_DIR to use a checkout somewhere else.
 */
const { execSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const audioqDir = path.resolve(process.env.AUDIOQ_DIR ?? path.join(__dirname, '..', '..', 'audioq'));
if (!fs.existsSync(path.join(audioqDir, 'package.json'))) {
  console.error(`No audioq checkout at ${audioqDir}. Clone it next to this repository, or set AUDIOQ_DIR.`);
  process.exit(1);
}
const packDir = fs.mkdtempSync(path.join(os.tmpdir(), 'audioq-pack-'));
const run = (command, cwd) => execSync(command, { cwd, stdio: 'inherit' });

console.log(`Building and packing audioq from ${audioqDir}`);
run('npm run build', audioqDir);
run(`npm pack --pack-destination "${packDir}"`, audioqDir);
const tarball = fs.readdirSync(packDir).find((name) => name.endsWith('.tgz'));
run(`npm install --no-save "${path.join(packDir, tarball)}"`, path.join(__dirname, '..'));
console.log(`Installed the local audioq (${tarball}) for this build only.`);
