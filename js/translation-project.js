(function (global) {
  'use strict';

  const FORMAT = 'osu-layout-translation-progress';
  const VERSION = 1;
  const LANGUAGE_CODE = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/;
  const PROJECT_FIELDS = Object.freeze(['format', 'version', 'target', 'source', 'translations', 'completed', 'selectedKey', 'createdAt', 'updatedAt']);
  const TARGET_FIELDS = Object.freeze(['code', 'name', 'author', 'osuProfileUrl']);
  const OSU_ORIGIN = 'https://osu.ppy.sh';
  const PROFILE_PATH = new RegExp('^/users/([1-9][0-9]*)(?:/(?:osu|taiko|fruits|mania))?/?$');
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const tokens = value => (value.match(/[{][0-9]+[}]/g) ?? []).sort().join(',');
  const validText = (source, text) => typeof text === 'string' && Boolean(text.trim()) && tokens(source) === tokens(text);

  function invalid(field) {
    const error = new TypeError(field);
    error.code = 'invalid_translation_progress';
    error.field = field;
    return error;
  }

  function strings(value, field) {
    if (!object(value) || Object.entries(value).some(([key, text]) => !key || typeof text !== 'string')) throw invalid(field);
    return { ...value };
  }

  function fields(value, allowed, label) {
    const unknown = Object.keys(value).find(key => !allowed.includes(key));
    if (unknown !== undefined) throw invalid(label + '.' + unknown);
  }

  function target(value) {
    if (!object(value) || typeof value.code !== 'string' || !LANGUAGE_CODE.test(value.code) ||
        typeof value.name !== 'string' || !value.name.trim() || typeof value.author !== 'string') throw invalid('target');
    fields(value, TARGET_FIELDS, 'target');
    const metadata = { code: value.code, name: value.name.trim(), author: value.author.trim() };
    return Object.hasOwn(value, 'osuProfileUrl') ? { ...metadata, osuProfileUrl: profileUrl(value.osuProfileUrl) } : metadata;
  }

  function profileUrl(value) {
    if (typeof value !== 'string') throw invalid('target.osuProfileUrl');
    const input = value.trim();
    if (!input) return '';
    if (!URL.canParse(input)) throw invalid('target.osuProfileUrl');
    const url = new URL(input);
    const match = PROFILE_PATH.exec(url.pathname);
    if (url.origin !== OSU_ORIGIN || url.username || url.password || !match || !Number.isSafeInteger(Number(match[1]))) {
      throw invalid('target.osuProfileUrl');
    }
    return OSU_ORIGIN + '/users/' + match[1];
  }

  function timestamp(value, field) {
    if (!Number.isSafeInteger(value) || value < 0 || !Number.isFinite(new Date(value).getTime())) throw invalid(field);
    return value;
  }

  function completedKeys(value, translations) {
    if (!Array.isArray(value) || value.some(key => typeof key !== 'string' || !Object.hasOwn(translations, key)) ||
        new Set(value).size !== value.length) throw invalid('completed');
    return [...value];
  }

  function selectedKey(value, source) {
    if (value === null) return null;
    if (typeof value !== 'string' || !Object.hasOwn(source, value)) throw invalid('selectedKey');
    return value;
  }

  function validate(value) {
    if (!object(value) || value.format !== FORMAT || value.version !== VERSION) throw invalid('format/version');
    fields(value, PROJECT_FIELDS, 'project');
    const source = strings(value.source, 'source');
    const translations = strings(value.translations, 'translations');
    if (Object.keys(translations).some(key => !Object.hasOwn(source, key))) throw invalid('translations/source');
    return { format: FORMAT, version: VERSION, target: target(value.target), source, translations, completed: completedKeys(value.completed, translations),
      selectedKey: selectedKey(value.selectedKey, source), createdAt: timestamp(value.createdAt, 'createdAt'), updatedAt: timestamp(value.updatedAt, 'updatedAt') };
  }

  function create({ language, source, seed, now }) {
    const translations = { ...seed };
    return validate({ format: FORMAT, version: VERSION, target: language, source: { ...source }, translations,
      completed: Object.keys(translations).filter(key => validText(source[key], translations[key])), selectedKey: null, createdAt: now, updatedAt: now });
  }

  function edit({ project, key, text, now }) {
    if (!Object.hasOwn(project.source, key) || typeof text !== 'string') throw invalid('translation key/text');
    return { ...project, translations: { ...project.translations, [key]: text }, completed: project.completed.filter(item => item !== key),
      selectedKey: key, updatedAt: now };
  }

  function finish({ project, key, source, now }) {
    if (!Object.hasOwn(source, key) || !validText(source[key], project.translations[key])) throw invalid('translation placeholders/text');
    return { ...project, source: { ...project.source, [key]: source[key] }, completed: [...new Set([...project.completed, key])], selectedKey: key, updatedAt: now };
  }

  function adopt({ project, key, source }) {
    if (Object.hasOwn(project.source, key)) return project;
    if (!Object.hasOwn(source, key)) throw invalid('translation key');
    return { ...project, source: { ...project.source, [key]: source[key] } };
  }

  function status({ project, key, source, completed = new Set(project.completed) }) {
    if (!Object.hasOwn(source, key)) return 'removed';
    if (!Object.hasOwn(project.source, key)) return 'new';
    if (project.source[key] !== source[key]) return 'changed';
    if (!Object.hasOwn(project.translations, key) || !project.translations[key].trim()) return 'empty';
    if (!validText(source[key], project.translations[key])) return 'invalid';
    return completed.has(key) ? 'complete' : 'draft';
  }

  function summary({ project, source }) {
    const counts = { total: Object.keys(source).length, complete: 0, draft: 0, empty: 0, invalid: 0, changed: 0, new: 0, removed: 0 };
    const keys = [...new Set([...Object.keys(source), ...Object.keys(project.translations)])];
    const completed = new Set(project.completed);
    for (const key of keys) counts[status({ project, key, source, completed })]++;
    return counts;
  }

  function preview({ project, source }) {
    const completed = new Set(project.completed);
    return Object.fromEntries(Object.keys(source).filter(key => status({ project, key, source, completed }) === 'complete')
      .map(key => [key, project.translations[key]]));
  }

  function catalog({ project, source }) {
    const counts = summary({ project, source });
    if (counts.complete !== counts.total) {
      const error = new Error('Translation is incomplete.');
      error.code = 'translation_incomplete';
      error.remaining = counts.total - counts.complete;
      throw error;
    }
    return Object.fromEntries(Object.keys(source).map(key => [key, project.translations[key]]));
  }

  const api = Object.freeze({ FORMAT, VERSION, validate, create, edit, finish, adopt, status, summary, preview, catalog, validText, tokens, profileUrl });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuTranslationProject = api;
})(globalThis);
