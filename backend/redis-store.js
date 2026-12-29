'use strict';

const SECOND_MS = 1000;
const DAY_SECONDS = 86400;
const WINDOW_SECONDS = 60;
const DATE_LENGTH = 10;
const RATE_SCRIPT = `
local now = redis.call('TIME')
local stamp = tonumber(now[1]) * 1000 + math.floor(tonumber(now[2]) / 1000)
local window = tonumber(ARGV[2]) * 1000
redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', stamp - window)
if redis.call('ZCARD', KEYS[1]) >= tonumber(ARGV[1]) then
  local first = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
  return math.max(1, math.ceil((tonumber(first[2]) + window - stamp) / 1000))
end
redis.call('ZADD', KEYS[1], stamp, ARGV[3])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 0`;
const TAKE_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value then return false end
if cjson.decode(value).binding ~= ARGV[1] then return false end
redis.call('DEL', KEYS[1])
return value`;
const SESSION_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value then return false end
local session = cjson.decode(value)
local now = tonumber(ARGV[1])
if session.absoluteAt <= now or session.idleAt <= now then
  redis.call('DEL', KEYS[1])
  return false
end
if ARGV[3] ~= '' and session.revision ~= ARGV[3] then return false end
if ARGV[5] ~= '' and redis.call('GET', KEYS[2]) ~= ARGV[5] then return false end
if ARGV[4] ~= '' then session = cjson.decode(ARGV[4]) end
session.idleAt = math.min(session.absoluteAt, now + tonumber(ARGV[2]))
local encoded = cjson.encode(session)
redis.call('SET', KEYS[1], encoded, 'PX', session.idleAt - now)
return encoded`;
const REVOKE_SCRIPT = `
local value = redis.call('GET', KEYS[1])
if not value or cjson.decode(value).revision ~= ARGV[1] then return 0 end
if ARGV[2] ~= '' and redis.call('GET', KEYS[2]) ~= ARGV[2] then return 0 end
return redis.call('DEL', KEYS[1])`;
const COMMIT_SCRIPT = `
if redis.call('GET', KEYS[1]) ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[2], ARGV[2], 'EX', ARGV[3])
redis.call('DEL', KEYS[1])
return 1`;
const UNLOCK_SCRIPT = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;
const COOLDOWN_SCRIPT = `
local ttl = redis.call('PTTL', KEYS[1])
if ttl < tonumber(ARGV[1]) then redis.call('SET', KEYS[1], '1', 'PX', ARGV[1]) end
return 1`;
const AUDIT_SCRIPT = `
redis.call('RPUSH', KEYS[1], ARGV[1])
redis.call('EXPIRE', KEYS[1], ARGV[2])
return 1`;
const CHANGELOG_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local revision = 0
if current then revision = cjson.decode(current).revision end
if revision ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;
const CLOUD_SYNC_SCRIPT = `
local current = redis.call('GET', KEYS[1])
local revision = ''
if current then revision = cjson.decode(current).revision end
if revision ~= ARGV[1] then return 0 end
redis.call('SET', KEYS[1], ARGV[2])
return 1`;

function createStore({ client, config, clock, random }) {
  const key = name => '{' + config.namespace + '}:' + name;
  const evaluate = (script, keys, args) => client.eval(script, { keys: keys.map(key), arguments: args.map(String) });
  const readJson = async name => {
    const value = await client.get(key(name));
    return value === null ? null : JSON.parse(value);
  };
  const writeJson = (name, value, seconds) => client.set(key(name), JSON.stringify(value), { EX: seconds });
  const session = async (id, options = {}) => {
    const result = await evaluate(SESSION_SCRIPT, ['session:' + id, 'lock:refresh:' + id], [
      clock(), config.idleSeconds * SECOND_MS, options.revision ?? '',
      options.value ? JSON.stringify(options.value) : '', options.owner ?? '',
    ]);
    return result ? JSON.parse(result) : null;
  };
  return Object.freeze({
    readJson, writeJson, session,
    saveCloudSync: ({ userId, revision, value }) => evaluate(CLOUD_SYNC_SCRIPT, ['cloud-sync:' + userId], [revision ?? '', JSON.stringify(value)]),
    publishChangelog: ({ revision, value }) => evaluate(CHANGELOG_SCRIPT, ['changelog'], [revision, JSON.stringify(value)]),
    remove: name => client.del(key(name)),
    locked: name => client.exists(key('lock:' + name)),
    ownsLock: async (name, owner) => await client.get(key('lock:' + name)) === owner,
    revoke: ({ id, revision, owner = '' }) => evaluate(REVOKE_SCRIPT, ['session:' + id, 'lock:refresh:' + id], [revision, owner]),
    limit: (name, limit) => evaluate(RATE_SCRIPT, ['rate:' + name], [limit, WINDOW_SECONDS, random()]),
    takeState: async (id, binding) => {
      const result = await evaluate(TAKE_SCRIPT, ['state:' + id], [binding]);
      return result ? JSON.parse(result) : null;
    },
    lock: (name, token, ms) => client.set(key('lock:' + name), token, { NX: true, PX: ms }),
    unlock: (name, token) => evaluate(UNLOCK_SCRIPT, ['lock:' + name], [token]),
    commit: ({ name, token, value, seconds }) => evaluate(COMMIT_SCRIPT, ['lock:' + name, name], [token, JSON.stringify(value), seconds]),
    cooldown: async name => Math.max(0, Math.ceil(await client.pTTL(key('cooldown:' + name)) / SECOND_MS)),
    setCooldown: (name, seconds) => evaluate(COOLDOWN_SCRIPT, ['cooldown:' + name], [seconds * SECOND_MS]),
    audit: event => evaluate(AUDIT_SCRIPT, ['audit:' + new Date(clock()).toISOString().slice(0, DATE_LENGTH)], [
      JSON.stringify(event), config.auditDays * DAY_SECONDS,
    ]),
  });
}

module.exports = { createStore };
