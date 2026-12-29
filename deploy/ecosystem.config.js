'use strict';

const { resolve, isAbsolute, join } = require('node:path');
const WORKER_COUNT = 2;
const READY_TIMEOUT_MS = 30000;
const SHUTDOWN_TIMEOUT_MS = 60000;
const releaseDirectory = process.env.OSULAYOUT_RELEASE_DIR;
if (!releaseDirectory || !isAbsolute(releaseDirectory)) {
  throw new Error('OSULAYOUT_RELEASE_DIR 必須指向已備妥的版本絕對路徑。');
}

module.exports = {
  apps: [{
    name: 'osulayout',
    cwd: resolve(releaseDirectory),
    script: join(releaseDirectory, 'public-server.js'),
    interpreter: '/usr/local/bin/node',
    node_args: ['--env-file=/etc/osulayout/osulayout.env'],
    exec_mode: 'cluster',
    instances: WORKER_COUNT,
    wait_ready: true,
    listen_timeout: READY_TIMEOUT_MS,
    kill_timeout: SHUTDOWN_TIMEOUT_MS,
    watch: false,
    env: { NODE_ENV: 'production' },
  }],
};
