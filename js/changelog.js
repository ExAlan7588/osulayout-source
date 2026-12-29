(function (global) {
  'use strict';

  const get = id => document.getElementById(id);
  const versionLabel = version => /^v/i.test(version) ? version : 'v' + version;

  function textElement(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  }

  function renderEntry(entry, { latest = false } = {}) {
    const article = document.createElement('article');
    article.className = 'release-entry';
    const heading = document.createElement('header');
    heading.className = 'release-heading';
    heading.append(textElement('h3', 'release-version', versionLabel(entry.version)));
    if (latest) heading.append(textElement('span', 'release-current', '最新紀錄'));
    if (entry.date) {
      const date = textElement('time', 'release-date', entry.date);
      date.dateTime = entry.date;
      heading.append(date);
    }
    article.append(heading, textElement('h4', 'release-title', entry.title),
      textElement('p', 'release-content', entry.content));
    return article;
  }

  class Changelog {
    constructor({ access, initial, model, localization }) {
      this.access = access;
      this.model = model;
      this.localization = localization;
      this.loaded = false;
      this.replace({ revision: 0, entries: initial });
      get('changelogBtn').onclick = () => {
        get('changelogDialog').showModal();
        get('changelogDialog').querySelector('.dialog__body').scrollTop = 0;
        this.refresh().catch(error => console.error('更新紀錄讀取失敗', error));
      };
      get('changelogRefreshBtn').onclick = () => this.refresh().catch(error => console.error('更新紀錄讀取失敗', error));
      get('changelogClose').onclick = () => get('changelogDialog').close();
      get('changelogDialog').addEventListener('click', event => {
        if (event.target === get('changelogDialog')) get('changelogDialog').close();
      });
    }

    changed(state) {
      if (!state.checking && !this.loaded) this.refresh().catch(error => console.error('更新紀錄讀取失敗', error));
    }

    replace(value) {
      this.value = this.model.document(value);
      const entries = this.value.entries;
      get('changelogEntries').replaceChildren(...entries.map((entry, index) => renderEntry(entry, { latest: index === 0 })));
      get('changelogEmpty').hidden = entries.length > 0;
      get('changelogError').hidden = true;
      const version = entries.length ? versionLabel(entries[0].version) : '';
      this.renderButton({ version });
    }

    renderButton({ version = '', failed = false }) {
      const button = get('changelogBtn');
      button.querySelector('.changelog-version').textContent = failed ? '！' : version;
      const label = () => {
        if (failed) return this.localization.t('changelog.button-load-failed');
        return version ? this.localization.t('changelog.button-version', [version]) : this.localization.t('changelog.button');
      };
      this.localization.attr(button, 'title', label);
      this.localization.attr(button, 'aria-label', label);
    }

    refresh() {
      if (this.loading) return this.loading;
      this.loading = this.load().finally(() => { this.loading = null; });
      return this.loading;
    }

    async load() {
      get('changelogRefreshBtn').disabled = true;
      try {
        this.replace(await this.access.changelog());
        this.loaded = true;
        return this.value;
      } catch (error) {
        this.loaded = false;
        get('changelogEntries').replaceChildren();
        get('changelogEmpty').hidden = true;
        get('changelogError').textContent = '無法讀取更新紀錄：' + error.message;
        get('changelogError').hidden = false;
        this.renderButton({ failed: true });
        throw error;
      } finally { get('changelogRefreshBtn').disabled = false; }
    }
  }

  global.OsuChangelogEntry = renderEntry;
  global.OsuChangelog = new Changelog({
    access: global.OsuAccess, initial: global.OsuChangelogData, model: global.OsuChangelogModel,
    localization: global.OsuLocalization,
  });
})(window);
