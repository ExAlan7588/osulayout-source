'use strict';

const { createServer, request } = require('node:http');
const { readFile } = require('node:fs/promises');
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { setTimeout: wait } = require('node:timers/promises');
const { loadConfig } = require('./backend/config');
const { createStore } = require('./backend/redis-store');
const { Upstream } = require('./backend/upstream');
const { Sessions } = require('./backend/sessions');
const { OAuth } = require('./backend/oauth');
const { DataService } = require('./backend/data-service');
const { Application } = require('./backend/application');
const { createAssets } = require('./backend/assets');
const { createTrace } = require('./backend/trace');
const { createActivity, bindLifecycle } = require('./backend/server-lifecycle');
const { createAdmin } = require('./backend/admin');
const { createChangelog } = require('./backend/changelog');
const { createCloudSync } = require('./backend/cloud-sync');
const { createOperationsStore } = require('./backend/operations-store');
const { createSitePolicy } = require('./backend/site-policy');
const { createAccountAdmin } = require('./backend/admin-accounts');
const { createMetrics } = require('./backend/admin-metrics');
const { createOfficialTemplates } = require('./backend/official-templates');
const { createOperations } = require('./backend/admin-operations');
const initialChangelog = require('./js/changelog-data');
const { createUpdateControl } = require('./backend/update-control');
const { createWorkerEvents } = require('./backend/worker-events');
const release = require('./release.json');
const { HTTP, HttpError } = require('./backend/errors');
const { json, redirect, securityHeaders } = require('./backend/http');
const RANDOM_BYTES = 32;

function logError(error, requestId) {
  console.error(JSON.stringify({
    event: 'server_error', requestId, name: error.name, code: error.code ?? 'internal_error',
    frames: error.stack?.split(String.fromCharCode(10)).slice(1),
  }));
}

function fail(response, error, context) {
  if (error.retryAfter) response.setHeader('Retry-After', String(error.retryAfter));
  if (context?.url.pathname === '/auth/osu/callback') {
    return redirect(response, '/?auth_error=' + encodeURIComponent(error.code ?? 'login_failed'));
  }
  const status = error.status ?? HTTP.UNAVAILABLE;
  const message = error.status ? error.message : '服務暫時無法完成請求，請稍後重試。';
  const restriction = error.restriction ? { reason: error.restriction.reason } : undefined;
  json(response, status, { error: message, code: error.code ?? 'service_unavailable', requestId: context?.requestId, restriction });
}

function requestHandler({ application, store, clock, random }) {
  return async (request, response) => {
    const requestId = random();
    const trace = createTrace();
    const startedAt = clock();
    let context;
    let outcome = 'ok';
    securityHeaders(response, requestId);
    try {
      context = application.context(request, response, { requestId, trace });
      await application.route(context);
    } catch (error) {
      outcome = error.code ?? 'internal_error';
      if (Number.isSafeInteger(error.userId)) trace.record({ userId: error.userId });
      if (!error.status) logError(error, requestId);
      if (!response.writableEnded) fail(response, error, context);
    } finally {
      if (context && trace.read().operation !== 'static') {
        try {
          await store.audit({
            time: new Date(clock()).toISOString(), requestId, ...trace.read(), status: response.statusCode, outcome,
            method: request.method, durationMs: clock() - startedAt,
          });
        } catch (error) { logError(error, requestId); }
      }
    }
  };
}

function createPublicServer({ application, store, clock, random, activity }) {
  const handle = requestHandler({ application, store, clock, random });
  return createServer((request, response) => activity.track(handle(request, response)));
}

async function start() {
  const config = loadConfig(process.env);
  const { createClient } = require('redis');
  const client = createClient({ url: config.redisUrl, disableOfflineQueue: true, socket: { reconnectStrategy: false, connectTimeout: config.timeoutMs } });
  client.on('error', error => logError(error, 'redis'));
  await client.connect();
  const random = () => randomBytes(RANDOM_BYTES).toString('base64url');
  const digest = value => createHash('sha256').update(value).digest('hex');
  const clock = Date.now;
  const health = async () => { await client.ping(); return { status: 'ok', revision: release.revision, pid: process.pid }; };
  const control = createUpdateControl({ socketPath: config.updateSocket, request });
  const { store, application } = createApplication({ client, config, clock, random, digest, health, control });
  const activity = createActivity();
  const server = createPublicServer({ application, store, clock, random, activity });
  const workerEvents = createWorkerEvents({ directory: config.workerEventsDirectory, fs, clock, runtime: process, revision: release.revision });
  server.requestTimeout = config.timeoutMs;
  server.headersTimeout = config.timeoutMs;
  server.on('error', error => { logError(error, 'listen'); process.exitCode = 1; client.destroy(); });
  bindLifecycle({ server, activity, client, runtime: process, workerEvents, onFailure: error => {
    logError(error, 'shutdown'); process.exitCode = 1;
  } });
  server.listen(config.port, config.host, () => { void workerEvents.record('readyAt').then(() => {
    console.log(JSON.stringify({ event: 'listening', origin: config.origin, revision: release.revision }));
    if (process.send) process.send('ready');
  }, error => { logError(error, 'ready'); process.exitCode = 1; server.close(); client.destroy(); }); });
}

function createApplication({ client, config, clock, random, digest, health, control }) {
  const store = createStore({ client, config, clock, random });
  const storage = createOperationsStore({ client, config });
  const policy = createSitePolicy({ storage, clock });
  const upstream = new Upstream({ config, store, fetchPage: fetch, clock });
  const sessions = new Sessions({ config, store, upstream, clock, random, digest, wait, policy, storage });
  const oauth = new OAuth({ config, store, upstream, sessions, random, digest });
  const data = new DataService({ config, store, upstream, sessions, clock, random, wait });
  const assets = createAssets({ config, read: file => readFile(join(__dirname, file)) });
  const changelog = createChangelog({ store, initial: initialChangelog, random });
  const officialTemplates = createOfficialTemplates({ storage });
  const accounts = createAccountAdmin({ storage, policy, config, clock, random });
  const metrics = createMetrics({ storage });
  const authorize = async context => {
    const session = await sessions.requireSession(context.request);
    if (session.value.user.id !== config.adminUserId) throw new HttpError(HTTP.FORBIDDEN, '此帳號沒有系統管理權限。', { code: 'admin_required' });
    return session;
  };
  const operations = createOperations({ storage, policy, templates: officialTemplates, accounts, metrics, health, control, clock, config, authorize });
  const admin = createAdmin({ config, sessions, digest, control, revision: release.revision, changelog, operations });
  const cloudSync = createCloudSync({ store, sessions, config, digest, random, clock, policy });
  const application = new Application({ config, store, sessions, oauth, data, assets, digest, health, admin, changelog, cloudSync, policy, officialTemplates });
  return { store, application };
}

if (require.main === module) start().catch(error => {
  console.error(error.message);
  logError(error, 'startup');
  process.exitCode = 1;
});

module.exports = { createPublicServer };
