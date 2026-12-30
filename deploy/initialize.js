'use strict';

const { join } = require('node:path');
const { mkdir, writeFile } = require('node:fs/promises');
const { loadConfig } = require('../backend/config');
const { releases } = require('../backend/releases');

async function initialize() {
  process.umask(0o077);
  const [revision, root = '/opt/osulayout/releases'] = process.argv.slice(2);
  if (!/^[0-9a-f]{40}$/.test(revision ?? '')) throw new Error('請提供已核准的完整 Git 版本。');
  const { repository, assets } = loadConfig(process.env, revision);
  await mkdir(root, { recursive: true, mode: 0o700 });
  const source = releases({ root, repository, assets });
  const latest = await source.check();
  if (latest.revision !== revision) throw new Error('遠端版本已變更，請重新核對。');
  await source.prepare(revision);
  const current = { revision, version: latest.version };
  const state = { current, previous: null, job: null, history: [] };
  await writeFile(join(root, 'deployment.json'), JSON.stringify(state) + '\n', { mode: 0o600, flag: 'wx', flush: true });
  console.log('網站已備妥', current);
}

initialize().catch(error => { console.error(error); process.exitCode = 1; });
