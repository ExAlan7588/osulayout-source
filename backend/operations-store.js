'use strict';

const { HttpError, HTTP } = require('./errors');
const SCAN_COUNT = 100;
const AUDIT_PAGE_SIZE = 250;
const REVISION_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local revision = 0
if current then revision = cjson.decode(current).revision end
if revision ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;
const BLOCK_SCRIPT = `
local current = redis.call('GET', KEYS[1])
if (current or '') ~= ARGV[1] then return 0 end
if ARGV[2] == '' then redis.call('DEL', KEYS[1])
else redis.call('SET', KEYS[1], ARGV[2]) end
return 1`;

function createOperationsStore({ client, config }) {
  const key = name => '{' + config.namespace + '}:' + name;
  const raw = name => client.get(key(name));
  const read = async name => { const value = await raw(name); return value === null ? null : JSON.parse(value); };
  const evaluate = (script, keys, args) => client.eval(script, { keys: keys.map(key), arguments: args.map(String) });
  const keys = async pattern => {
    const found = new Set();
    for await (const page of client.scanIterator({ MATCH: key(pattern), COUNT: SCAN_COUNT })) {
      for (const item of page) found.add(item.slice(key('').length));
    }
    return [...found].sort();
  };
  const auditPages = async function* (day) {
    const length = await client.lLen(key('audit:' + day));
    let offset = 0;
    while (offset < length) {
      const end = Math.min(length - 1, offset + AUDIT_PAGE_SIZE - 1);
      const page = await client.lRange(key('audit:' + day), offset, end);
      if (page.length !== end - offset + 1) throw new HttpError(HTTP.CONFLICT, '紀錄在讀取期間已到期，請重新計算。', { code: 'audit_expired' });
      yield page.map(value => JSON.parse(value));
      offset += page.length;
    }
  };
  return Object.freeze({
    raw, read, keys, auditPages,
    set: (name, value) => client.set(key(name), JSON.stringify(value)),
    save: ({ name, revision, value }) => evaluate(REVISION_SCRIPT, [name], [revision, JSON.stringify(value)]),
    block: ({ userId, previous, value }) => evaluate(BLOCK_SCRIPT, ['blocked:' + userId], [previous ?? '', value === null ? '' : JSON.stringify(value)]),
    auditLength: day => client.lLen(key('audit:' + day)),
    auditRange: async ({ day, start, end }) => (await client.lRange(key('audit:' + day), start, end)).map(value => JSON.parse(value)),
    clearCache: names => evaluate(`
      for i = 1, #KEYS / 2 do
        if redis.call('EXISTS', KEYS[i]) == 1 then return -1 end
      end
      local removed = 0
      for i = #KEYS / 2 + 1, #KEYS do removed = removed + redis.call('DEL', KEYS[i]) end
      return removed`, [...names.map(name => 'lock:' + name), ...names], []),
    cacheInfo: async name => ({ name, ttlSeconds: await client.ttl(key(name)) }),
  });
}

module.exports = { createOperationsStore };
