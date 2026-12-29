'use strict';

const { join } = require('node:path');
const OWNER_ONLY_DIRECTORY = 0o700;
const OWNER_ONLY_FILE = 0o600;

function createWorkerEvents({ directory, fs, clock, runtime, revision }) {
  const slot = runtime.env.NODE_APP_INSTANCE;
  let snapshot = Object.freeze({ pid: runtime.pid, slot: slot ?? null, revision });
  return Object.freeze({
    async record(event) {
      if (!['readyAt', 'shutdownStartedAt', 'shutdownCompleteAt'].includes(event)) throw new Error('Invalid worker lifecycle event.');
      const value = Object.freeze({ ...snapshot, [event]: clock() });
      await fs.mkdir(directory, { recursive: true, mode: OWNER_ONLY_DIRECTORY });
      const file = join(directory, String(runtime.pid) + '.json');
      await fs.writeFile(file + '.pending', JSON.stringify(value), { mode: OWNER_ONLY_FILE });
      await fs.rename(file + '.pending', file);
      snapshot = value;
    },
  });
}

module.exports = { createWorkerEvents };
