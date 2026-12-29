'use strict';

const { HttpError, HTTP } = require('./errors');
const input = require('./admin-input');
const { json, requireMethod } = require('./http');
const DEFAULT_SETTINGS = Object.freeze({ revision: 0, announcement: { enabled: false, message: '', startsAt: null, endsAt: null },
  maintenance: { lookup: false, sync: false, reason: '' } });

function validateSettings(value) {
  input.object(value);
  const announcement = input.object(value.announcement);
  const maintenance = input.object(value.maintenance);
  const next = { revision: input.revision(value.revision),
    announcement: { enabled: input.flag(announcement.enabled), message: input.text(announcement.message, '公告內容', !announcement.enabled),
      startsAt: input.timestamp(announcement.startsAt), endsAt: input.timestamp(announcement.endsAt) },
    maintenance: { lookup: input.flag(maintenance.lookup), sync: input.flag(maintenance.sync),
      reason: input.text(maintenance.reason, '維護原因', !maintenance.lookup && !maintenance.sync) } };
  if (next.announcement.startsAt !== null && next.announcement.endsAt !== null && next.announcement.endsAt <= next.announcement.startsAt) {
    throw input.invalid('公告結束時間必須晚於開始時間。');
  }
  return next;
}

function restrictionOf(raw) {
  if (raw === null) return null;
  let value;
  try { value = JSON.parse(raw); } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error('封鎖紀錄格式無效，請管理員重新設定封鎖原因。');
  }
  if (value === 1 || value === true) return { reason: '此為舊版封鎖紀錄，管理員尚未填寫原因。', legacy: true };
  input.object(value);
  return { reason: input.text(value.reason, '封鎖原因'), blockedAt: input.timestamp(value.blockedAt),
    updatedAt: input.timestamp(value.updatedAt), actorId: input.positive(value.actorId) };
}

function createSitePolicy({ storage, clock }) {
  const settings = async () => validateSettings(await storage.read('site-settings') ?? DEFAULT_SETTINGS);
  const status = async () => {
    const value = await settings();
    const notice = value.announcement;
    const active = notice.enabled && (notice.startsAt === null || notice.startsAt <= clock()) &&
      (notice.endsAt === null || notice.endsAt > clock());
    return { announcement: active ? notice : null, maintenance: value.maintenance };
  };
  const requireFeature = async feature => {
    const value = await settings();
    if (value.maintenance[feature]) throw new HttpError(HTTP.UNAVAILABLE, '此功能維護中：' + value.maintenance.reason, { code: 'feature_maintenance' });
  };
  const route = async context => {
    requireMethod(context.request, 'GET');
    if (context.url.search) throw input.invalid('網站狀態不接受查詢參數。');
    return json(context.response, HTTP.OK, await status());
  };
  return Object.freeze({ settings, status, requireFeature, route, restriction: async id => restrictionOf(await storage.raw('blocked:' + id)) });
}

module.exports = { createSitePolicy, validateSettings, restrictionOf };
