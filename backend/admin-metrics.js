'use strict';

const input = require('./admin-input');
const { HttpError, HTTP } = require('./errors');
const PAGE_SIZE = 50;
const READ_SIZE = 250;
const FAILED_STATUS = 400;
const LOOKUPS = Object.freeze(['beatmapsets', 'description', 'cover']);

function summarize(events) {
  const users = new Set();
  const counts = { requests: 0, errors: 0, lookups: 0, syncs: 0, syncErrors: 0, cacheHits: 0, cacheMisses: 0, coalesced: 0 };
  for (const event of events) {
    counts.requests++;
    if (Number.isSafeInteger(event.userId)) users.add(event.userId);
    if (event.status >= FAILED_STATUS) counts.errors++;
    if (LOOKUPS.includes(event.operation)) counts.lookups++;
    if (event.operation === 'cloud_sync') { counts.syncs++; if (event.status >= FAILED_STATUS) counts.syncErrors++; }
    if (event.cache === 'hit') counts.cacheHits++;
    if (event.cache === 'miss') counts.cacheMisses++;
    if (event.cache === 'coalesced') counts.coalesced++;
  }
  return { ...counts, activeAccounts: users.size };
}

function matches(event, filter) {
  return (!filter.userId || event.userId === filter.userId) &&
    (!filter.excludedUserId || event.userId !== filter.excludedUserId) &&
    (!filter.requestId || event.requestId === filter.requestId) &&
    (!filter.operation || event.operation === filter.operation) &&
    (!filter.errorsOnly || event.status >= FAILED_STATUS);
}

function filterFlag(value, label) {
  if (value !== null && !['true', 'false'].includes(value)) throw input.invalid(label + '篩選值無效。');
  return value === 'true';
}

function filterOf(params, adminUserId) {
  return {
    userId: params.has('userId') ? input.positive(params.get('userId')) : null,
    excludedUserId: filterFlag(params.get('excludeAdmin'), '管理員') ? adminUserId : null,
    requestId: params.get('requestId') ?? '',
    operation: params.get('operation') ?? '',
    errorsOnly: filterFlag(params.get('errorsOnly'), '錯誤'),
  };
}

function createMetrics({ storage, adminUserId }) {
  const days = () => storage.auditDays();
  const daily = async (day, filter = {}) => {
    let totals = null;
    const users = new Set();
    for (const page of storage.auditPages(day)) {
      const events = page.filter(event => matches(event, filter));
      for (const event of events) if (Number.isSafeInteger(event.userId)) users.add(event.userId);
      const counts = summarize(events);
      totals = totals === null ? counts : Object.fromEntries(Object.keys(counts).map(key => [key, totals[key] + counts[key]]));
    }
    return { day, ...(totals ?? summarize([])), activeAccounts: users.size };
  };
  const audit = async params => {
    const day = input.date(params.get('day'));
    const filter = filterOf(params, adminUserId);
    const length = storage.auditLength(day);
    let end = params.has('before') ? input.positive(params.get('before')) - 1 : length - 1;
    if (end >= length) throw input.invalid('操作紀錄分頁位置無效，請重新查詢。');
    const events = [];
    let next = null;
    while (end >= 0 && next === null) {
      const start = Math.max(0, end - READ_SIZE + 1);
      const page = storage.auditRange({ day, start, end });
      if (page.length !== end - start + 1) throw new HttpError(HTTP.CONFLICT, '紀錄在讀取期間已到期，請重新查詢。', { code: 'audit_expired' });
      for (let index = page.length - 1; index >= 0; index--) {
        if (!matches(page[index], filter)) continue;
        if (events.length === PAGE_SIZE) {
          // before 是原始紀錄中的位置，下一頁需包含這筆符合條件的紀錄。
          next = start + index + 1;
          break;
        }
        events.push(page[index]);
      }
      end = start - 1;
    }
    return { day, events, next, pageSize: PAGE_SIZE };
  };
  const usage = async () => {
    const result = [];
    for (const day of days()) result.push(await daily(day));
    return { days: result, timezone: 'UTC' };
  };
  return Object.freeze({ days, daily, audit, usage });
}

module.exports = { createMetrics };
