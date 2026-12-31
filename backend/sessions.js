'use strict';

const { HttpError, HTTP } = require('./errors');
const { cookie, SESSION_COOKIE, TOKEN_PATTERN } = require('./http');
const SECOND_MS = 1000;
const REFRESH_MARGIN_MS = 30000;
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

async function oncePerSession(requests, id, load) {
  const pending = requests.get(id);
  if (pending) return pending;
  const request = load();
  requests.set(id, request);
  try { return await request; } finally { requests.delete(id); }
}

class Sessions {
  constructor({ config, store, upstream, clock, random, digest, policy }) {
    Object.assign(this, { config, store, upstream, clock, random, digest, policy });
  }

  tokenRequests = new Map();
  profileRequests = new Map();

  validateGrant(grant) { return validateGrant(grant, this.clock); }

  async requireSession(request, options) {
    const raw = cookie(request, SESSION_COOKIE);
    if (!raw) throw expired();
    return this.recheck({ id: this.digest(raw) }, options);
  }

  async recheck(session, { identityOnly = false } = {}) {
    const value = this.store.session(session.id);
    if (!value) throw expired();
    const generation = this.store.read('account-generation:' + value.user.id);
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
      generation: this.store.read('account-generation:' + user.id),
      absoluteAt: now + this.config.absoluteSeconds * SECOND_MS, idleAt: now + this.config.idleSeconds * SECOND_MS,
    };
    this.store.set('session:' + id, value, this.config.idleSeconds);
    return raw;
  }

  async refresh(session) {
    const current = await this.recheck(session);
    if (current.value.expiresAt > this.clock() + REFRESH_MARGIN_MS) return current.value;
    const { revision } = current.value;
    try {
      const grant = await this.upstream.token({ grant_type: 'refresh_token', refresh_token: current.value.refresh });
      const patch = { ...this.validateGrant(grant), revision: this.random() };
      const saved = this.store.session(session.id, { revision, patch });
      if (!saved) throw expired();
      return saved;
    } catch (error) {
      if (error.status !== HTTP.TOO_MANY_REQUESTS) this.store.revoke({ id: session.id, revision });
      throw error;
    }
  }

  async access(session) {
    const current = await this.recheck(session);
    if (current.value.expiresAt > this.clock() + REFRESH_MARGIN_MS) return current.value;
    return oncePerSession(this.tokenRequests, session.id, () => this.refresh(session));
  }

  async withAccess(session, read) {
    const { access, revision } = await this.access(session);
    try {
      const data = await read(access);
      const current = await this.recheck(session);
      return { data, current };
    } catch (error) {
      if (error.code === 'upstream_unauthorized') this.store.revoke({ id: session.id, revision });
      throw error;
    }
  }

  refreshProfile(session) {
    return oncePerSession(this.profileRequests, session.id, async () => {
      const { data: user, current } = await this.withAccess(session, token => this.upstream.profile(token));
      if (user.id !== current.value.user.id) {
        throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳的玩家與登入帳號不符。', { code: 'identity_mismatch' });
      }
      const saved = this.store.session(session.id, { revision: current.value.revision, patch: { user } });
      if (!saved) throw expired();
      return saved.user;
    });
  }

  async logout(request) {
    const session = await this.requireSession(request, { identityOnly: true });
    const supplied = request.headers['x-csrf-token'];
    if (!TOKEN_PATTERN.test(supplied ?? '') || this.digest(supplied) !== this.digest(session.value.csrf)) {
      throw new HttpError(HTTP.FORBIDDEN, '登出驗證失敗，請重新整理後再試。', { code: 'csrf_failed', userId: session.value.user.id });
    }
    this.store.remove('session:' + session.id);
    return session.value.user.id;
  }
}

module.exports = { Sessions };
