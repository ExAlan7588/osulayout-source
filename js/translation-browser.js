(function (global) {
  'use strict';

  const PAGE_SIZE = 50;

  class TranslationBrowser {
    constructor({ document, localization, session, edit }) {
      Object.assign(this, { document, localization, session, edit });
      this.get = id => document.getElementById(id);
      this.dialog = this.get('translationBrowserDialog');
      this.page = 0;
      this.get('translationBrowserClose').onclick = () => this.dialog.close();
      this.get('translationBrowserSearch').oninput = () => { this.page = 0; this.render(); };
      this.get('translationBrowserFilter').onchange = () => { this.page = 0; this.render(); };
      this.get('translationBrowserPrevious').onclick = () => { this.page--; this.render(); };
      this.get('translationBrowserNext').onclick = () => { this.page++; this.render(); };
      localization.onChange(() => { if (this.dialog.open) this.render(); });
    }

    open() { this.render(); this.dialog.showModal(); this.get('translationBrowserSearch').focus(); }

    matches(entry, query, filter) {
      if (filter === 'unfinished' && entry.status === 'complete') return false;
      if (filter === 'changes' && !['new', 'changed', 'removed'].includes(entry.status)) return false;
      if (filter === 'invalid' && entry.status !== 'invalid') return false;
      const reference = Object.hasOwn(this.localization.catalogs.en, entry.key) ? this.localization.catalogs.en[entry.key] : '';
      return [entry.key, entry.source, reference, entry.translation].some(value => value.toLowerCase().includes(query));
    }

    render() {
      const query = this.get('translationBrowserSearch').value.trim().toLowerCase();
      const filter = this.get('translationBrowserFilter').value;
      const entries = this.session.entries().filter(entry => this.matches(entry, query, filter));
      const pages = Math.max(1, Math.ceil(entries.length / PAGE_SIZE));
      this.page = Math.max(0, Math.min(this.page, pages - 1));
      const visible = entries.slice(this.page * PAGE_SIZE, (this.page + 1) * PAGE_SIZE);
      this.get('translationBrowserRows').replaceChildren(...visible.map(entry => this.row(entry)));
      if (!entries.length) this.get('translationBrowserRows').textContent = this.localization.t('translation-editor.no-matches');
      this.localization.text(this.get('translationBrowserSummary'), () => this.localization.t('translation-editor.list-summary', [entries.length, this.page + 1, pages]));
      this.get('translationBrowserPrevious').disabled = this.page === 0;
      this.get('translationBrowserNext').disabled = this.page === pages - 1;
    }

    row(entry) {
      const button = this.document.createElement('button');
      button.type = 'button';
      button.className = 'translation-browser-row';
      const key = this.document.createElement('code');
      key.textContent = entry.key;
      const source = this.document.createElement('p');
      source.textContent = entry.source;
      const translation = this.document.createElement('p');
      translation.textContent = entry.translation;
      const status = this.document.createElement('small');
      this.localization.text(status, () => this.localization.t('translation-editor.state-' + entry.status));
      button.append(key, source, translation, status);
      button.onclick = () => this.edit({ references: [{ key: entry.key, property: 'textContent' }], context: '', node: null });
      return button;
    }
  }

  global.OsuTranslationBrowser = TranslationBrowser;
})(globalThis);
