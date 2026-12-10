// Upgrades vite-plus and the `vite` alias to @voidzero-dev/vite-plus-core together.
// The alias must be the core version that vite-plus itself depends on, or `vp pack`
// refuses to run. Since vite-plus 1.7.0 the core's version encodes the bundled Vite
// version (8.4.2000 for Vite 8.4.2), so it is read from vite-plus rather than assumed
// to be the same. Dependabot can't update npm aliases, so it ignores vite-plus and this
// script does the upgrade.
//
// npm refuses the upgrade (ERESOLVE) when the lockfile pins a tool, such as vitest, at
// a version the new vite-plus no longer accepts. The script therefore removes the
// toolchain's lockfile entries and installed copies before it installs, so npm resolves
// them again; every other dependency stays as locked.
//
// Usage: npm run upgrade:vite-plus [-- <version>]   (default: latest)
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

// Only `vite-plus`, a checked version and a field name reach the shell.
const view = (spec, field = '') => execSync(`npm view ${spec} ${field}`, { encoding: 'utf8' }).trim();

const version = process.argv[2] ?? view('vite-plus', 'version');
if (!/^\d+\.\d+\.\d+(-[\w.]+)?$/.test(version)) {
  console.error(`Not a version: ${version}`);
  process.exit(1);
}

const alias = view(`vite-plus@${version}`, 'dependencies.vite');
if (!/^npm:@voidzero-dev\/vite-plus-core@\d+\.\d+\.\d+(-[\w.]+)?$/.test(alias)) {
  console.error(`vite-plus@${version} depends on vite as "${alias}", not on an exact @voidzero-dev/vite-plus-core version`);
  process.exit(1);
}

console.log(`Upgrading vite-plus to ${version} and vite to ${alias}`);

const root = process.cwd();
const packageFile = path.join(root, 'package.json');
const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
pkg.devDependencies['vite-plus'] = version;
pkg.devDependencies.vite = alias;
fs.writeFileSync(packageFile, JSON.stringify(pkg, null, 2) + '\n');

// The packages vite-plus installs and pins: itself, the core, Vitest, Oxlint, Oxfmt and tsrs.
const toolchain =
  /(^|\/)node_modules\/(vite-plus|vite|vitest|oxlint|oxfmt|tsrs|@vitest\/[^/]+|@oxlint\/[^/]+|@oxfmt\/[^/]+|@tsrs\/[^/]+|@voidzero-dev\/[^/]+)$/;
const lockFile = path.join(root, 'package-lock.json');
const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
for (const key of Object.keys(lock.packages)) {
  if (!toolchain.test(key)) continue;
  delete lock.packages[key];
  fs.rmSync(path.join(root, key), { recursive: true, force: true });
}
fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + '\n');

execSync('npm install', { stdio: 'inherit' });
