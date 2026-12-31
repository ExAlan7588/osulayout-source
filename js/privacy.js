(function (global) {
  'use strict';

  const localization = global.OsuLocalization;
  document.title = localization.t('interface.privacy-and-usage-limits') + ' · osu! Layout';
  const preferences = new global.OsuPreferences.Preferences({ storage: localStorage, localization });
  preferences.bindAppearance(document.documentElement, global);
  global.addEventListener('storage', event => preferences.changed(event));
  new global.OsuMastheadMotion({ document, environment: global, random: Math.random, preferences });
})(window);
