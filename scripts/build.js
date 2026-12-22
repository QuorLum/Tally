'use strict';

/*
 * Packages Tally into a standalone Windows app: dist/Tally-win32-x64/Tally.exe
 *   node scripts/build.js
 */

const path = require('node:path');
const fs = require('node:fs');
const pkg = require('../package.json');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

async function main() {
  const { packager } = await import('@electron/packager');

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  const started = Date.now();
  const outPaths = await packager({
    dir: ROOT,
    out: DIST,
    name: 'Tally',
    executableName: 'Tally',
    platform: 'win32',
    arch: process.arch === 'arm64' ? 'arm64' : 'x64',
    electronVersion: require('electron/package.json').version,
    overwrite: true,
    asar: true,
    prune: true,
    icon: path.join(ROOT, 'assets', 'icon.ico'),
    appVersion: pkg.version,
    appCopyright: 'Copyright © 2026 QuorLum',
    win32metadata: {
      CompanyName: 'QuorLum',
      FileDescription: 'Tally - daily tasks widget',
      ProductName: 'Tally',
      InternalName: 'Tally',
      OriginalFilename: 'Tally.exe',
    },
    ignore: [
      /^\/dist($|\/)/,
      /^\/tests($|\/)/,
      /^\/scripts($|\/)/,
      /^\/docs($|\/)/,
      /^\/\.github($|\/)/,
      /^\/node_modules($|\/)/,
      /^\/README\.md$/,
      /^\/CHANGELOG\.md$/,
      /^\/LICENSE$/,
      /^\/package-lock\.json$/,
      /^\/\.gitignore$/,
      /^\/\.gitattributes$/,
      /^\/\.editorconfig$/,
    ],
  });

  for (const out of outPaths) {
    const exe = path.join(out, 'Tally.exe');
    const size = fs.existsSync(exe) ? fs.statSync(exe).size : 0;
    console.log(`Packaged ${path.relative(ROOT, out)} in ${((Date.now() - started) / 1000).toFixed(1)}s`);
    console.log(`  ${path.relative(ROOT, exe)} (${(size / 1024 / 1024).toFixed(1)} MB stub)`);
  }
}

main().catch((error) => {
  console.error('Build failed:', error);
  process.exit(1);
});
