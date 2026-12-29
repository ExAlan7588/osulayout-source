'use strict';

const { HttpError, HTTP } = require('./errors');
const { cookie, setCookies, redirect, enforceLimit, TOKEN_PATTERN, SESSION_COOKIE, FLOW_COOKIE } = require('./http');
const AUTHORIZE_URL = 'https://osu.ppy.sh/oauth/authorize';
const { coverUrl } = require('../js/account-profile');

function profileCover(value) {
  try { return coverUrl(value.cover?.url); } catch (error) {
    throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳的個人封面資料無效：' + error.message, { code: 'invalid_profile_cover' });
  }
}

function validUser(value) {
  if (!Number.isSafeInteger(value?.id) || value.id <= 0 || typeof value.username !== 'string' || !value.username.trim()) {
    throw new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 沒有回傳有效的玩家身分。', { code: 'invalid_identity' });
  }
  return { id: value.id, username: value.username, coverUrl: profileCover(value) };
}

class OAuth {
  constructor({ config, store, upstream, sessions, random, digest }) {
    Object.assign(this, { config, store, upstream, sessions, random, digest });
  }

  async login(context) {
    await enforceLimit(this.store, 'login:' + context.source, this.config.loginLimit);
    const state = this.random();
    const binding = this.random();
    await this.store.writeJson('state:' + this.digest(state), { binding: this.digest(binding) }, this.config.stateSeconds);
    setCookies(context.response, [{ name: FLOW_COOKIE, value: binding, seconds: this.config.stateSeconds }]);
    const url = new URL(AUTHORIZE_URL);
    url.search = new URLSearchParams({
      client_id: String(this.config.clientId), redirect_uri: this.config.callback,
      response_type: 'code', scope: 'identify public', state,
    }).toString();
    redirect(context.response, url.href);
  }

  async consumeState(context) {
    setCookies(context.response, [{ name: FLOW_COOKIE, value: '', seconds: 0 }]);
    const binding = cookie(context.request, FLOW_COOKIE);
    const state = context.url.searchParams.get('state');
    if (!binding || !TOKEN_PATTERN.test(state ?? '') || context.url.searchParams.getAll('state').length !== 1) {
      throw new HttpError(HTTP.BAD_REQUEST, '登入驗證失敗，請重新登入。', { code: 'invalid_oauth_state' });
    }
    const flow = await this.store.takeState(this.digest(state), this.digest(binding));
    if (!flow) throw new HttpError(HTTP.BAD_REQUEST, '登入流程已過期或已使用。', { code: 'expired_oauth_state' });
    if (context.url.searchParams.has('error')) throw new HttpError(HTTP.BAD_REQUEST, 'osu! 授權未完成。', { code: 'oauth_denied' });
  }

  async callback(context) {
    await this.consumeState(context);
    const code = context.url.searchParams.get('code');
    if (!code || context.url.searchParams.getAll('code').length !== 1) {
      throw new HttpError(HTTP.BAD_REQUEST, '缺少 osu! 授權碼。', { code: 'missing_oauth_code' });
    }
    const grant = await this.upstream.token({ grant_type: 'authorization_code', code, redirect_uri: this.config.callback });
    const credentials = this.sessions.validateGrant(grant);
    const user = validUser(await this.upstream.api('/me', credentials.access));
    context.trace.record({ userId: user.id });
    if (await this.store.blocked(user.id)) throw new HttpError(HTTP.FORBIDDEN, '此帳號目前無法使用線上讀取功能。', { code: 'account_restricted' });
    const session = await this.sessions.create(grant, user);
    const previous = cookie(context.request, SESSION_COOKIE);
    if (previous) await this.store.remove('session:' + this.digest(previous));
    setCookies(context.response, [
      { name: FLOW_COOKIE, value: '', seconds: 0 },
      { name: SESSION_COOKIE, value: session, seconds: this.config.absoluteSeconds },
    ]);
    redirect(context.response, '/');
  }
}

module.exports = { OAuth };
