'use strict';

const { isIP } = require('node:net');
const { HttpError, HTTP } = require('./errors');
const { json, redirect, setCookies, requireMethod, enforceLimit, SESSION_COOKIE } = require('./http');
const DATA_PATH = /^\/api\/(beatmapsets|description|cover)\/([1-9]\d*)(?:\/(card|fullsize))?$/;

class Application {
  constructor({ config, store, sessions, oauth, data, assets, digest, health, admin, changelog, cloudSync, policy, officialTemplates }) {
    Object.assign(this, { config, store, sessions, oauth, data, assets, digest, health, admin, changelog, cloudSync, policy, officialTemplates });
  }

  context(request, response, { requestId, trace }) {
    const url = new URL(request.url, this.config.origin);
    if (!request.url.startsWith('/') || url.origin !== this.config.origin || request.headers.host !== url.host) {
      throw new HttpError(HTTP.FORBIDDEN, '請使用本站正式網址。', { code: 'invalid_host' });
    }
    if (request.headers.origin && request.headers.origin !== this.config.origin) {
      throw new HttpError(HTTP.FORBIDDEN, '不接受跨站請求。', { code: 'invalid_origin' });
    }
    const peer = request.socket.remoteAddress;
    const address = this.config.trustedProxies.includes(peer) ? request.headers['x-real-ip'] : peer;
    if (!isIP(address ?? '')) throw new HttpError(HTTP.BAD_REQUEST, '來源位址無效，請檢查反向代理設定。', { code: 'invalid_source' });
    return Object.freeze({ request, response, requestId, url, source: this.digest(address), trace });
  }

  validateSite(context) {
    if (context.url.pathname === '/auth/osu/callback') return;
    if (['cross-site', 'same-site'].includes(context.request.headers['sec-fetch-site'])) {
      throw new HttpError(HTTP.FORBIDDEN, '不接受跨站請求。', { code: 'cross_site_request' });
    }
  }

  async session(context) {
    requireMethod(context.request, 'GET');
    try {
      const session = await this.sessions.requireSession(context.request, { identityOnly: true });
      context.trace.record({ userId: session.value.user.id });
      return json(context.response, HTTP.OK, {
        authenticated: true, user: session.value.user, csrfToken: session.value.csrf,
        restriction: session.restriction === null ? null : { reason: session.restriction.reason },
        permissions: { systemSettings: this.admin.allowed(session.value.user), changelog: this.admin.allowed(session.value.user),
          operations: this.admin.allowed(session.value.user) },
      });
    } catch (error) {
      if (error.status !== HTTP.UNAUTHORIZED) throw error;
      setCookies(context.response, [{ name: SESSION_COOKIE, value: '', seconds: 0 }]);
      return json(context.response, HTTP.OK, { authenticated: false });
    }
  }

  async profile(context) {
    requireMethod(context.request, 'GET');
    const session = await this.sessions.requireSession(context.request);
    context.trace.record({ operation: 'profile', userId: session.value.user.id });
    if (context.url.search) throw new HttpError(HTTP.BAD_REQUEST, '個人資料不接受查詢參數。', { code: 'invalid_profile_path' });
    await enforceLimit(this.store, 'user:' + session.value.user.id, this.config.userLimit);
    const user = await this.sessions.refreshProfile(session);
    return json(context.response, HTTP.OK, user);
  }

  async logout(context) {
    requireMethod(context.request, 'POST');
    if (context.request.headers.origin !== this.config.origin) {
      throw new HttpError(HTTP.FORBIDDEN, '登出需要有效的同源驗證。', { code: 'logout_origin' });
    }
    const userId = await this.sessions.logout(context.request);
    context.trace.record({ userId });
    setCookies(context.response, [{ name: SESSION_COOKIE, value: '', seconds: 0 }]);
    json(context.response, HTTP.OK, { authenticated: false });
  }

  async protectedData(context) {
    const session = await this.sessions.requireSession(context.request);
    context.trace.record({ userId: session.value.user.id });
    await this.policy.requireFeature('lookup');
    requireMethod(context.request, 'GET');
    const match = DATA_PATH.exec(context.url.pathname);
    if (!match || !Number.isSafeInteger(Number(match[2])) || context.url.search || (match[1] === 'cover') !== Boolean(match[3])) {
      throw new HttpError(HTTP.BAD_REQUEST, '請提供有效的譜面組 ID 及圖片規格。', { code: 'invalid_resource' });
    }
    const [, kind, id, variant] = match;
    context.trace.record({ operation: kind });
    await enforceLimit(this.store, 'user:' + session.value.user.id, this.config.userLimit);
    const result = await this.data.load({ kind, id, variant, context: { ...context, session } });
    await this.sessions.recheck(session);
    await this.policy.requireFeature('lookup');
    if (kind !== 'cover') return json(context.response, HTTP.OK, result);
    context.response.writeHead(HTTP.OK, { 'Content-Type': result.type });
    context.response.end(Buffer.from(result.image, 'base64'));
  }

  async route(context) {
    const path = context.url.pathname;
    if (path === '/healthz') {
      requireMethod(context.request, 'GET');
      context.trace.record({ operation: 'static' });
      return json(context.response, HTTP.OK, await this.health());
    }
    const dynamic = path.startsWith('/api/') || path.startsWith('/auth/');
    if (dynamic) {
      this.validateSite(context);
      context.trace.record({ operation: path.startsWith('/auth/') ? 'auth' : 'api' });
      await enforceLimit(this.store, 'source:' + context.source, this.config.sourceLimit);
      return this.dynamicRoute(context);
    }
    return this.staticRoute(context);
  }

  dynamicRoute(context) {
    const path = context.url.pathname;
    if (path === '/api/session') return this.session(context);
    if (path === '/api/profile') return this.profile(context);
    if (path === '/api/site-status') return this.policy.route(context);
    if (path === '/api/official-templates') return this.officialTemplates.route(context);
    if (path === '/api/cloud-sync') return this.cloudSync.route(context);
    if (path === '/api/changelog') return this.changelog.route(context);
    if (path.startsWith('/api/admin/')) return this.admin.route(context);
    if (path === '/auth/logout') return this.logout(context);
    if (path === '/auth/osu/login' || path === '/auth/osu/callback') {
      return this.auth(context);
    }
    if (/^\/api\/(beatmapsets|description|cover)(?:\/|$)/.test(path)) return this.protectedData(context);
    return this.staticRoute(context);
  }

  async staticRoute(context) {
    const path = context.url.pathname;
    requireMethod(context.request, 'GET');
    if (path === '/source') return redirect(context.response, this.config.sourceUrl);
    const asset = await this.assets(path);
    context.response.writeHead(HTTP.OK, { 'Content-Type': asset.type + '; charset=utf-8' });
    context.response.end(asset.body);
  }

  auth(context) {
    requireMethod(context.request, 'GET');
    const login = context.url.pathname.endsWith('/login');
    context.trace.record({ operation: login ? 'oauth_login' : 'oauth_callback' });
    return login ? this.oauth.login(context) : this.oauth.callback(context);
  }
}

module.exports = { Application };
