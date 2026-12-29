'use strict';

const { HttpError, HTTP } = require('./errors');
const { json, requireMethod } = require('./http');
const input = require('./admin-input');
const { validateSettings } = require('./site-policy');
const cloudModel = require('../js/cloud-sync-model');
const QUERY_FIELDS = Object.freeze({ overview: [], usage: [], settings: [], templates: [], accounts: ['userId'],
  cloud: ['userId'], cache: ['id'], audit: ['day', 'userId', 'requestId', 'operation', 'errorsOnly', 'before'] });

function validateQuery({ name, params }) {
  for (const field of params.keys()) {
    if (!QUERY_FIELDS[name].includes(field) || params.getAll(field).length !== 1) throw input.invalid('管理查詢參數無效或重複。');
  }
}

function cacheNames(id) {
  return ['public:v1:set:' + id, 'public:v1:cover:' + id + ':card', 'public:v1:cover:' + id + ':fullsize'];
}

async function cloudInfo({ storage, userId, metrics, clock }) {
  const raw = await storage.raw('cloud-sync:' + userId);
  const value = raw === null ? null : cloudModel.validateEnvelope(JSON.parse(raw));
  const records = value?.snapshot.records ?? [];
  const counts = Object.fromEntries(['drafts', 'templates', 'players'].map(group =>
    [group, new Set(records.filter(record => record.group === group).map(record => record.id)).size]));
  const today = await metrics.daily(new Date(clock()).toISOString().slice(0, 'YYYY-MM-DD'.length), { userId });
  return { userId, exists: value !== null, updatedAt: value?.updatedAt ?? null, cleared: value?.cleared ?? false,
    bytes: raw === null ? 0 : Buffer.byteLength(raw), counts, versions: records.length, todaySyncErrors: today.syncErrors };
}

async function serviceResult(action) {
  try { return { status: 'ok', value: await action() }; } catch (error) {
    return { status: 'error', error: error.message };
  }
}

function createReadOperations({ storage, policy, templates, accounts, metrics, health, control, clock, config }) {
  return Object.freeze({
    overview: async () => ({ website: await serviceResult(health), updater: await serviceResult(() => control({ action: 'status', userId: config.adminUserId })),
      today: await metrics.daily(new Date(clock()).toISOString().slice(0, 'YYYY-MM-DD'.length)), retentionDays: config.auditDays }),
    audit: context => metrics.audit(context.url.searchParams),
    usage: () => metrics.usage(),
    settings: () => policy.settings(),
    templates: () => templates.current(),
    accounts: context => context.url.searchParams.has('userId') ? accounts.inspect(input.positive(context.url.searchParams.get('userId'))) : accounts.list(),
    cloud: context => cloudInfo({ storage, userId: input.positive(context.url.searchParams.get('userId')), metrics, clock }),
    cache: async context => {
      const id = input.positive(context.url.searchParams.get('id'));
      return { id, entries: await Promise.all(cacheNames(id).map(name => storage.cacheInfo(name))) };
    },
  });
}

function createWriteOperations({ storage, templates, accounts }) {
  return Object.freeze({
    accounts: ({ value, actorId, trace }) => accounts.change({ value, actorId, trace }),
    templates: ({ value }) => templates.save(value),
    settings: async ({ value }) => {
      const command = validateSettings(value);
      const next = { ...command, revision: command.revision + 1 };
      if (!await storage.save({ name: 'site-settings', revision: command.revision, value: next })) {
        throw new HttpError(HTTP.CONFLICT, '網站設定已被其他頁面修改，請重新載入後確認。', { code: 'settings_conflict' });
      }
      return next;
    },
    cache: async ({ value }) => {
      const id = input.positive(input.object(value).id);
      const removed = await storage.clearCache(cacheNames(id));
      if (removed < 0) throw new HttpError(HTTP.CONFLICT, '此譜面正有查詢進行中，請待查詢完成後再清除快取。', { code: 'cache_in_use' });
      return { id, removed };
    },
  });
}

function createOperations(options) {
  const readers = createReadOperations(options);
  const writers = createWriteOperations(options);
  const handles = path => path.startsWith('/api/admin/operations/');
  const route = async context => {
    const name = context.url.pathname.slice('/api/admin/operations/'.length);
    const write = context.request.method === 'POST';
    const action = (write ? writers : readers)[name];
    if (!Object.hasOwn(write ? writers : readers, name)) throw new HttpError(HTTP.NOT_FOUND, '找不到管理操作。', { code: 'admin_operation_not_found' });
    requireMethod(context.request, write ? 'POST' : 'GET');
    context.trace.record({ operation: 'admin_' + name });
    let result;
    if (write) {
      if (context.url.search) throw input.invalid('管理寫入不接受查詢參數。');
      const value = await input.readJson(context.request);
      await options.authorize(context);
      result = await action({ value, actorId: context.trace.read().userId, trace: context.trace });
    } else {
      validateQuery({ name, params: context.url.searchParams });
      result = await action(context);
    }
    await options.authorize(context);
    return json(context.response, HTTP.OK, result);
  };
  return Object.freeze({ handles, route });
}

module.exports = { createOperations };
