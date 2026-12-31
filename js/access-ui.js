(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const get = id => document.getElementById(id);
  const AVATAR_ORIGIN = 'https://a.ppy.sh/';

  function clearAccount() {
    get('accountCover').onload = null;
    get('accountCover').onerror = null;
    get('accountAvatar').setAttribute('src', 'guest-avatar.png');
    for (const id of ['accountMenuAvatar', 'accountCover']) get(id).removeAttribute('src');
    get('accountProfile').removeAttribute('href');
    get('accountCover').hidden = true;
    get('accountCoverStatus').hidden = true;
    l10n.text(get('authStatus'), () => '');
  }

  function coverStatus(key, params) {
    const status = get('accountCoverStatus');
    l10n.text(status, () => l10n.t(key, params));
    status.hidden = false;
    status.dataset.message = key;
  }

  function renderCover(state) {
    const image = get('accountCover');
    const url = state.user.coverUrl;
    if (url === undefined || url === null) {
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      image.hidden = true;
      if (url === null) coverStatus('access-ui.no-cover');
      else coverStatus(state.restriction ? 'access-ui.cover-failed' : 'access-ui.cover-loading');
      return;
    }
    if (image.getAttribute('src') === url && (!image.complete || image.naturalWidth)) {
      if (!image.hidden) get('accountCoverStatus').hidden = true;
      return;
    }
    image.hidden = true;
    coverStatus('access-ui.cover-loading');
    image.onload = () => {
      image.hidden = false;
      const status = get('accountCoverStatus');
      if (status.dataset.message === 'access-ui.cover-loading') status.hidden = true;
    };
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
    menu.hidden = false;
    get('accountProfile').hidden = !visible;
    if (!visible) {
      clearAccount();
      l10n.attr(get('accountToggle'), 'aria-label', () => l10n.t('preferences.guest-menu'));
      l10n.attr(get('accountToggle'), 'title', () => l10n.t('preferences.guest-menu'));
      if (menu.contains(document.activeElement) && document.activeElement.closest('[hidden]')) get('accountToggle').focus();
      return;
    }
    const url = AVATAR_ORIGIN + state.user.id;
    const avatar = get('accountAvatar');
    if (avatar.getAttribute('src') !== url) avatar.setAttribute('src', url);
    const menuAvatar = get('accountMenuAvatar');
    if (menuAvatar.getAttribute('src') !== url) menuAvatar.setAttribute('src', url);
    get('accountProfile').href = 'https://osu.ppy.sh/users/' + state.user.id;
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
    get('authControls').hidden = false;
    get('privacyLink').hidden = Boolean(state.local);
    get('loginBtn').hidden = allowed || Boolean(state.local);
    get('logoutBtn').hidden = !allowed || Boolean(state.local);
    get('accountSessionDivider').hidden = Boolean(state.local);
    get('loginBtn').disabled = state.checking;
    const loginLabel = () => l10n.t(state.checking ? 'access-ui.checking-login' : 'access-ui.log-in-with-osu');
    l10n.text(get('loginLabel'), loginLabel);
    l10n.attr(get('loginBtn'), 'aria-label', loginLabel);
    l10n.attr(get('loginBtn'), 'title', loginLabel);
    renderAccount(state);
    const message = state.restriction ? l10n.t('access.blocked-reason', [state.restriction.reason]) : state.message ?? '';
    l10n.text(get('authMessage'), () => state.restriction ? l10n.t('access.blocked-reason', [state.restriction.reason]) : state.message ?? '');
    get('authMessage').hidden = !message;
  }

  function bindAvatar() {
    const avatar = get('accountAvatar');
    const update = () => {
      if (!avatar.complete) { avatar.dataset.loadState = 'loading'; return; }
      avatar.dataset.loadState = avatar.naturalWidth > 0 ? 'loaded' : 'error';
    };
    avatar.addEventListener('load', update);
    avatar.addEventListener('error', update);
    update();
  }

  async function refreshOpenProfile(access) {
    const state = access.state;
    if (!get('accountMenu').open || document.hidden || !state?.authenticated) return;
    renderCover(state);
    if (state.restriction) return;
    const epoch = access.version();
    try { await access.refreshProfile(); } catch (error) {
      if (epoch === access.version()) coverStatus('access-ui.cover-refresh-failed', [error.message]);
    }
  }

  function bindAccountMenu(access) {
    bindAvatar();
    const menu = get('accountMenu');
    menu.addEventListener('toggle', () => refreshOpenProfile(access));
    document.addEventListener('click', event => { if (!menu.contains(event.target)) menu.open = false; });
    menu.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      menu.open = false;
      get('accountToggle').focus();
    });
  }

  function bindFeatureAccess({ access, actions }) {
    let forwarding = null;
    document.addEventListener('click', async event => {
      const button = event.target.closest('[data-online-feature]');
      if (!button || forwarding === button || !access.state?.authenticated) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      button.setAttribute('aria-busy', 'true');
      try {
        await access.check(false);
        if (!access.state.authenticated) throw new Error(access.state.message || l10n.t('access.log-in-with-osu-before-reading'));
        access.require(button.dataset.onlineFeature);
        forwarding = button;
        button.click();
      } catch (error) {
        if (!['account_restricted', 'feature_maintenance'].includes(error.code)) await actions.notice(() => l10n.t('app.login-required'), () => error.message);
      } finally { forwarding = null; button.removeAttribute('aria-busy'); }
    }, true);
  }

  function bind({ access, save, changed, actions }) {
    bindAccountMenu(access);
    bindFeatureAccess({ access, actions });
    const denied = error => actions.notice(() => l10n.t(error.code === 'account_restricted' ? 'access.blocked-title' : 'access.maintenance-title'), () => error.message);
    get('loginBtn').onclick = () => { if (save(true)) access.login(); };
    get('logoutBtn').onclick = async () => {
      if (!save(false)) return;
      try { await access.logout(); } catch (error) {
        l10n.text(get('authMessage'), () => (l10n.t("access-ui.logout-failed-value", [error.message])));
        get('authMessage').hidden = false;
      }
    };
    return access.start(state => {
      if (!state.local) access.denied = denied;
      render(state);
      changed(state);
      void refreshOpenProfile(access);
    });
  }

  global.OsuAccessUI = Object.freeze({ bind });
})(window);
