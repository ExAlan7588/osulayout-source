'use strict';

const { HttpError, HTTP } = require('./errors');
const { enforceLimit, readBody, retrySeconds } = require('./http');
const { hasIdentity, coverUrl } = require('../js/account-profile');
const OSU_ORIGIN = 'https://osu.ppy.sh';
const MINUTE_SECONDS = 60;

class Upstream {
  constructor({ config, store, fetchPage, clock }) {
    Object.assign(this, { config, store, fetchPage, clock });
  }

  async reserve(kind) {
    const retryAfter = this.store.cooldown(kind);
    if (retryAfter) throw new HttpError(HTTP.TOO_MANY_REQUESTS, 'osu! 要求暫停查詢，請稍後重試。', { code: 'upstream_cooldown', retryAfter });
    if (kind === 'api') return enforceLimit(this.store, 'global-api', this.config.apiLimit);
    if (kind === 'token') return enforceLimit(this.store, 'global-token', this.config.tokenLimit);
  }

  async check(response, kind) {
    if (response.ok) return;
    if (kind === 'token' && [HTTP.BAD_REQUEST, HTTP.UNAUTHORIZED, HTTP.FORBIDDEN].includes(response.status)) {
      throw new HttpError(HTTP.UNAUTHORIZED, 'osu! 授權已失效，請重新登入。', { code: 'upstream_unauthorized' });
    }
    if (response.status === HTTP.TOO_MANY_REQUESTS) {
      const retryAfter = retrySeconds(response.headers.get('retry-after'), this.clock) ?? MINUTE_SECONDS;
      this.store.setCooldown(kind, retryAfter);
      throw new HttpError(HTTP.TOO_MANY_REQUESTS, 'osu! 暫時限制查詢，請稍後重試。', { code: 'upstream_rate_limited', retryAfter });
    }
    if (response.status === HTTP.UNAUTHORIZED) throw new HttpError(HTTP.UNAUTHORIZED, 'osu! 授權已失效，請重新登入。', { code: 'upstream_unauthorized' });
    if (response.status === HTTP.FORBIDDEN) throw new HttpError(HTTP.FORBIDDEN, 'osu! 不允許讀取這份資料。', { code: 'upstream_forbidden' });
    if (response.status === HTTP.NOT_FOUND) {
      const message = response.url === OSU_ORIGIN + '/api/v2/me' ? '找不到你的 osu! 個人檔案。' : '找不到這張公開譜面。';
      throw new HttpError(HTTP.NOT_FOUND, message, { code: 'upstream_not_found' });
    }
    throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回應 HTTP ' + response.status + '，請稍後重試。', { code: 'upstream_http_' + response.status });
  }

  async request({ url, options, kind, maxBytes, contentType }) {
    await this.reserve(kind);
    const response = await this.fetchPage(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(this.config.timeoutMs) });
    try {
      await this.check(response, kind);
      if (response.headers.get('content-type')?.split(';')[0].trim() !== contentType) {
        throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳了非預期的資料格式。', { code: 'upstream_content_type' });
      }
      return await readBody(response, maxBytes);
    } finally {
      if (!response.bodyUsed) await response.body?.cancel();
    }
  }

  async json({ path, options, kind }) {
    const body = await this.request({ url: OSU_ORIGIN + path, options, kind, maxBytes: this.config.jsonBytes, contentType: 'application/json' });
    try { return JSON.parse(body.toString('utf8')); } catch {
      throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳了無效的 JSON。', { code: 'upstream_json' });
    }
  }

  token(fields) {
    return this.json({ path: '/oauth/token', kind: 'token', options: {
      method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...fields, client_id: String(this.config.clientId), client_secret: this.config.clientSecret }),
    } });
  }

  api(path, accessToken) {
    return this.json({ path: '/api/v2' + path, kind: 'api', options: {
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + accessToken },
    } });
  }

  async profile(accessToken) {
    const value = await this.api('/me', accessToken);
    if (!hasIdentity(value)) {
      throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 沒有回傳有效的玩家身分。', { code: 'invalid_identity' });
    }
    try {
      return { id: value.id, username: value.username, coverUrl: coverUrl(value.cover?.url) };
    } catch (cause) {
      if (!(cause instanceof TypeError)) throw cause;
      throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳的個人封面網址無效。', { code: 'invalid_profile_cover', cause });
    }
  }

  cover(id, file) {
    return this.request({
      url: 'https://assets.ppy.sh/beatmaps/' + id + '/covers/' + file, kind: 'cover',
      options: { headers: { Accept: 'image/jpeg' } }, maxBytes: this.config.coverBytes, contentType: 'image/jpeg',
    });
  }
}

module.exports = { Upstream };
