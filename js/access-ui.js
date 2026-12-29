(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const get = id => document.getElementById(id);

  function renderStart(state) {
    const allowed = state.authenticated;
    get('startForm').hidden = !allowed;
    get('emptyState').setAttribute('aria-labelledby', allowed ? 'startTitle' : 'optionsTitle');
    l10n.text(get('optionsTitle'), () => (allowed ? l10n.t("access-ui.other-ways-to-start") : l10n.t("access-ui.start-editing")));
    get('optionsTitle').setAttribute('aria-level', allowed ? '2' : '1');
    for (const id of ['readOriginal', 'importBtn', 'genDescription', 'genAutoBtn', 'genBeatmapId', 'startLookup']) {
      get(id).disabled = !allowed || get(id).dataset.loading === 'true';
      l10n.attr(get(id), "title", () => (allowed ? '' : l10n.t("access-ui.log-in-with-osu-to-use")));
    }
    l10n.text(get('readOriginalHint'), () => (allowed ? l10n.t("access-ui.continue-from-a-public-beatmap-or") : l10n.t("access-ui.log-in-with-osu-to-import")));
  }

  function render(state) {
    renderStart(state);
    const allowed = state.authenticated;
    get('authControls').hidden = Boolean(state.local);
    get('privacyLink').hidden = Boolean(state.local);
    get('loginBtn').hidden = allowed;
    get('loginBtn').disabled = state.checking;
    const loginLabel = () => l10n.t(state.checking ? 'access-ui.checking-login' : 'access-ui.log-in-with-osu');
    l10n.text(get('loginLabel'), loginLabel);
    l10n.attr(get('loginBtn'), 'aria-label', loginLabel);
    l10n.attr(get('loginBtn'), 'title', loginLabel);
    get('logoutBtn').hidden = !allowed;
    l10n.text(get('authStatus'), () => (state.user?.username ?? ''));
    l10n.text(get('authMessage'), () => (state.message ?? ''));
    get('authMessage').hidden = !state.message;
  }

  function bind({ access, save, changed }) {
    get('loginBtn').onclick = () => { if (save(true)) access.login(); };
    get('logoutBtn').onclick = async () => {
      if (!save(false)) return;
      try { await access.logout(); } catch (error) {
        l10n.text(get('authMessage'), () => (l10n.t("access-ui.logout-failed-value", [error.message])));
        get('authMessage').hidden = false;
      }
    };
    return access.start(state => { render(state); changed(state); });
  }

  global.OsuAccessUI = Object.freeze({ bind });
})(window);
