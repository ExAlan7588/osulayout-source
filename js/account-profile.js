(function (global) {
  'use strict';

  const OSU_ORIGIN = 'https://osu.ppy.sh';

  function coverUrl(value) {
    if (value === null) return null;
    if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid osu! profile cover URL.');
    const url = new URL(value, OSU_ORIGIN);
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !(url.hostname === 'ppy.sh' || url.hostname.endsWith('.ppy.sh'))) {
      throw new Error('Profile cover must use an official osu! HTTPS image URL.');
    }
    return url.href;
  }

  const api = Object.freeze({ coverUrl });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuAccountProfile = api;
})(globalThis);
