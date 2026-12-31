(function (global) {
  'use strict';

  const DEFAULT_LANGUAGE = 'zh-Hant';
  const LANGUAGE_KEY = 'osu-description-editor:language:v1';
  const ATTRIBUTES = Object.freeze(['title', 'aria-label', 'placeholder', 'alt', 'label', 'content']);
  const placeholders = text => [...new Set(text.match(/\{\d+\}/g) ?? [])].sort().join(',');
  const resolve = value => typeof value === 'function' ? resolve(value()) : String(value ?? '');

  function validateCatalogs(catalogs) {
    const baseline = catalogs[DEFAULT_LANGUAGE];
    for (const [language, messages] of Object.entries(catalogs)) {
      if (Object.keys(messages).length !== Object.keys(baseline).length) throw new Error('Locale key count differs: ' + language);
      for (const [key, source] of Object.entries(baseline)) {
        if (typeof messages[key] !== 'string' || placeholders(source) !== placeholders(messages[key])) {
          throw new Error('Missing or invalid translation: ' + language + '/' + key);
        }
      }
    }
  }

  class Localization {
    constructor({ catalogs, labels, language = DEFAULT_LANGUAGE, document }) {
      validateCatalogs(catalogs);
      if (!Object.hasOwn(catalogs, language)) throw new Error('Unsupported language: ' + language);
      this.catalogs = catalogs;
      this.labels = labels;
      this.language = language;
      this.document = document;
      this.bindings = new WeakMap();
      this.textTargets = new WeakMap();
      this.listeners = new Set();
      this.referenceBindings = new WeakMap();
      this.preview = Object.freeze({});
    }

    t(key, params = []) {
      this.capture?.add(key);
      const source = this.capture && Object.hasOwn(this.preview, key) ? this.preview[key] : this.catalogs[this.language][key];
      if (typeof source !== 'string') throw new Error('Missing translation: ' + key);
      return source.replace(/\{(\d+)\}/g, (_, index) => {
        if (!Object.hasOwn(params, index)) throw new Error('Missing translation parameter: ' + key + '/' + index);
        return resolve(params[index]);
      });
    }

    caption(value) {
      const key = this.labels[value];
      // Only canonical built-in labels are translated. User names and draft content retain their exact text.
      return key === undefined ? resolve(value) : this.t(key);
    }

    resolve(value) { return resolve(value); }
    number(value, options) { return Number(value).toLocaleString(this.language, options); }
    date(value, options) { return new Date(value).toLocaleString(this.language, options); }

    error(render, options) {
      const error = new Error(resolve(render), options);
      Object.defineProperty(error, 'message', { configurable: true, get: () => resolve(render) });
      return error;
    }

    bind(node, property, render) {
      const bindings = this.bindings.get(node) ?? new Map();
      bindings.set(property, render);
      this.bindings.set(node, bindings);
      this.write(node, property, render);
    }

    write(node, property, render) {
      const result = this.evaluate(render);
      const references = this.referenceBindings.get(node) ?? new Map();
      references.set(property, result.keys);
      this.referenceBindings.set(node, references);
      if (property === 'textContent') this.textTargets.get(node).nodeValue = result.value;
      else node.setAttribute(property, result.value);
    }

    evaluate(render) {
      const previous = this.capture;
      const capture = new Set();
      this.capture = capture;
      try { return { value: resolve(render), keys: [...capture] }; } finally { this.capture = previous; }
    }

    display(key, params) { return this.evaluate(() => this.t(key, params)).value; }

    references(node) {
      const bindings = this.referenceBindings.get(node);
      return ['textContent', ...ATTRIBUTES].flatMap(property => {
        const attribute = property === 'textContent' ? 'data-l10n' : 'data-l10n-' + property;
        const key = node.getAttribute(attribute);
        const keys = bindings?.has(property) ? bindings.get(property) : key ? [key] : [];
        return keys.filter(item => Object.hasOwn(this.catalogs[DEFAULT_LANGUAGE], item)).map(item => ({ key: item, property }));
      });
    }

    previewMessages(messages) {
      for (const [key, value] of Object.entries(messages)) {
        if (!Object.hasOwn(this.catalogs[DEFAULT_LANGUAGE], key) || typeof value !== 'string' ||
            placeholders(value) !== placeholders(this.catalogs[DEFAULT_LANGUAGE][key])) throw new Error('Invalid translation preview: ' + key);
      }
      this.preview = Object.freeze({ ...messages });
      if (this.document) this.apply();
    }

    text(node, render) {
      const target = node.ownerDocument.createTextNode('');
      node.replaceChildren(target);
      this.textTargets.set(node, target);
      this.bind(node, 'textContent', render);
    }
    attr(node, property, render) { this.bind(node, property, render); }

    appendText(node, render) {
      const text = node.textContent;
      const previous = this.bindings.get(node)?.get('textContent') ?? (() => text);
      this.text(node, () => resolve(previous) + resolve(render));
    }

    option(render, value) {
      const option = this.document.createElement('option');
      this.text(option, render);
      option.value = value === undefined ? resolve(render) : String(value);
      return option;
    }

    restore(node) {
      this.bindings.get(node)?.delete('textContent');
      this.referenceBindings.get(node)?.delete('textContent');
      this.applyElement(node);
    }

    applyElement(node) {
      const bindings = this.bindings.get(node);
      const textKey = node.getAttribute('data-l10n');
      if (textKey && !bindings?.has('textContent')) {
        const params = node.getAttribute('data-l10n-params');
        node.textContent = this.display(textKey, params === null ? [] : JSON.parse(params));
      }
      for (const property of ATTRIBUTES) {
        const key = node.getAttribute('data-l10n-' + property);
        if (key && !bindings?.has(property)) node.setAttribute(property, this.display(key));
      }
      for (const [property, render] of bindings ?? []) this.write(node, property, render);
    }

    apply(root = this.document) {
      if (root.nodeType === 1) this.applyElement(root);
      for (const node of root.querySelectorAll('*')) {
        this.applyElement(node);
        if (node.localName === 'template') this.apply(node.content);
      }
    }

    onChange(listener) { this.listeners.add(listener); }

    setLanguage(language) {
      if (!Object.hasOwn(this.catalogs, language)) throw new Error('Unsupported language: ' + language);
      this.language = language;
      if (!this.document) return;
      this.document.documentElement.lang = language;
      for (const listener of this.listeners) listener(language);
      this.apply();
    }
  }

  function bindSelector(localization, { document, storage }) {
    const picker = document.getElementById('languagePicker');
    const toggle = document.getElementById('languageToggle');
    const status = document.getElementById('languageStatus');
    const choices = [...picker.querySelectorAll('[data-language]')];
    const flags = Object.freeze({ 'zh-Hant': '#flag-tw', en: '#flag-gb' });
    const sync = language => {
      document.getElementById('languageFlag').setAttribute('href', flags[language]);
      for (const choice of choices) choice.setAttribute('aria-pressed', String(choice.dataset.language === language));
      const selected = choices.find(choice => choice.dataset.language === language);
      localization.attr(toggle, 'aria-label', () => localization.t('language.label') + ': ' + selected.querySelector('[data-language-name]').textContent);
    };
    localization.onChange(sync);
    sync(localization.language);
    for (const choice of choices) choice.onclick = () => {
      try {
        storage.setItem(LANGUAGE_KEY, choice.dataset.language);
        localization.setLanguage(choice.dataset.language);
        status.hidden = true;
        picker.open = false;
        toggle.focus();
      } catch (error) {
        localization.text(status, () => error.message);
        status.hidden = false;
      }
    };
    document.addEventListener('click', event => { if (!picker.contains(event.target)) picker.open = false; });
    picker.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      picker.open = false;
      toggle.focus();
    });
  }

  if (typeof module !== 'undefined') {
    module.exports = new Localization({
      catalogs: { 'zh-Hant': require('./locale-zh-hant'), en: require('./locale-en') },
      labels: require('./locale-labels'),
    });
    return;
  }
  const localization = new Localization({
    catalogs: { 'zh-Hant': global.OsuLocaleZhHant, en: global.OsuLocaleEn },
    labels: global.OsuLocaleLabels, language: localStorage.getItem(LANGUAGE_KEY) ?? DEFAULT_LANGUAGE, document,
  });
  global.OsuLocalization = localization;
  document.documentElement.lang = localization.language;
  localization.apply();
  if (document.getElementById('languagePicker')) bindSelector(localization, { document, storage: localStorage });
})(globalThis);
