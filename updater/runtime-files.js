'use strict';

const { posix, join } = require('node:path');
const { REVISION, SHA256 } = require('./config');
const CONTROL_CHARACTER_MAX = 31;
const DELETE_CHARACTER = 127;
const BACKSLASH = String.fromCharCode(92);

function safePath(value) {
  return typeof value === 'string' && value.length > 0 && !value.includes(BACKSLASH) && !value.includes(':') &&
    ![...value].some(character => character.charCodeAt(0) <= CONTROL_CHARACTER_MAX || character.charCodeAt(0) === DELETE_CHARACTER) &&
    !posix.isAbsolute(value) && posix.normalize(value) === value && !value.split('/').includes('..');
}

function validateManifest(manifest, { revision, sourceRepository }) {
  validateManifestHeader(manifest, revision);
  if (manifest.publicRepository !== 'https://github.com/' + sourceRepository) {
    throw new Error('Runtime manifest does not match UPDATER_SOURCE_REPOSITORY.');
  }
  for (const [file, checksum] of Object.entries(manifest.files)) {
    if (!safePath(file) || !SHA256.test(checksum) || file.split('/').includes('node_modules') || file === 'release-manifest.json') {
      throw new Error('Invalid runtime manifest entry: ' + file);
    }
  }
  for (const file of ['public-server.js', 'release.json', 'package.json', 'package-lock.json', 'index.html']) {
    if (!Object.hasOwn(manifest.files, file)) throw new Error('Runtime manifest is missing ' + file);
  }
  if (!Object.keys(manifest.files).some(file => file.startsWith('public-assets/assets/' + revision + '/'))) {
    throw new Error('Runtime manifest does not cover versioned public assets.');
  }
}

function validateManifestHeader(manifest, revision) {
  if (!REVISION.test(revision) || manifest?.revision !== revision || manifest.kind !== 'runtime') throw new Error('Invalid runtime manifest.');
  if (!manifest.files || typeof manifest.files !== 'object' || Array.isArray(manifest.files)) throw new Error('Invalid runtime file mapping.');
}

async function walk(directory, { fs, prefix = '' }) {
  const entries = await fs.readdir(join(directory, prefix), { withFileTypes: true });
  const groups = await Promise.all(entries.map(async entry => {
    const file = prefix ? prefix + '/' + entry.name : entry.name;
    if (!safePath(file) || entry.isSymbolicLink()) throw new Error('Unsupported runtime path: ' + file);
    if (entry.isDirectory()) return file === 'node_modules' ? [] : walk(directory, { fs, prefix: file });
    if (!entry.isFile()) throw new Error('Unsupported runtime file: ' + file);
    return [file];
  }));
  return groups.flat();
}

async function verifyRuntime({ directory, revision, sourceRepository, fs, checksum, installed = false }) {
  const manifest = JSON.parse(await fs.readFile(join(directory, 'release-manifest.json'), 'utf8'));
  validateManifest(manifest, { revision, sourceRepository });
  if (!installed) {
    try { await fs.lstat(join(directory, 'node_modules')); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      await verifyContents({ directory, manifest, fs, checksum });
      return manifest;
    }
    throw new Error('Runtime archive must not contain node_modules.');
  }
  await verifyContents({ directory, manifest, fs, checksum });
  return manifest;
}

async function verifyContents({ directory, manifest, fs, checksum }) {
  const files = await walk(directory, { fs });
  const expected = new Set([...Object.keys(manifest.files), 'release-manifest.json']);
  if (files.length !== expected.size || files.some(file => !expected.has(file))) throw new Error('Runtime contains missing or unlisted files.');
  for (const [file, hash] of Object.entries(manifest.files)) {
    if (await checksum(join(directory, file)) !== hash) throw new Error('Runtime checksum mismatch: ' + file);
  }
  const release = JSON.parse(await fs.readFile(join(directory, 'release.json'), 'utf8'));
  if (release.revision !== manifest.revision) throw new Error('Runtime release revision mismatch.');
}

async function extractRuntime({ archive, directory, tar }) {
  const paths = new Set();
  await tar.list({ file: archive, strict: true, onEntry: entry => {
    const path = entry.type === 'Directory' && entry.path.endsWith('/') ? entry.path.slice(0, -1) : entry.path;
    if (!safePath(path) || !['File', 'Directory'].includes(entry.type) || paths.has(path)) {
      throw new Error('Unsafe or duplicate archive entry: ' + entry.path);
    }
    paths.add(path);
  } });
  await tar.extract({ file: archive, cwd: directory, strict: true, preservePaths: false });
}

module.exports = { safePath, walk, verifyRuntime, extractRuntime };
