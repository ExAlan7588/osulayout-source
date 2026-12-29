'use strict';

const { isAbsolute, resolve } = require('node:path');
const { isIP } = require('node:net');
const REPOSITORY = new RegExp('^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$');
const REVISION = /^[a-f0-9]{40}$/;
const SHA256 = /^[a-f0-9]{64}$/;
const OWNER_ONLY_DIRECTORY = 0o700;
const OWNER_ONLY_FILE = 0o600;
const SCHEMA = 1;
const DESCRIPTOR_NAME = 'osulayout-update.json';
const ARCHIVE_NAME = 'osulayout-runtime.tar.gz';
const MINIMUM_WORKERS = 2;

function required(env, key) {
  const value = env[key]?.trim();
  if (!value) throw new Error('Missing updater configuration: ' + key);
  return value;
}

function repositorySetting(env, key) {
  const value = required(env, key);
  if (!REPOSITORY.test(value)) throw new Error(key + ' must identify one GitHub OWNER/REPOSITORY.');
  return value;
}

function positive(env, key) {
  const value = Number(required(env, key));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(key + ' must be a positive integer.');
  return value;
}

function absolute(env, key) {
  const value = required(env, key);
  if (!isAbsolute(value)) throw new Error(key + ' must be an absolute path.');
  return resolve(value);
}

function sourceUrl(value, repository) {
  const url = new URL(value);
  if (url.origin !== 'https://github.com' || url.username || url.password || url.search || url.hash ||
      !url.pathname.startsWith('/' + repository + '/tree/') ||
      !REVISION.test(url.pathname.slice(('/' + repository + '/tree/').length))) {
    throw new Error('Source URL must identify a full commit in the configured public source repository.');
  }
  return url.href;
}

function loadUpdaterConfig(env) {
  const repository = repositorySetting(env, 'UPDATER_REPOSITORY');
  const sourceRepository = repositorySetting(env, 'UPDATER_SOURCE_REPOSITORY');
  const workers = positive(env, 'UPDATER_WORKERS');
  if (workers < MINIMUM_WORKERS) throw new Error('Rolling deployment requires at least two cluster workers.');
  const origin = new URL(required(env, 'PUBLIC_ORIGIN'));
  if (origin.protocol !== 'https:' || origin.href !== origin.origin + '/') throw new Error('Invalid PUBLIC_ORIGIN.');
  const healthHost = required(env, 'UPDATER_HEALTH_HOST');
  if (!isIP(healthHost)) throw new Error('UPDATER_HEALTH_HOST must be an explicit IP address.');
  return Object.freeze({
    repository, sourceRepository, workers, origin: origin.origin,
    token: env.UPDATER_GITHUB_TOKEN?.trim() ?? '', adminUserId: positive(env, 'ADMIN_OSU_USER_ID'),
    stateDirectory: absolute(env, 'UPDATER_STATE_DIR'), socketPath: absolute(env, 'UPDATE_SOCKET_PATH'),
    workerEventsDirectory: absolute(env, 'UPDATER_WORKER_EVENTS_DIR'),
    releasesDirectory: absolute(env, 'UPDATER_RELEASES_DIR'), assetsDirectory: absolute(env, 'UPDATER_ASSETS_DIR'),
    initialDirectory: absolute(env, 'UPDATER_INITIAL_DIR'),
    initialSourceUrl: sourceUrl(required(env, 'UPDATER_INITIAL_SOURCE_URL'), sourceRepository),
    appName: required(env, 'UPDATER_APP_NAME'), appEnvFile: absolute(env, 'UPDATER_APP_ENV_FILE'),
    node: absolute(env, 'UPDATER_NODE'), pm2: absolute(env, 'UPDATER_PM2'), npm: absolute(env, 'UPDATER_NPM'),
    healthHost, healthPort: positive(env, 'UPDATER_HEALTH_PORT'),
    requestTimeoutMs: positive(env, 'UPDATER_REQUEST_TIMEOUT_MS'),
    readyTimeoutMs: positive(env, 'UPDATER_READY_TIMEOUT_MS'), shutdownTimeoutMs: positive(env, 'UPDATER_SHUTDOWN_TIMEOUT_MS'),
  });
}

module.exports = {
  loadUpdaterConfig, repositorySetting, sourceUrl, REVISION, SHA256, SCHEMA, DESCRIPTOR_NAME, ARCHIVE_NAME,
  OWNER_ONLY_DIRECTORY, OWNER_ONLY_FILE,
};
