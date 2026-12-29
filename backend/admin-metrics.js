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
  return (!filter.userId || event.userId === filter.userId) && (!filter.requestId || event.requestId === filter.requestId) &&
    (!filter.operation || event.operation === filter.operation) && (!filter.errorsOnly || event.status >= FAILED_STATUS);
}

function filterOf(params) {
  const errors = params.get('errorsOnly');
  if (errors !== null && !['true', 'false'].includes(errors)) throw input.invalid('錯誤篩選值無效。');
  return { userId: params.has('userId') ? input.positive(params.get('userId')) : null,
    requestId: params.get('requestId') ?? '', operation: params.get('operation') ?? '', errorsOnly: errors === 'true' };
}

function createMetrics({ storage }) {
  const days = async () => (await storage.keys('audit:*')).map(name => input.date(name.slice('audit:'.length))).reverse();
  const daily = async (day, filter = {}) => {
    let totals = null;
    const users = new Set();
    for await (const page of storage.auditPages(day)) {
      const events = page.filter(event => matches(event, filter));
      for (const event of events) if (Number.isSafeInteger(event.userId)) users.add(event.userId);
      const counts = summarize(events);
      totals = totals === null ? counts : Object.fromEntries(Object.keys(counts).map(key => [key, totals[key] + counts[key]]));
    }
    return { day, ...(totals ?? summarize([])), activeAccounts: users.size };
  };
  const audit = async params => {
    const day = input.date(params.get('day'));
    const filter = filterOf(params);
    const length = await storage.auditLength(day);
    let end = params.has('before') ? input.positive(params.get('before')) - 1 : length - 1;
    if (end >= length) throw input.invalid('操作紀錄分頁位置無效，請重新查詢。');
    const events = [];
    while (end >= 0 && events.length < PAGE_SIZE) {
      const start = Math.max(0, end - READ_SIZE + 1);
      const page = await storage.auditRange({ day, start, end });
      if (page.length !== end - start + 1) throw new HttpError(HTTP.CONFLICT, '紀錄在讀取期間已到期，請重新查詢。', { code: 'audit_expired' });
      for (let index = page.length - 1; index >= 0; index--) {
        end = start + index - 1;
        if (matches(page[index], filter)) events.push(page[index]);
        if (events.length === PAGE_SIZE) break;
      }
    }
    return { day, events, next: end >= 0 ? end + 1 : null, pageSize: PAGE_SIZE };
  };
  const usage = async () => {
    const result = [];
    for (const day of await days()) result.push(await daily(day));
    return { days: result, timezone: 'UTC' };
  };
  return Object.freeze({ days, daily, audit, usage });
}

module.exports = { createMetrics };
