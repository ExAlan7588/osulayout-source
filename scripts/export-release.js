'use strict';

const { spawnSync } = require('node:child_process');
const { mkdirSync, existsSync, writeFileSync, readFileSync, copyFileSync } = require('node:fs');
const { resolve, join, dirname } = require('node:path');
const { createHash } = require('node:crypto');
const { includedFiles, RUNTIME_EXCLUDED } = require('./release-files');
const { repositorySetting } = require('../updater/config');
const REPOSITORY = resolve(__dirname, '..');
const GIT_BUFFER_BYTES = 16 * 1024 * 1024;

function git(args) {
  const result = spawnSync('git', args, { cwd: REPOSITORY, maxBuffer: GIT_BUFFER_BYTES });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString('utf8'));
  return result.stdout;
}

function exportFiles({ revision, directory, files }) {
  for (const file of files) {
    const destination = join(directory, file);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, git(['show', revision + ':' + file]));
  }
}

function versionAssets({ directory, revision, files }) {
  const htmlPath = join(directory, 'index.html');
  const html = readFileSync(htmlPath, 'utf8').replace('src="js/local-access.js"', 'src="js/access.js"');
  const versioned = html.replace(/((?:src|href)=")((?:js|css)\/[a-z-]+\.(?:js|css)|beatmark\.svg|guest-avatar\.png)(")/g,
    (_, attribute, file, quote) => attribute + '/assets/' + revision + '/' + file + quote);
  writeFileSync(htmlPath, versioned);
  const assets = [];
  for (const file of files.filter(file => /^(?:js\/|css\/|beatmark\.svg$|guest-avatar\.png$)/.test(file))) {
    if (file === 'js/local-access.js') continue;
    const destination = join(directory, 'public-assets', 'assets', revision, file);
    mkdirSync(dirname(destination), { recursive: true });
    copyFileSync(join(directory, file), destination);
    assets.push('public-assets/assets/' + revision + '/' + file);
  }
  return assets;
}

function writeManifest({ directory, revision, files, kind, sourceRepository }) {
  writeFileSync(join(directory, 'release.json'), JSON.stringify({ revision }, null, 2) + '\n');
  const hashes = Object.fromEntries(files.map(file => [file, createHash('sha256').update(readFileSync(join(directory, file))).digest('hex')]));
  const manifest = { revision, kind, publicRepository: 'https://github.com/' + sourceRepository, files: hashes };
  writeFileSync(join(directory, 'release-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
}

function main() {
  const [kind, output, ref = 'HEAD'] = process.argv.slice(2);
  if (!output) throw new Error('用法：node scripts/export-release.js source|runtime 新目錄 [Git版本]');
  const sourceRepository = repositorySetting(process.env, 'UPDATER_SOURCE_REPOSITORY');
  const paths = includedFiles(kind);
  const directory = resolve(output);
  if (existsSync(directory)) throw new Error('輸出目錄已存在，請使用新的版本目錄：' + directory);
  const revision = git(['rev-parse', '--verify', ref + '^{commit}']).toString('utf8').trim();
  const tracked = git(['ls-tree', '-rz', '--name-only', revision, '--', ...paths]).toString('utf8').split('\0').filter(Boolean);
  const files = tracked.filter(file => kind !== 'runtime' || !RUNTIME_EXCLUDED.has(file));
  if (!files.includes('public-server.js')) throw new Error('指定版本不含公開入口。');
  mkdirSync(directory, { recursive: true });
  exportFiles({ revision, directory, files });
  const assets = kind === 'runtime' ? versionAssets({ directory, revision, files }) : [];
  writeManifest({ directory, revision, files: [...files, ...assets], kind, sourceRepository });
  console.log(JSON.stringify({ directory, revision, kind, files: files.length }));
}

if (require.main === module) main();
