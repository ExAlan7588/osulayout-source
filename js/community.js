(function (global) {
  'use strict';

  const CONTACTS = Object.freeze({
    osu: 'https://osu.ppy.sh/users/13495225', discord: 'inuitoko7588', email: 'inuitoko7588@gmail.com',
  });
  const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

  class Community {
    constructor({ document, localization, catalogs, download, copy }) {
      Object.assign(this, { document, l10n: localization, catalogs, download, copy });
      this.source = localization.catalogs[catalogs.SOURCE_LANGUAGE];
      this.get('translationHelpBtn').onclick = () => this.openTranslations();
      this.get('translationClose').onclick = () => this.get('translationDialog').close();
      this.get('contactClose').onclick = () => this.get('contactDialog').close();
      for (const button of document.querySelectorAll('[data-open-contact]')) button.onclick = () => this.openContact();
      for (const container of document.querySelectorAll('[data-contact-details]')) this.renderContacts(container);
      localization.onChange(() => this.render());
      this.render();
    }

    get(id) { return this.document.getElementById(id); }

    textElement({ tag, className = '', render }) {
      const node = this.document.createElement(tag);
      node.className = className;
      this.l10n.text(node, render);
      return node;
    }

    openTranslations() {
      this.get('languagePicker').open = false;
      this.get('translationDialog').showModal();
    }

    openContact() {
      this.get('contactStatus').hidden = true;
      this.get('contactDialog').showModal();
    }

    languageFlag(language) {
      const svg = this.document.createElementNS(SVG_NAMESPACE, 'svg');
      svg.setAttribute('class', 'language-flag');
      svg.setAttribute('aria-hidden', 'true');
      const use = this.document.createElementNS(SVG_NAMESPACE, 'use');
      use.setAttribute('href', language.flag);
      svg.append(use);
      return svg;
    }

    languageCard(language) {
      const messages = this.l10n.catalogs[language.code];
      const report = this.catalogs.analyze({ source: this.source, catalog: messages });
      const card = this.document.createElement('details');
      card.className = 'translation-card';
      const summary = this.document.createElement('summary');
      const name = this.textElement({ tag: 'strong', render: () => language.name });
      name.lang = language.code;
      const identity = this.document.createElement('span');
      identity.className = 'translation-card__identity';
      identity.append(name, this.textElement({ tag: 'small', render: () => language.code }));
      summary.append(this.languageFlag(language), identity);
      if (language.code === this.catalogs.SOURCE_LANGUAGE) summary.append(this.textElement({
        tag: 'span', className: 'translation-card__source', render: () => this.l10n.t('translation.source'),
      }));
      summary.append(this.textElement({ tag: 'span', className: 'translation-card__percent', render: () => report.percent + '%' }));
      const progress = this.document.createElement('progress');
      progress.max = report.total;
      progress.value = report.translated;
      this.l10n.attr(progress, 'aria-label', () => this.l10n.t('translation.progress', [language.name, report.percent]));
      const body = this.document.createElement('div');
      body.className = 'translation-card__body';
      body.append(this.textElement({ tag: 'p', render: () => this.l10n.t('translation.coverage', [report.translated, report.total]) }),
        this.downloadButton(language));
      card.append(summary, progress, body);
      return card;
    }

    downloadButton(language) {
      const button = this.textElement({ tag: 'button', className: 'btn btn--tinted',
        render: () => this.l10n.t('translation.download', [language.code + '.json']) });
      button.type = 'button';
      button.onclick = () => {
        try {
          const text = this.catalogs.serialize({ source: this.source, catalog: this.l10n.catalogs[language.code] });
          this.download({ filename: language.code + '.json', text });
        } catch (error) { this.showStatus('translationStatus', () => error.message); }
      };
      return button;
    }

    render() {
      this.get('translationList').replaceChildren(...this.catalogs.LANGUAGES.map(language => this.languageCard(language)));
      this.l10n.text(this.get('translationSummary'), () => this.l10n.t('translation.summary',
        [this.catalogs.LANGUAGES.length, Object.keys(this.source).length]));
      for (const language of this.catalogs.LANGUAGES) {
        const report = this.catalogs.analyze({ source: this.source, catalog: this.l10n.catalogs[language.code] });
        const badge = this.document.querySelector('[data-language-completion="' + language.code + '"]');
        this.l10n.text(badge, () => report.percent + '%');
        this.l10n.attr(badge, 'aria-label', () => this.l10n.t('translation.progress', [language.name, report.percent]));
      }
    }

    contactLink({ label, href, text }) {
      const row = this.document.createElement('div');
      row.className = 'contact-row';
      const link = this.document.createElement('a');
      link.href = href;
      link.textContent = text;
      if (href.startsWith('https:')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      row.append(this.textElement({ tag: 'strong', render: () => label }), link);
      return row;
    }

    renderContacts(container) {
      const osu = this.contactLink({ label: 'osu!', href: CONTACTS.osu, text: 'osu.ppy.sh/users/13495225' });
      osu.classList.add('contact-row--recommended');
      osu.append(this.textElement({ tag: 'span', className: 'contact-recommended',
        render: () => this.l10n.t('contact.recommended') }));
      const discord = this.document.createElement('div');
      discord.className = 'contact-row';
      const username = this.document.createElement('code');
      username.textContent = CONTACTS.discord;
      const button = this.textElement({ tag: 'button', className: 'gen__link', render: () => this.l10n.t('contact.copy-discord') });
      button.type = 'button';
      button.onclick = () => this.copyDiscord();
      discord.append(this.textElement({ tag: 'strong', render: () => 'Discord' }), username, button);
      container.replaceChildren(osu, discord,
        this.contactLink({ label: 'Gmail', href: 'mailto:' + CONTACTS.email, text: CONTACTS.email }));
    }

    showStatus(id, render) {
      this.l10n.text(this.get(id), render);
      this.get(id).hidden = false;
    }

    async copyDiscord() {
      try {
        await this.copy(CONTACTS.discord);
        this.showStatus('contactStatus', () => this.l10n.t('contact.copied'));
      } catch (error) {
        this.showStatus('contactStatus', () => this.l10n.t('contact.copy-failed', [error.message]));
      }
    }
  }

  global.OsuCommunity = Community;
})(globalThis);
