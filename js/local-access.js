(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const ORIGIN = 'http://127.0.0.1:18764';
  const REQUEST_TIMEOUT_MS = 15000;

  async function read(path, { signal, format = 'json' } = {}) {
    if (!/^\/api\/(beatmapsets|description|cover)\//.test(path)) throw l10n.error(() => (l10n.t("local-access.invalid-local-data-path")));
    const signals = [AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(signal ? [signal] : [])];
    const response = await fetch(ORIGIN + path, { credentials: 'omit', signal: AbortSignal.any(signals) });
    if (!response.ok) throw new Error((await response.json()).error);
    return response[format]();
  }

  global.OsuAccess = Object.freeze({
    available: () => true,
    version: () => 0,
    require() {},
    read,
    start: changed => { changed({ authenticated: true, checking: false, local: true }); return Promise.resolve(); },
  });
})(window);
