(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  function panelRequest({ value, fromTemplate }, parse) {
    const input = value.trim();
    if (!input && !fromTemplate) {
      throw l10n.error(() => (l10n.t("start.paste-a-beatmap-url-or-enter")));
    }
    return { id: input ? parse(input) : '', page: fromTemplate ? 'layoutFields' : 'mapFields' };
  }

  function bind({ root, parse, read, create, available }) {
    const input = root.querySelector('#startUrl');
    const error = root.querySelector('#startError');
    function clearError() {
      error.hidden = true;
      input.removeAttribute('aria-invalid');
    }
    function start(fromTemplate) {
      let request;
      try {
        const allowed = available();
        if (!fromTemplate && !allowed) throw l10n.error(() => (l10n.t("start.log-in-with-osu-before-reading")));
        request = panelRequest({ value: allowed ? input.value : '', fromTemplate }, parse);
      } catch (invalid) {
        l10n.text(error, () => (invalid.message));
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      clearError();
      create(request);
    }
    input.oninput = clearError;
    root.querySelector('form').onsubmit = event => {
      event.preventDefault();
      start(false);
    };
    root.querySelector('#startTemplate').onclick = () => start(true);
    root.querySelector('#readOriginal').onclick = () => read(input.value);
    return () => {
      input.value = '';
      clearError();
    };
  }

  if (typeof module !== 'undefined') module.exports = { panelRequest };
  else global.OsuStart = { bind };
})(globalThis);
