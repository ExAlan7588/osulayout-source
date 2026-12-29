'use strict';

const fs = require('node:fs/promises');
const { createReadStream, createWriteStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const { createServer, request } = require('node:http');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream/promises');
const { setTimeout: wait } = require('node:timers/promises');
const { join } = require('node:path');
const tar = require('tar');
const { loadUpdaterConfig, REVISION } = require('./config');
const { createGitHub } = require('./github');
const { createStateStore } = require('./state');
const { createProcessManager } = require('./process-manager');
const { UpdateController } = require('./controller');
const { deploy } = require('./deployment');
const { listen } = require('./server');
const COMMAND_BUFFER_BYTES = 16 * 1024 * 1024;

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function initialize({ config, manager }) {
  await manager.inventory(config.initialDirectory);
  const release = JSON.parse(await fs.readFile(join(config.initialDirectory, 'release.json'), 'utf8'));
  if (!REVISION.test(release.revision ?? '')) throw new Error('Initial deployment must contain a full release revision.');
  return { current: { directory: config.initialDirectory, revision: release.revision,
    version: release.version ?? release.revision, sourceUrl: config.initialSourceUrl },
    previous: null, recovery: null, candidate: null, checkedAt: null, job: null, history: [] };
}

async function main() {
  const config = loadUpdaterConfig(process.env);
  const report = error => console.error(JSON.stringify({ event: 'updater_error', message: error.message, stack: error.stack }));
  const runCommand = promisify(execFile);
  const run = (command, args, options) => runCommand(command, args, { ...options, maxBuffer: COMMAND_BUFFER_BYTES, shell: false });
  const manager = createProcessManager({ config, run, fs, environment: process.env });
  const store = createStateStore({ directory: config.stateDirectory, fs, clock: Date.now });
  const state = await store.load(() => initialize({ config, manager }));
  const github = createGitHub({ config, fetchPage: fetch, digest: bytes => createHash('sha256').update(bytes).digest('hex') });
  await fs.mkdir(config.releasesDirectory, { recursive: true });
  const dependencies = { fs, tar, github, checksum, pipeline, createWriteStream, manager, request, clock: Date.now, wait };
  const execute = ({ job, stage }) => deploy({ config, job, stage, dependencies });
  const onFatal = error => { report(error); process.exit(1); };
  const controller = new UpdateController({ state, store, github, execute, clock: Date.now, random: randomUUID, report, onFatal });
  const server = await listen({ config, controller, createServer, fs, report });
  console.log(JSON.stringify({ event: 'updater_listening', repository: config.repository }));
  const stop = () => server.close(error => {
    if (error) { report(error); process.exitCode = 1; }
  });
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

if (require.main === module) main().catch(error => { console.error(error.stack); process.exitCode = 1; });

module.exports = { main };
