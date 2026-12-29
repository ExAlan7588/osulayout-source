'use strict';

const { HttpError, HTTP } = require('./errors');
const invalid = message => new HttpError(HTTP.BAD_REQUEST, message, { code: 'invalid_admin_input' });

async function readJson(request) {
  if (request.headers['content-type']?.split(';')[0].trim() !== 'application/json') throw invalid('請使用 JSON 傳送管理資料。');
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw invalid('管理資料的 JSON 格式無效。');
  }
}

function object(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid('請提供有效的資料物件。');
  return value;
}

function text(value, label, optional = false) {
  if (typeof value !== 'string' || !optional && !value.trim()) throw invalid(label + '不可空白。');
  return value.trim();
}

function positive(value) {
  const number = typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : value;
  if (!Number.isSafeInteger(number) || number <= 0) throw invalid('請輸入有效的數字 ID。');
  return number;
}

function revision(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw invalid('請提供有效的修訂編號。');
  return value;
}

function timestamp(value) {
  if (value === null) return null;
  if (!Number.isSafeInteger(value) || value < 0 || !Number.isFinite(new Date(value).getTime())) throw invalid('日期時間格式無效。');
  return value;
}

function flag(value) {
  if (typeof value !== 'boolean') throw invalid('開關設定格式無效。');
  return value;
}

function date(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid('請提供 YYYY-MM-DD 日期。');
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, value.length) !== value) throw invalid('日期不存在。');
  return value;
}

module.exports = { invalid, readJson, object, text, positive, revision, timestamp, flag, date };
