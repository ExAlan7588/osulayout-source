(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const REQUEST_TIMEOUT_MS = 45000;
  const PROFILE_FRESH_MS = 60000;
  const TOKEN = /^[A-Za-z0-9_-]{43}$/;
  const CHANNEL = 'osu-description-editor:session';
  const HTTP_UNAUTHORIZED = 401;

  function validateUser(user, expectedId) {
    const profile = global.OsuAccountProfile;
    if (!profile.hasIdentity(user) || (expectedId !== undefined && user.id !== expectedId)) {
      throw l10n.error(() => l10n.t('access.invalid-player-identity-data'));
    }
    if (expectedId !== undefined || Object.hasOwn(user, 'coverUrl')) profile.coverUrl(user.coverUrl);
  }

  class Access {
    constructor() {
      this.state = Object.freeze({ authenticated: false, checking: true });
      this.pending = new Set();
      this.epoch = 0;
      this.profileFreshUntil = 0;
      this.channel = new BroadcastChannel(CHANNEL);
      this.channel.onmessage = event => {
        if (event.data === 'session_changed') { this.invalidate(l10n.t("access.checking-login-status")); this.check(false); }
      };
    }

    available() { return this.state.authenticated; }
    version() { return this.epoch; }

    require(feature = 'lookup') {
      if (!this.available()) throw l10n.error(() => (l10n.t("access.log-in-with-osu-before-reading")));
      const error = this.featureError(feature);
      if (error) { this.denied?.(error); throw error; }
    }

    featureError(feature) {
      if (this.state.restriction) {
        const error = l10n.error(() => l10n.t('access.blocked-reason', [this.state.restriction.reason]));
        error.code = 'account_restricted';
        return error;
      }
      if (this.sitePolicy?.maintenance[feature]) {
        const error = l10n.error(() => l10n.t('access.maintenance-reason', [this.sitePolicy.maintenance.reason]));
        error.code = 'feature_maintenance';
        return error;
      }
      return null;
    }

    restrict(restriction) {
      if (!restriction || typeof restriction.reason !== 'string' || !restriction.reason.trim()) throw new Error('Invalid account restriction response.');
      this.cancelRequests();
      this.update({ ...this.state, restriction });
    }

    cancelRequests() {
      this.epoch++;
      this.profileFreshUntil = 0;
      for (const controller of this.pending) controller.abort();
      this.pending.clear();
    }

    update(value) {
      this.state = Object.freeze(value);
      this.changed?.(this.state);
    }

    invalidate(message = '', broadcast = false) {
      this.cancelRequests();
      this.update({ authenticated: false, checking: false, message });
      if (broadcast) this.channel.postMessage('session_changed');
    }

    async error(response, epoch = this.epoch) {
      if (!response.headers.get('content-type')?.includes('application/json')) {
        const error = new Error('HTTP ' + response.status);
        error.status = response.status;
        throw error;
      }
      const data = await response.json();
      if (epoch !== this.epoch) throw new DOMException(l10n.t("access.your-login-status-has-changed"), 'AbortError');
      const retry = response.headers.get('retry-after');
      const error = l10n.error(() => (data.error + (retry ? l10n.t("access.wait-value-seconds", [retry]) : '')));
      error.status = response.status;
      error.code = data.code;
      if (response.status === HTTP_UNAUTHORIZED) this.invalidate(error.message, this.available());
      if (data.code === 'account_restricted') { this.restrict(data.restriction); this.denied?.(error); }
      if (data.code === 'feature_maintenance') this.denied?.(error);
      throw error;
    }

    async read(path, { signal, format = 'json' } = {}) {
      this.require();
      if (!/^\/api\/(beatmapsets|description|cover)\//.test(path)) throw l10n.error(() => (l10n.t("access.invalid-online-data-path")));
      const epoch = this.epoch;
      const controller = new AbortController();
      const signals = [controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(signal ? [signal] : [])];
      this.pending.add(controller);
      try {
        const response = await fetch(path, { credentials: 'same-origin', signal: AbortSignal.any(signals), headers: { Accept: format === 'blob' ? 'image/jpeg' : 'application/json' } });
        if (!response.ok) return await this.error(response, epoch);
        const value = await response[format]();
        if (epoch !== this.epoch) throw new DOMException(l10n.t("access.your-login-status-has-changed"), 'AbortError');
        return value;
      } finally { this.pending.delete(controller); }
    }

    async refresh(announce) {
      const epoch = this.epoch;
      try {
        const response = await fetch('/api/session', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) return await this.error(response, epoch);
        const value = await response.json();
        if (epoch !== this.epoch) return;
        this.acceptSession(value, announce);
      } catch (error) {
        if (epoch === this.epoch) this.invalidate(l10n.t("access.unable-to-check-login-status-you", [error.message]));
      }
    }

    async refreshProfile() {
      const epoch = this.epoch;
      if (this.pendingProfileEpoch === epoch || Date.now() < this.profileFreshUntil) return;
      this.pendingProfileEpoch = epoch;
      try {
        const user = await this.siteRequest({ path: '/api/profile' });
        // A session check started before this read can still contain the previous cover.
        if (this.refreshing) await this.refreshing.promise;
        if (epoch !== this.epoch) return;
        validateUser(user, this.state.user.id);
        this.profileFreshUntil = Date.now() + PROFILE_FRESH_MS;
        this.update({ ...this.state, user });
      } finally {
        if (this.pendingProfileEpoch === epoch) this.pendingProfileEpoch = null;
      }
    }

    async system(action, selection) {
      this.require('admin');
      if (!this.state.permissions?.systemSettings || !['status', 'check', 'review', 'install', 'rollback'].includes(action)) {
        throw l10n.error(() => l10n.t('system.not-authorized'));
      }
      return this.siteRequest({
        path: '/api/admin/updates' + (action === 'status' ? '' : '/' + action),
        method: action === 'status' ? 'GET' : 'POST',
        headers: { 'X-CSRF-Token': this.state.csrfToken, ...(selection ? { 'X-Update-Selection': selection } : {}) },
      });
    }

    mergeChangelog({ selection, revision, entries }) {
      this.require('admin');
      if (!this.state.permissions?.systemSettings) throw l10n.error(() => l10n.t('system.not-authorized'));
      return this.siteRequest({
        path: '/api/admin/updates/changelog', method: 'POST',
        headers: { 'X-CSRF-Token': this.state.csrfToken, 'X-Update-Selection': selection, 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision, entries }),
      });
    }

    changelog(options) {
      if (options === undefined) return this.readChangelog();
      this.require('admin');
      if (!this.state.permissions?.changelog) throw new Error('此帳號沒有更新紀錄管理權限。');
      return this.siteRequest({
        path: '/api/admin/changelog', method: 'POST',
        headers: { 'X-CSRF-Token': this.state.csrfToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      });
    }

    cloudSync({ method = 'GET', revision, snapshot } = {}) {
      this.require('sync');
      return this.siteRequest({
        path: '/api/cloud-sync', method,
        headers: { 'X-CSRF-Token': this.state.csrfToken, 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({ revision, snapshot }),
      });
    }

    async readChangelog() {
      const response = await fetch('/api/changelog', {
        credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      return value;
    }

    operations({ name, query = {}, value } = {}) {
      this.require('admin');
      if (!this.state.permissions?.operations) throw l10n.error(() => l10n.t('system.not-authorized'));
      if (!['overview', 'audit', 'usage', 'settings', 'templates', 'accounts', 'cloud', 'cache'].includes(name)) throw new Error('Invalid administration operation.');
      const params = new URLSearchParams(Object.entries(query).filter(([, item]) => item !== '' && item !== null && item !== undefined));
      return this.siteRequest({ path: '/api/admin/operations/' + name + (params.size ? '?' + params : ''),
        method: value === undefined ? 'GET' : 'POST',
        headers: { 'X-CSRF-Token': this.state.csrfToken, 'Content-Type': 'application/json' },
        body: value === undefined ? undefined : JSON.stringify(value) });
    }

    async publicContent(name) {
      if (!['site-status', 'official-templates'].includes(name)) throw new Error('Invalid public content path.');
      const response = await fetch('/api/' + name, { credentials: 'omit', cache: 'no-store',
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      const value = await response.json();
      if (!response.ok) throw new Error(value.error);
      return value;
    }

    async siteRequest({ path, method = 'GET', headers = {}, body }) {
      const epoch = this.epoch;
      const controller = new AbortController();
      this.pending.add(controller);
      try {
        const response = await fetch(path, {
          method, body, credentials: 'same-origin', cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
          headers: { Accept: 'application/json', ...headers },
        });
        if (!response.ok) return await this.error(response, epoch);
        const value = await response.json();
        if (epoch !== this.epoch) throw new DOMException(l10n.t('access.your-login-status-has-changed'), 'AbortError');
        return value;
      } finally { this.pending.delete(controller); }
    }

    acceptSession(value, announce) {
      if (typeof value.authenticated !== 'boolean') throw l10n.error(() => (l10n.t("access.invalid-login-status-data")));
      if (!value.authenticated) return this.invalidate();
      validateUser(value.user);
      if (!TOKEN.test(value.csrfToken)) throw l10n.error(() => l10n.t('access.invalid-player-identity-data'));
      if (value.restriction !== null && (!value.restriction || typeof value.restriction.reason !== 'string')) throw new Error('Invalid account restriction response.');
      const changed = value.csrfToken !== this.lastCsrf;
      if ((this.available() && changed) || JSON.stringify(value.restriction) !== JSON.stringify(this.state.restriction ?? null)) this.cancelRequests();
      this.lastCsrf = value.csrfToken;
      this.update({ ...value, checking: false });
      if (changed && announce) this.channel.postMessage('session_changed');
    }

    check(announce = true) {
      if (this.loggingOut) return Promise.resolve();
      if (this.refreshing?.epoch === this.epoch) return this.refreshing.promise;
      const promise = this.refresh(announce).finally(() => {
        if (this.refreshing?.promise === promise) this.refreshing = null;
      });
      this.refreshing = { epoch: this.epoch, promise };
      return promise;
    }

    async logout() {
      const csrfToken = this.state.csrfToken;
      this.loggingOut = true;
      this.invalidate(l10n.t("access.logging-out"));
      const epoch = this.epoch;
      try {
        const response = await fetch('/auth/logout', { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': csrfToken }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
        if (!response.ok) return await this.error(response, epoch);
        this.invalidate(l10n.t("access.logged-out-your-local-drafts-have"), true);
      } finally { this.loggingOut = false; }
    }

    start(changed) {
      this.changed = changed;
      changed(this.state);
      const resume = () => { this.profileFreshUntil = 0; this.check(); };
      window.addEventListener('focus', resume);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) resume(); });
      return this.check();
    }

    login() { location.assign('/auth/osu/login'); }
  }

  global.OsuAccess = new Access();
})(window);
