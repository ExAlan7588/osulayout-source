(function (global) {
  'use strict';

  const SOURCE_LANGUAGE = 'zh-Hant';
  const PERCENT = 100;
  const LANGUAGES = Object.freeze([
    Object.freeze({ code: SOURCE_LANGUAGE, name: '繁體中文（台灣）', flag: '#flag-tw' }),
    Object.freeze({ code: 'en', name: 'English', flag: '#flag-gb' }),
  ]);
  const placeholders = value => (value.match(/[{][0-9]+[}]/g) ?? []).sort().join(',');

  function requireObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('A translation must be a JSON object of string keys and values.');
  }

  function analyze({ source, catalog }) {
    requireObject(source);
    requireObject(catalog);
    const keys = Object.keys(source);
    const missing = keys.filter(key => !Object.hasOwn(catalog, key));
    const invalid = keys.filter(key => Object.hasOwn(catalog, key) && !validEntry(source[key], catalog[key]));
    const extra = Object.keys(catalog).filter(key => !Object.hasOwn(source, key));
    const translated = keys.length - missing.length - invalid.length;
    return Object.freeze({ total: keys.length, translated, missing, invalid, extra,
      percent: Math.floor(translated / keys.length * PERCENT) });
  }

  function validEntry(source, value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    return placeholders(source) === placeholders(value);
  }

  function serialize({ source, catalog }) {
    const report = analyze({ source, catalog });
    if (report.extra.length || report.invalid.length) throw new Error('The selected translation contains unknown keys or invalid values.');
    return JSON.stringify(Object.fromEntries(Object.keys(source).filter(key => Object.hasOwn(catalog, key))
      .map(key => [key, catalog[key]])), null, 2) + String.fromCharCode(10);
  }

  const api = Object.freeze({ SOURCE_LANGUAGE, LANGUAGES, analyze, serialize });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuTranslationCatalog = api;
})(globalThis);
