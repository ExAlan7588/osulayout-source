'use strict';

const { isIP } = require('node:net');
const { isAbsolute } = require('node:path');
const MINUTE_SECONDS = 60;
const MAX_PORT = 65535;

function required(env, key) {
  const value = env[key]?.trim();
  if (!value) throw new Error('缺少必要環境變數：' + key);
  return value;
}

function positive(env, key) {
  const value = Number(required(env, key));
  if (!Number.isSafeInteger(value) || value <= 0) throw new Error(key + ' 必須是正整數。');
  return value;
}

function originOf(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.href !== url.origin + '/') {
    throw new Error('PUBLIC_ORIGIN 必須是純 HTTPS 來源，不可含路徑、帳密、查詢或片段。');
  }
  return url.origin;
}

function proxyAddresses(value = '') {
  const addresses = value.split(',').map(item => item.trim()).filter(Boolean);
  if (addresses.some(address => !isIP(address))) throw new Error('TRUSTED_PROXY_IPS 只接受明確的 IP 位址。');
  return Object.freeze(addresses);
}

function loadConfig(env) {
  const origin = originOf(required(env, 'PUBLIC_ORIGIN'));
  const apiLimit = positive(env, 'GLOBAL_API_REQUESTS_PER_MINUTE');
  const port = positive(env, 'PORT');
  const namespace = required(env, 'REDIS_NAMESPACE');
  if (apiLimit > MINUTE_SECONDS) throw new Error('全站官方 API 額度不可超過每 60 秒 60 次。');
  if (port > MAX_PORT) throw new Error('PORT 超出有效範圍。');
  if (!/^[a-zA-Z0-9_-]+$/.test(namespace)) throw new Error('REDIS_NAMESPACE 只接受英數字、底線及連字號。');
  const config = {
    origin, callback: origin + '/auth/osu/callback', host: required(env, 'HOST'), port, namespace,
    redisUrl: required(env, 'REDIS_URL'), clientId: positive(env, 'OSU_CLIENT_ID'),
    clientSecret: required(env, 'OSU_CLIENT_SECRET'), trustedProxies: proxyAddresses(env.TRUSTED_PROXY_IPS),
    apiLimit, userLimit: positive(env, 'USER_REQUESTS_PER_MINUTE'),
    sourceLimit: positive(env, 'SOURCE_REQUESTS_PER_MINUTE'), loginLimit: positive(env, 'LOGIN_REQUESTS_PER_MINUTE'),
    tokenLimit: positive(env, 'TOKEN_REQUESTS_PER_MINUTE'),
    idleSeconds: positive(env, 'SESSION_IDLE_SECONDS'), absoluteSeconds: positive(env, 'SESSION_ABSOLUTE_SECONDS'),
    stateSeconds: positive(env, 'OAUTH_STATE_TTL_SECONDS'), cacheSeconds: positive(env, 'CACHE_TTL_SECONDS'),
    coverSeconds: positive(env, 'COVER_CACHE_TTL_SECONDS'), timeoutMs: positive(env, 'UPSTREAM_TIMEOUT_MS'),
    jsonBytes: positive(env, 'MAX_UPSTREAM_JSON_BYTES'), coverBytes: positive(env, 'MAX_COVER_BYTES'),
    auditDays: positive(env, 'AUDIT_RETENTION_DAYS'), sourceUrl: required(env, 'SOURCE_URL'),
    contact: required(env, 'PRIVACY_CONTACT'),
    adminUserId: positive(env, 'ADMIN_OSU_USER_ID'), updateSocket: required(env, 'UPDATE_SOCKET_PATH'),
    workerEventsDirectory: required(env, 'WORKER_EVENTS_DIR'),
  };
  if (config.idleSeconds > config.absoluteSeconds) throw new Error('閒置期限不可超過工作階段絕對期限。');
  if (!isAbsolute(config.updateSocket)) throw new Error('UPDATE_SOCKET_PATH 必須是絕對路徑。');
  if (!isAbsolute(config.workerEventsDirectory)) throw new Error('WORKER_EVENTS_DIR 必須是絕對路徑。');
  if (!/^rediss?:$/.test(new URL(config.redisUrl).protocol)) throw new Error('REDIS_URL 必須使用 redis: 或 rediss:。');
  if (new URL(config.sourceUrl).protocol !== 'https:') throw new Error('SOURCE_URL 必須是 HTTPS 原始碼下載網址。');
  return Object.freeze(config);
}

module.exports = { loadConfig };
