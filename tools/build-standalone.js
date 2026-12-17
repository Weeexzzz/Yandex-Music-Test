'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const runtime = process.env.VOLNA_ELECTRON_DIST || path.join(root, 'electron-dist');
const source = path.join(root, 'src');
const target = process.env.VOLNA_DIST || path.join(root, 'dist', 'meoWWave');

if (!fs.existsSync(path.join(runtime, 'electron.exe'))) {
  throw new Error('Electron runtime not found. Put Electron 32.3.3 in ' + runtime + ' or set VOLNA_ELECTRON_DIST.');
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
fs.cpSync(runtime, target, { recursive: true });

const resources = path.join(target, 'resources');
for (const name of ['default_app.asar', 'app.asar', 'app.asar.mod-backup', 'app-update.yml']) {
  fs.rmSync(path.join(resources, name), { force: true, recursive: true });
}

const appDir = path.join(resources, 'app');
fs.mkdirSync(appDir, { recursive: true });
for (const name of fs.readdirSync(source)) {
  if (['dist', 'node_modules', 'tools', '.git'].includes(name)) continue;
  const from = path.join(source, name);
  fs.cpSync(from, path.join(appDir, name), { recursive: true });
}

const exe = path.join(target, 'electron.exe');
const renamed = path.join(target, 'meoWWave.exe');
if (fs.existsSync(exe)) fs.renameSync(exe, renamed);

console.log('standalone built:', target);
console.log('exe:', renamed, fs.statSync(renamed).size);
