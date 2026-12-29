(function (global) {
  'use strict';

  const STATUS_INTERVAL_MS = 60000;

  function validateStatus(value) {
    if (!value || !value.maintenance || typeof value.maintenance.lookup !== 'boolean' ||
        typeof value.maintenance.sync !== 'boolean' || typeof value.maintenance.reason !== 'string') throw new Error('Invalid website status response.');
    if (value.announcement !== null && (!value.announcement || typeof value.announcement.message !== 'string')) throw new Error('Invalid announcement response.');
    return value;
  }

  function validateTemplates(value) {
    if (!value || !Array.isArray(value.entries) || !Number.isSafeInteger(value.revision)) throw new Error('Invalid official template response.');
    const valid = entry => typeof entry?.id === 'string' && typeof entry.text === 'string' &&
      typeof entry.name?.['zh-Hant'] === 'string' && typeof entry.name.en === 'string' &&
      typeof entry.description?.['zh-Hant'] === 'string' && typeof entry.description.en === 'string' && typeof entry.recommended === 'boolean';
    if (!value.entries.every(valid)) throw new Error('Invalid official template entry.');
    return value;
  }

  class SiteContent {
    constructor({ document, access, localization, actions, apply, render, environment }) {
      Object.assign(this, { document, access, localization, actions, apply, render, environment });
      this.get = id => document.getElementById(id);
      this.dialog = this.get('officialTemplatesDialog');
      this.get('officialTemplatesBtn').onclick = () => this.open();
      this.get('officialTemplatesEditorBtn').onclick = () => this.open();
      this.get('officialTemplatesClose').onclick = () => this.dialog.close();
      this.get('officialTemplatesRefresh').onclick = () => this.loadTemplates();
      localization.onChange(() => { if (this.catalog) this.cards(); if (this.policy) this.announcement(); });
    }

    session(state) {
      this.get('officialTemplatesBtn').hidden = Boolean(state.local);
      this.get('officialTemplatesEditorBtn').hidden = Boolean(state.local);
      if (state.local || this.started) return;
      this.started = true;
      void this.refreshStatus();
      this.environment.setInterval(() => { if (!this.document.hidden) void this.refreshStatus(); }, STATUS_INTERVAL_MS);
      this.environment.addEventListener('focus', () => this.refreshStatus());
    }

    async refreshStatus() {
      if (this.statusPending) return;
      this.statusPending = true;
      try {
        const value = validateStatus(await this.access.publicContent('site-status'));
        this.policy = value;
        this.access.sitePolicy = value;
        this.get('siteStatusError').hidden = true;
        this.announcement();
      } catch (error) {
        this.localization.text(this.get('siteStatusError'), () => this.localization.t('official.status-error', [error.message]));
        this.get('siteStatusError').hidden = false;
      } finally { this.statusPending = false; }
    }

    announcement() {
      const value = this.policy;
      const messages = [];
      if (value.announcement) messages.push(value.announcement.message);
      if (value.maintenance.lookup || value.maintenance.sync) messages.push(this.localization.t('access.maintenance-reason', [value.maintenance.reason]));
      this.get('siteAnnouncement').textContent = messages.join('\n');
      this.get('siteAnnouncement').hidden = !messages.length;
    }

    open() {
      this.dialog.showModal();
      void this.loadTemplates();
    }

    async loadTemplates() {
      if (this.templatesPending) return;
      this.templatesPending = true;
      this.get('officialTemplatesRefresh').disabled = true;
      this.localization.text(this.get('officialTemplatesStatus'), () => this.localization.t('official.loading'));
      try {
        this.catalog = validateTemplates(await this.access.publicContent('official-templates'));
        this.cards();
        this.localization.text(this.get('officialTemplatesStatus'), () => this.localization.t(this.catalog.entries.length ? 'official.ready' : 'official.empty'));
      } catch (error) {
        this.localization.text(this.get('officialTemplatesStatus'), () => this.localization.t('official.load-error', [error.message]));
      } finally { this.templatesPending = false; this.get('officialTemplatesRefresh').disabled = false; }
    }

    cards() { this.get('officialTemplatesList').replaceChildren(...this.catalog.entries.map(entry => this.card(entry))); }

    card(entry) {
      const section = this.document.createElement('section');
      section.className = 'official-card';
      const title = this.document.createElement('h3');
      title.textContent = (entry.recommended ? '★ ' : '') + entry.name[this.localization.language];
      const description = this.document.createElement('p');
      description.textContent = entry.description[this.localization.language];
      const preview = this.document.createElement('div');
      preview.className = 'bbcode official-card__preview';
      preview.innerHTML = this.render(entry.text).html;
      const button = this.document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn--primary';
      this.localization.text(button, () => this.localization.t('official.apply'));
      button.onclick = () => this.use(entry);
      section.append(title, description, preview, button);
      return section;
    }

    async use(entry) {
      try {
        const result = await this.apply(entry.text, entry.name[this.localization.language]);
        if (result) this.dialog.close();
      } catch (error) { await this.actions.notice(() => this.localization.t('official.title'), () => error.message); }
    }

    async published(kind) {
      if (kind === 'settings') await this.refreshStatus();
      if (kind === 'templates') this.catalog = null;
    }
  }

  global.OsuSiteContent = SiteContent;
})(window);
