'use strict';

const input = require('./admin-input');
const { HttpError, HTTP } = require('./errors');
const { json, requireMethod } = require('./http');

function localized(value, label) {
  input.object(value);
  return { 'zh-Hant': input.text(value['zh-Hant'], label + '（繁中）'), en: input.text(value.en, label + '（英文）') };
}

function entry(value) {
  input.object(value);
  const id = input.text(value.id, '範本 ID');
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw input.invalid('範本 ID 只接受英數字、底線及連字號。');
  return { id, name: localized(value.name, '範本名稱'), description: localized(value.description, '範本介紹'),
    text: input.text(value.text, 'BBCode'), published: input.flag(value.published), recommended: input.flag(value.recommended) };
}

function catalog(value) {
  input.object(value);
  if (!Array.isArray(value.entries)) throw input.invalid('範本清單格式無效。');
  const entries = value.entries.map(entry);
  if (new Set(entries.map(item => item.id)).size !== entries.length) throw input.invalid('範本 ID 不可重複。');
  return { revision: input.revision(value.revision), entries };
}

function createOfficialTemplates({ storage }) {
  const current = async () => catalog(await storage.read('official-templates') ?? { revision: 0, entries: [] });
  const save = async value => {
    const command = catalog(value);
    const next = { ...command, revision: command.revision + 1 };
    if (!await storage.save({ name: 'official-templates', revision: command.revision, value: next })) {
      throw new HttpError(HTTP.CONFLICT, '官方範本已被其他頁面修改，請先保留內容再重新載入。', { code: 'templates_conflict' });
    }
    return next;
  };
  const route = async context => {
    requireMethod(context.request, 'GET');
    if (context.url.search) throw input.invalid('官方範本不接受查詢參數。');
    const value = await current();
    return json(context.response, HTTP.OK, { ...value, entries: value.entries.filter(item => item.published) });
  };
  return Object.freeze({ current, save, route });
}

module.exports = { createOfficialTemplates };
