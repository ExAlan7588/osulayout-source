'use strict';

const { HttpError, HTTP } = require('./errors');
const { json, requireMethod } = require('./http');
const model = require('../js/changelog-model');
const { mergeSubmission } = require('./changelog-merge');

async function readSubmission(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') {
    throw new HttpError(HTTP.BAD_REQUEST, '更新紀錄需使用 JSON 傳送。', { code: 'invalid_changelog_body' });
  }
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new HttpError(HTTP.BAD_REQUEST, '更新紀錄的 JSON 格式無效。', { code: 'invalid_changelog_body' });
  }
}

function submission(value, random) {
  if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0 || !value.entry) {
    throw new HttpError(HTTP.BAD_REQUEST, '請提供修訂編號及更新紀錄。', { code: 'invalid_changelog_body' });
  }
  try {
    const entry = model.entry({ ...value.entry, id: value.entry.id === null ? random() : value.entry.id });
    return { revision: value.revision, entry, creating: value.entry.id === null };
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new HttpError(HTTP.BAD_REQUEST, error.message, { code: 'invalid_changelog_entry' });
  }
}

function createView(initial) {
  const baseline = model.entries(initial);
  return saved => {
    const ids = new Set(saved.entries.map(item => item.id));
    const versions = new Set(saved.entries.map(item => item.version));
    const entries = [...saved.entries, ...baseline.filter(item => !ids.has(item.id) && !versions.has(item.version))]
      .sort((left, right) => right.date.localeCompare(left.date));
    return model.document({ revision: saved.revision, entries });
  };
}

function createCommit({ store, view }) {
  return async ({ saved, command, next }) => {
    const result = view(next);
    if (saved.revision !== command.revision || !await store.publishChangelog({ revision: command.revision, value: next })) {
      throw conflict();
    }
    return result;
  };
}

function conflict() {
  return new HttpError(HTTP.CONFLICT, '其他頁面已發布更新。請先備份文字，再重新載入清單核對後發布。', { code: 'changelog_conflict' });
}

function createChangelog({ store, initial, random }) {
  const view = createView(initial);
  const load = async () => model.document(await store.readJson('changelog') ?? { revision: 0, entries: [] });
  const commit = createCommit({ store, view });
  const publish = async value => {
    const command = submission(value, random);
    const saved = await load();
    const current = view(saved);
    if (!command.creating && !current.entries.some(item => item.id === command.entry.id)) {
      throw new HttpError(HTTP.NOT_FOUND, '要編輯的更新紀錄不存在。', { code: 'changelog_not_found' });
    }
    if (current.entries.some(item => item.id !== command.entry.id && item.version === command.entry.version)) {
      throw new HttpError(HTTP.CONFLICT, '此版本已有更新紀錄，請選取該紀錄編輯。', { code: 'changelog_version_exists' });
    }
    const next = { revision: saved.revision + 1, entries: [command.entry, ...saved.entries.filter(item => item.id !== command.entry.id)] };
    return commit({ saved, command, next });
  };
  const merge = async (value, incoming) => {
    const saved = await load();
    if (Number.isSafeInteger(value?.revision) && saved.revision !== value.revision) throw conflict();
    const command = mergeSubmission({ value, current: view(saved), incoming });
    const next = { revision: saved.revision + 1, entries: command.entries };
    return commit({ saved, command, next });
  };
  const route = async context => {
    requireMethod(context.request, 'GET');
    if (context.url.search) throw new HttpError(HTTP.BAD_REQUEST, '更新紀錄不接受查詢參數。', { code: 'invalid_changelog_route' });
    context.trace.record({ operation: 'changelog_read' });
    return json(context.response, HTTP.OK, view(await load()));
  };
  return Object.freeze({ route, publish, merge, current: async () => view(await load()), readSubmission });
}

module.exports = { createChangelog };
