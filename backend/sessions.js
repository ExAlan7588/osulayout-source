'use strict';

const { HttpError, HTTP } = require('./errors');
const { cookie, SESSION_COOKIE, TOKEN_PATTERN } = require('./http');
const SECOND_MS = 1000;
const REFRESH_MARGIN_MS = 30000;
const LOCK_POLL_MS = 100;
const LOCK_TIMEOUT_MULTIPLIER = 4;
const expired = () => new HttpError(HTTP.UNAUTHORIZED, '登入已失效，請重新使用 osu! 登入。', { code: 'session_expired' });

function validToken(value) {
  return typeof value === 'string' && value.length > 0;
}

function bearer(value) {
  return typeof value === 'string' && value.toLowerCase() === 'bearer';
}

function validateGrant(grant, clock) {
  const validTokens = [grant?.access_token, grant?.refresh_token].every(validToken);
  const validExpiry = Number.isSafeInteger(grant?.expires_in) && grant.expires_in > 0;
  if (!validTokens || !validExpiry || !bearer(grant?.token_type)) {
    throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 沒有回傳完整的授權資料。', { code: 'invalid_grant_response' });
  }
  return { access: grant.access_token, refresh: grant.refresh_token, expiresAt: clock() + grant.expires_in * SECOND_MS };
}

class Sessions {
  constructor({ config, store, upstream, clock, random, digest, wait, policy, storage }) {
    Object.assign(this, { config, store, upstream, clock, random, digest, wait, policy, storage });
  }

  validateGrant(grant) { return validateGrant(grant, this.clock); }

  async requireSession(request, options) {
    const raw = cookie(request, SESSION_COOKIE);
    if (!raw) throw expired();
    return this.recheck({ id: this.digest(raw) }, options);
  }

  async recheck(session, { identityOnly = false } = {}) {
    const value = await this.store.session(session.id);
    if (!value) throw expired();
    const generation = await this.storage.read('account-generation:' + value.user.id);
    if ((value.generation ?? null) !== generation) throw expired();
    const restriction = await this.policy.restriction(value.user.id);
    if (restriction && !identityOnly) throw new HttpError(HTTP.FORBIDDEN, '此帳號已被封鎖：' + restriction.reason,
      { code: 'account_restricted', userId: value.user.id, restriction });
    return { id: session.id, value, restriction };
  }

  async create(grant, user) {
    const raw = this.random();
    const id = this.digest(raw);
    const now = this.clock();
    const value = {
      ...this.validateGrant(grant), user, csrf: this.random(), revision: this.random(),
      generation: await this.storage.read('account-generation:' + user.id),
      absoluteAt: now + this.config.absoluteSeconds * SECOND_MS, idleAt: now + this.config.idleSeconds * SECOND_MS,
    };
    await this.store.writeJson('session:' + id, value, this.config.idleSeconds);
    return raw;
  }

  async refreshOwned(session, owner) {
    const current = await this.recheck(session);
    if (current.value.expiresAt > this.clock() + REFRESH_MARGIN_MS) return current.value;
    if (!await this.store.ownsLock('refresh:' + session.id, owner)) throw this.busy();
    try {
      const grant = await this.upstream.token({ grant_type: 'refresh_token', refresh_token: current.value.refresh });
      const value = { ...current.value, ...this.validateGrant(grant), revision: this.random() };
      const saved = await this.store.session(session.id, { revision: current.value.revision, value, owner });
      if (!saved) throw expired();
      return saved;
    } catch (error) {
      if (error.status !== HTTP.TOO_MANY_REQUESTS) await this.store.revoke({ id: session.id, revision: current.value.revision, owner });
      throw error;
    }
  }

  busy() { return new HttpError(HTTP.UNAVAILABLE, '授權更新仍在處理中，請稍後重試。', { code: 'refresh_busy' }); }

  async access(session) {
    const current = await this.recheck(session);
    if (current.value.expiresAt > this.clock() + REFRESH_MARGIN_MS) return current.value;
    const name = 'refresh:' + session.id;
    const owner = this.random();
    const lease = this.config.timeoutMs * LOCK_TIMEOUT_MULTIPLIER;
    const deadline = this.clock() + lease;
    while (this.clock() < deadline) {
      if (await this.store.lock(name, owner, lease)) {
        try { return await this.refreshOwned(session, owner); } finally { await this.store.unlock(name, owner); }
      }
      await this.wait(LOCK_POLL_MS);
      const next = await this.recheck(session);
      if (next.value.revision !== current.value.revision) return next.value;
    }
    throw this.busy();
  }

  async logout(request) {
    const session = await this.requireSession(request, { identityOnly: true });
    const supplied = request.headers['x-csrf-token'];
    if (!TOKEN_PATTERN.test(supplied ?? '') || this.digest(supplied) !== this.digest(session.value.csrf)) {
      throw new HttpError(HTTP.FORBIDDEN, '登出驗證失敗，請重新整理後再試。', { code: 'csrf_failed', userId: session.value.user.id });
    }
    await this.store.remove('session:' + session.id);
    return session.value.user.id;
  }
}

module.exports = { Sessions };
