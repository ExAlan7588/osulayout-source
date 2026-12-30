'use strict';

// A stable PM2 entry point, outside the releases it starts. No PM2 socket or password is needed.
const fs = require('node:fs');
const { join } = require('node:path');
const { get } = require('node:http');
const root = join(__dirname, 'releases');
const file = join(root, 'deployment.json');
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const now = () => new Date().toISOString();

function save(next) {
  fs.writeFileSync(file + '.new', JSON.stringify(next) + '\n', { mode: 0o600, flush: true });
  fs.renameSync(file + '.new', file);
  Object.assign(state, next);
}

function finish(status, error) {
  const job = { ...state.job, status, finishedAt: now(), error };
  const next = { ...state, job, history: [...state.history, job] };
  if (status === 'complete') {
    job.stage = 'complete';
    next.previous = state.current;
    next.current = job.target;
  }
  save(next);
}

function checkServer(config, revision) {
  return new Promise((resolve, reject) => {
    const request = get({ host: config.host, port: config.port, path: '/healthz',
      headers: { Host: new URL(config.origin).host, 'X-Real-IP': '127.0.0.1' },
      signal: AbortSignal.timeout(5000), agent: false }, response => {
      let data = '';
      response.setEncoding('utf8');
      response.on('data', part => { data += part; });
      response.on('error', reject);
      response.on('end', () => resolve({ status: response.statusCode, data }));
    });
    request.on('error', reject);
  }).then(({ status, data }) => {
    const reply = JSON.parse(data);
    if (status !== 200 || reply.status !== 'ok' || reply.revision !== revision || reply.pid !== process.pid) {
      throw new Error('網站回應與要啟動的版本不符。');
    }
  });
}

async function boot() {
  let release = state.current;
  if (state.job?.status === 'running') {
    if (state.job.stage === 'switching') {
      // A crash before readiness leaves stage=health. The next start uses the last good release.
      save({ ...state, job: { ...state.job, stage: 'health' } });
      release = state.job.target;
    } else {
      finish('interrupted', '上次更新未完成，已保留原版本。');
    }
  }
  if (!/^[0-9a-f]{40}$/.test(release.revision)) throw new Error('網站版本識別碼無效。');
  const directory = join(root, release.revision);
  const deadline = setTimeout(() => { console.error('網站啟動逾時。'); process.exit(1); }, 30000);
  const { start } = require(join(directory, 'public-server.js'));
  const config = await start({ release, deployment: { root, state, save, finish } });
  await checkServer(config, release.revision);
  if (state.job?.status === 'running' && state.job.stage === 'health') finish('complete');
  clearTimeout(deadline);
}

process.umask(0o077);
boot().catch(error => {
  console.error('網站啟動失敗', error);
  if (state.job?.status === 'running') finish('failed', '新版啟動失敗，已保留原版本。請查看網站日誌。');
  process.exit(1);
});
