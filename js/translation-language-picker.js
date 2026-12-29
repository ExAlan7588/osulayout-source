(function (global) {
  'use strict';

  const CUSTOM = 'custom';

  class TranslationLanguagePicker {
    constructor({ document, localization, languages, changed }) {
      Object.assign(this, { document, l10n: localization, languages, changed });
      this.get = id => document.getElementById(id);
      this.select = this.get('translationProjectLanguage');
      this.get('translationProjectLanguageSearch').oninput = () => this.render();
      this.select.onchange = () => this.selected();
      this.get('translationProjectCode').oninput = () => this.changed();
      this.l10n.onChange(() => this.render());
      this.render();
    }

    option(value, label) {
      const option = this.document.createElement('option');
      option.value = value;
      option.textContent = label;
      return option;
    }

    label(language) { return this.l10n.t('translation-language.' + language.code) + ' · ' + language.name; }

    matches(language, query) {
      const key = 'translation-language.' + language.code;
      const names = [language.code, language.name, this.l10n.catalogs['zh-Hant'][key], this.l10n.catalogs.en[key]];
      return names.some(name => name.toLocaleLowerCase().includes(query));
    }

    render() {
      const selected = this.select.value;
      const query = this.get('translationProjectLanguageSearch').value.trim().toLocaleLowerCase();
      const choices = this.languages.filter(language => this.matches(language, query));
      const options = choices.map(language => this.option(language.code, this.label(language)));
      const heading = this.option('', this.l10n.t('translation-editor.choose-language'));
      heading.disabled = true;
      this.select.replaceChildren(heading, ...options, this.option(CUSTOM, this.l10n.t('translation-editor.custom-language')));
      this.select.value = selected === CUSTOM || choices.some(language => language.code === selected) ? selected : '';
      this.get('translationProjectLanguageEmpty').hidden = choices.length > 0;
      this.selected();
    }

    selected() {
      const custom = this.select.value === CUSTOM;
      this.get('translationProjectCustomLanguage').hidden = !custom;
      for (const id of ['translationProjectCode', 'translationProjectName']) this.get(id).disabled = !custom;
      const language = this.languages.find(item => item.code === this.select.value);
      if (!custom) {
        this.get('translationProjectCode').value = language?.code ?? '';
        this.get('translationProjectName').value = language?.name ?? '';
      }
      this.get('translationProjectLanguageChosen').hidden = !language;
      if (language) this.l10n.text(this.get('translationProjectLanguageChosen'), () => this.l10n.t('translation-editor.chosen-language', [this.label(language), language.code]));
      this.changed();
    }

    value() {
      return { code: this.get('translationProjectCode').value.trim(), name: this.get('translationProjectName').value.trim() };
    }
  }

  global.OsuTranslationLanguagePicker = TranslationLanguagePicker;
})(globalThis);
