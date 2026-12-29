'use strict';

const { join } = require('node:path');
const POLL_INTERVAL_MS = 250;
const HTTP_OK = 200;

function readHealth({ config, request }) {
  return new Promise((resolve, reject) => {
    const outgoing = request({
      host: config.healthHost, port: config.healthPort, path: '/healthz', agent: false,
      headers: { Host: new URL(config.origin).host, 'X-Real-IP': config.healthHost },
      signal: AbortSignal.timeout(config.requestTimeoutMs),
    }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('error', reject);
      response.on('end', () => {
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (response.statusCode !== HTTP_OK || value.status !== 'ok') throw new Error('Deployed service health check failed.');
          resolve(value);
        } catch (error) { reject(error); }
      });
    });
    outgoing.on('error', reject);
    outgoing.end();
  });
}

async function verifyWorkers({ config, target, inventory, request, clock, wait }) {
  const workers = await inventory(target.directory);
  const expected = new Set(workers.map(worker => worker.pid));
  const observed = new Set();
  const deadline = clock() + config.readyTimeoutMs;
  while (clock() < deadline && observed.size !== expected.size) {
    const health = await readHealth({ config, request });
    if (health.revision !== target.revision || !expected.has(health.pid)) throw new Error('Health response came from an unexpected worker or revision.');
    observed.add(health.pid);
    if (observed.size !== expected.size) await wait(POLL_INTERVAL_MS);
  }
  if (observed.size !== expected.size) throw new Error('Health verification did not reach every cluster worker before the ready deadline.');
  const current = await inventory(target.directory);
  if (current.some(worker => !expected.has(worker.pid))) throw new Error('Worker inventory changed during health verification.');
  return current;
}

async function verifyLifecycle({ before, after, target, config, fs, startedAt }) {
  const read = async worker => JSON.parse(await fs.readFile(join(config.workerEventsDirectory, String(worker.pid) + '.json'), 'utf8'));
  const oldEvents = await Promise.all(before.map(read));
  const newEvents = await Promise.all(after.map(read));
  for (const event of newEvents) {
    const previous = oldEvents.find(value => value.slot === event.slot);
    validateReady({ event, previous, target, startedAt });
    validateShutdown({ event, previous });
  }
}

function validateReady({ event, previous, target, startedAt }) {
  if (event.slot === null || !previous || event.revision !== target.revision ||
      !Number.isFinite(event.readyAt) || event.readyAt < Date.parse(startedAt)) {
    throw new Error('Worker ready evidence is missing or does not match this deployment.');
  }
}

function validateShutdown({ event, previous }) {
  if (!Number.isFinite(previous.shutdownStartedAt) || !Number.isFinite(previous.shutdownCompleteAt) ||
      event.readyAt > previous.shutdownStartedAt || previous.shutdownCompleteAt < previous.shutdownStartedAt) {
    throw new Error('Worker lifecycle evidence does not prove ready-before-shutdown and graceful completion; a timeout, restart, or forced shutdown may have occurred.');
  }
}

module.exports = { verifyWorkers, verifyLifecycle };
