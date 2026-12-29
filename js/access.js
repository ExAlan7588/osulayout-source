(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const REQUEST_TIMEOUT_MS = 45000;
  const TOKEN = /^[A-Za-z0-9_-]{43}$/;
  const CHANNEL = 'osu-description-editor:session';
  const HTTP_UNAUTHORIZED = 401;

  class Access {
    constructor() {
      this.state = Object.freeze({ authenticated: false, checking: true });
      this.pending = new Set();
      this.epoch = 0;
      this.channel = new BroadcastChannel(CHANNEL);
      this.channel.onmessage = event => {
        if (event.data === 'session_changed') { this.invalidate(l10n.t("access.checking-login-status")); this.check(false); }
      };
    }

    available() { return this.state.authenticated; }
    version() { return this.epoch; }

    require() {
      if (!this.available()) throw l10n.error(() => (l10n.t("access.log-in-with-osu-before-reading")));
    }

    update(value) {
      this.state = Object.freeze(value);
      this.changed?.(this.state);
    }

    invalidate(message = '', broadcast = false) {
      this.epoch++;
      for (const controller of this.pending) controller.abort();
      this.pending.clear();
      this.update({ authenticated: false, checking: false, message });
      if (broadcast) this.channel.postMessage('session_changed');
    }

    async error(response, epoch = this.epoch) {
      const data = await response.json();
      if (epoch !== this.epoch) throw new DOMException(l10n.t("access.your-login-status-has-changed"), 'AbortError');
      const retry = response.headers.get('retry-after');
      const error = l10n.error(() => (data.error + (retry ? l10n.t("access.wait-value-seconds", [retry]) : '')));
      error.status = response.status;
      error.code = data.code;
      if (response.status === HTTP_UNAUTHORIZED || data.code === 'account_restricted') this.invalidate(error.message, this.available());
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

    acceptSession(value, announce) {
      if (typeof value.authenticated !== 'boolean') throw l10n.error(() => (l10n.t("access.invalid-login-status-data")));
      if (!value.authenticated) return this.invalidate();
      if (!Number.isSafeInteger(value.user?.id) || value.user.id <= 0 || typeof value.user.username !== 'string' || !TOKEN.test(value.csrfToken)) {
        throw l10n.error(() => (l10n.t("access.invalid-player-identity-data")));
      }
      const changed = value.csrfToken !== this.lastCsrf;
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
      window.addEventListener('focus', () => this.check());
      document.addEventListener('visibilitychange', () => { if (!document.hidden) this.check(); });
      return this.check();
    }

    login() { location.assign('/auth/osu/login'); }
  }

  global.OsuAccess = new Access();
})(window);
