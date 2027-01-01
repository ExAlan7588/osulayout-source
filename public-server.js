'use strict';

const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const { once } = require('node:events');
const { join } = require('node:path');
const { randomBytes, createHash } = require('node:crypto');
const { loadConfig } = require('./backend/config');
const { openDatabase } = require('./backend/database');
const { createStorage } = require('./backend/storage');
const { Upstream } = require('./backend/upstream');
const { Sessions } = require('./backend/sessions');
const { OAuth } = require('./backend/oauth');
const { DataService } = require('./backend/data-service');
const { Application } = require('./backend/application');
const { createAssets } = require('./backend/assets');
const { createTrace } = require('./backend/trace');
const { manageServer } = require('./backend/server-lifecycle');
const { createAdmin } = require('./backend/admin');
const { createChangelog } = require('./backend/changelog');
const { createCloudSync } = require('./backend/cloud-sync');
const { createSitePolicy } = require('./backend/site-policy');
const { createAccountAdmin } = require('./backend/admin-accounts');
const { createMetrics } = require('./backend/admin-metrics');
const { createOfficialTemplates } = require('./backend/official-templates');
const { createOperations } = require('./backend/admin-operations');
const initialChangelog = require('./js/changelog-data');
const { createUpdateControl } = require('./backend/update-control');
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
          store.audit({
            time: new Date(clock()).toISOString(), requestId, ...trace.read(), status: response.statusCode, outcome,
            method: request.method, durationMs: clock() - startedAt,
          });
        } catch (error) { logError(error, requestId); }
      }
    }
  };
}

async function start({ release, deployment } = {}) {
  process.umask(0o077);
  const config = loadConfig(process.env, release?.revision);
  const clock = Date.now;
  const random = () => randomBytes(RANDOM_BYTES).toString('base64url');
  const digest = value => createHash('sha256').update(value).digest('hex');
  const store = createStorage({ db: openDatabase(config.database), config, clock });
  const health = () => {
    store.health();
    return { status: 'ok', revision: config.revision ?? 'development', pid: process.pid };
  };
  const pending = new Set();
  const server = createServer();
  const restart = manageServer(server, store, pending);
  const control = createUpdateControl({ config, deployment, restart });
  const application = createApplication({ store, config, clock, random, digest, health, control });
  const handle = requestHandler({ application, store, clock, random });
  server.requestTimeout = config.timeoutMs;
  server.headersTimeout = config.timeoutMs;
  server.on('request', (request, response) => {
    const task = handle(request, response);
    pending.add(task);
    void task.finally(() => pending.delete(task));
  });
  server.listen(config.port, config.host);
  await once(server, 'listening');
  console.log(JSON.stringify({ event: 'listening', origin: config.origin, revision: config.revision }));
  return config;
}

function createApplication({ store, config, clock, random, digest, health, control }) {
  const policy = createSitePolicy({ storage: store, clock });
  const upstream = new Upstream({ config, store, fetchPage: fetch, clock });
  const sessions = new Sessions({ config, store, upstream, clock, random, digest, policy });
  const oauth = new OAuth({ config, store, upstream, sessions, random, digest });
  const data = new DataService({ config, store, upstream, sessions });
  const assets = createAssets({ config, read: file =>
    readFile(join(file.endsWith('.ogg') && config.media ? config.media : __dirname, file)) });
  const changelog = createChangelog({ store, initial: initialChangelog, random });
  const officialTemplates = createOfficialTemplates({ storage: store });
  const accounts = createAccountAdmin({ storage: store, policy, config, clock, random });
  const metrics = createMetrics({ storage: store, adminUserId: config.adminUserId });
  const authorize = async context => {
    const session = await sessions.requireSession(context.request);
    if (session.value.user.id !== config.adminUserId) throw new HttpError(HTTP.FORBIDDEN, '此帳號沒有系統管理權限。', { code: 'admin_required' });
    return session;
  };
  const operations = createOperations({ storage: store, data, policy, templates: officialTemplates, accounts, metrics, health, clock, config, authorize });
  const admin = createAdmin({ config, sessions, digest, control, revision: config.revision, changelog, operations });
  const cloudSync = createCloudSync({ store, sessions, config, digest, random, clock, policy });
  const application = new Application({ config, store, sessions, oauth, data, assets, digest, health, admin, changelog, cloudSync, policy, officialTemplates });
  return application;
}

if (require.main === module) start().catch(error => {
  console.error(error.message);
  logError(error, 'startup');
  process.exitCode = 1;
});

module.exports = { start };
