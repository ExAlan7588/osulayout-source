'use strict';

const { HttpError, HTTP } = require('./errors');
const { json, TOKEN_PATTERN } = require('./http');
const model = require('../js/cloud-sync-model');

function requireMutation({ context, session, config, digest }) {
  const token = context.request.headers['x-csrf-token'];
  if (context.request.headers.origin !== config.origin || !TOKEN_PATTERN.test(token ?? '') ||
      digest(token) !== digest(session.value.csrf)) {
    throw new HttpError(HTTP.FORBIDDEN, '雲端同步驗證失敗，請重新整理後再試。', { code: 'sync_csrf_failed' });
  }
}

async function readSubmission(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(HTTP.BAD_REQUEST, '雲端同步需使用 JSON 傳送。', { code: 'invalid_sync_body' });
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (!value || value.revision !== null && (typeof value.revision !== 'string' || !value.revision)) {
      throw new Error('Invalid revision.');
    }
    model.validateSnapshot(value.snapshot);
    return value;
  } catch (error) {
    throw new HttpError(HTTP.BAD_REQUEST, '雲端同步資料格式無效：' + error.message, { code: 'invalid_sync_body' });
  }
}

function createCloudSync({ store, sessions, config, digest, random, clock, policy }) {
  const current = async userId => {
    const value = await store.readJson('cloud-sync:' + userId);
    return value === null ? { revision: null, updatedAt: null, snapshot: model.empty(), cleared: false } : model.validateEnvelope(value);
  };
  const route = async context => {
    context.trace.record({ operation: 'cloud_sync' });
    const session = await sessions.requireSession(context.request);
    const userId = session.value.user.id;
    context.trace.record({ userId, operation: 'cloud_sync' });
    await policy.requireFeature('sync');
    if (context.url.search) throw new HttpError(HTTP.BAD_REQUEST, '雲端同步不接受查詢參數。', { code: 'invalid_sync_path' });
    const method = context.request.method;
    if (!['GET', 'PUT', 'DELETE'].includes(method)) {
      throw new HttpError(HTTP.METHOD_NOT_ALLOWED, '雲端同步只接受 GET、PUT 或 DELETE。', { code: 'method_not_allowed' });
    }
    if (method === 'GET') {
      const value = await current(userId);
      await sessions.recheck(session);
      return json(context.response, HTTP.OK, value);
    }
    requireMutation({ context, session, config, digest });
    const submission = await readSubmission(context.request);
    const value = { revision: random(), updatedAt: clock(), snapshot: method === 'DELETE' ? model.empty() : submission.snapshot,
      cleared: method === 'DELETE' };
    await sessions.recheck(session);
    const saved = await store.saveCloudSync({ userId, revision: submission.revision, value });
    if (!saved) throw new HttpError(HTTP.CONFLICT, '雲端已有新版本，請再次同步以合併變更。', { code: 'sync_revision_conflict' });
    await sessions.recheck(session);
    return json(context.response, HTTP.OK, value);
  };
  return Object.freeze({ route });
}

module.exports = { createCloudSync };
