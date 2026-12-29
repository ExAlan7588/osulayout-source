(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const get = id => document.getElementById(id);
  const AVATAR_ORIGIN = 'https://a.ppy.sh/';

  function clearAccount() {
    get('accountCover').onload = null;
    get('accountCover').onerror = null;
    for (const id of ['accountAvatar', 'accountMenuAvatar', 'accountCover']) get(id).removeAttribute('src');
    get('accountProfile').removeAttribute('href');
    get('accountCover').hidden = true;
    get('accountCoverStatus').hidden = true;
    l10n.text(get('authStatus'), () => '');
  }

  function coverStatus(key) {
    l10n.text(get('accountCoverStatus'), () => l10n.t(key));
    get('accountCoverStatus').hidden = false;
  }

  function renderCover(user) {
    const image = get('accountCover');
    const url = user.coverUrl;
    if (url === undefined || url === null) {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      image.hidden = true;
      coverStatus(url === undefined ? 'access-ui.cover-sign-in-again' : 'access-ui.no-cover');
      return;
    }
    if (image.getAttribute('src') === url) return;
    image.hidden = true;
    coverStatus('access-ui.cover-loading');
    image.onload = () => { image.hidden = false; get('accountCoverStatus').hidden = true; };
    image.onerror = () => { image.hidden = true; coverStatus('access-ui.cover-failed'); };
    image.setAttribute('src', url);
  }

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

  function renderAccount(state) {
    const menu = get('accountMenu');
    const visible = state.authenticated && !state.local;
    const restoreFocus = menu.open && !visible && menu.contains(document.activeElement);
    menu.hidden = !visible;
    if (!visible) {
      menu.open = false;
      clearAccount();
      if (restoreFocus && !state.local) get('loginBtn').focus();
      return;
    }
    const url = AVATAR_ORIGIN + state.user.id;
    const avatar = get('accountAvatar');
    if (avatar.getAttribute('src') !== url) avatar.setAttribute('src', url);
    const menuAvatar = get('accountMenuAvatar');
    if (menuAvatar.getAttribute('src') !== url) menuAvatar.setAttribute('src', url);
    get('accountProfile').href = 'https://osu.ppy.sh/users/' + state.user.id;
    renderCover(state.user);
    l10n.attr(get('accountToggle'), 'aria-label', () => l10n.t('access-ui.account-menu-value', [state.user.username]));
    l10n.attr(get('accountToggle'), 'title', () => state.user.username);
    l10n.text(get('authStatus'), () => state.user.username);
  }

  function renderHelp(state) {
    const edition = state.local ? 'local' : 'public';
    for (const node of document.querySelectorAll('[data-help-edition]')) {
      node.hidden = node.dataset.helpEdition !== edition;
    }
  }

  function render(state) {
    renderStart(state);
    renderHelp(state);
    global.OsuSystemSettings.changed(state);
    global.OsuChangelog.changed(state);
    global.OsuChangelogEditor.changed(state);
    const allowed = state.authenticated;
    get('authControls').hidden = Boolean(state.local);
    get('privacyLink').hidden = Boolean(state.local);
    get('loginBtn').hidden = allowed;
    get('loginBtn').disabled = state.checking;
    const loginLabel = () => l10n.t(state.checking ? 'access-ui.checking-login' : 'access-ui.log-in-with-osu');
    l10n.text(get('loginLabel'), loginLabel);
    l10n.attr(get('loginBtn'), 'aria-label', loginLabel);
    l10n.attr(get('loginBtn'), 'title', loginLabel);
    renderAccount(state);
    l10n.text(get('authMessage'), () => (state.message ?? ''));
    get('authMessage').hidden = !state.message;
  }

  function bindAccountMenu() {
    const menu = get('accountMenu');
    document.addEventListener('click', event => { if (!menu.contains(event.target)) menu.open = false; });
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      menu.open = false;
      get('accountToggle').focus();
    });
  }

  function bind({ access, save, changed }) {
    bindAccountMenu();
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
