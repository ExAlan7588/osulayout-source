'use strict';

const { join } = require('node:path');
const { SCHEMA, OWNER_ONLY_DIRECTORY, OWNER_ONLY_FILE } = require('./config');

function createStateStore({ directory, fs, clock }) {
  const file = join(directory, 'state.json');
  const save = async value => {
    const next = Object.freeze({ ...value, schema: SCHEMA });
    const temporary = file + '.pending';
    const handle = await fs.open(temporary, 'w', OWNER_ONLY_FILE);
    try { await handle.writeFile(JSON.stringify(next, null, 2) + String.fromCharCode(10)); await handle.sync(); }
    finally { await handle.close(); }
    await fs.rename(temporary, file);
    const parent = await fs.open(directory, 'r');
    try { await parent.sync(); } finally { await parent.close(); }
    return next;
  };
  const load = async initialize => {
    await fs.mkdir(directory, { recursive: true, mode: OWNER_ONLY_DIRECTORY });
    await fs.chmod(directory, OWNER_ONLY_DIRECTORY);
    let value;
    try { value = JSON.parse(await fs.readFile(file, 'utf8')); } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return save(await initialize());
    }
    if (value.schema !== SCHEMA || !value.current || !Array.isArray(value.history)) throw new Error('Invalid updater state.');
    if (value.job?.status !== 'running') return value;
    const job = { ...value.job, status: 'interrupted', finishedAt: new Date(clock()).toISOString(),
      error: 'Updater stopped before the job completed. Inspect the recorded stage before retrying.' };
    const history = [...value.history, { id: job.id, action: job.action, userId: job.userId, status: job.status,
      version: job.target?.version ?? job.release?.version, stage: job.stage, error: job.error, finishedAt: job.finishedAt }];
    return save({ ...value, job, history });
  };
  return Object.freeze({ load, save });
}

module.exports = { createStateStore };
