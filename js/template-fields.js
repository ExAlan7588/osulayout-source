(function (global) {
  'use strict';

  const TOKEN = /\{\{([^{}\r\n]+)\}\}/gu;
  const CONTENT_KEYS = new Set([
    'text', 'value', 'title', 'name', 'href', 'url', 'label', 'message', 'username', 'profile',
    'bnText', 'modsText', 'mv', 'hitsounds', 'bg', 'coverUrl', 'guestMappers',
  ]);
  const token = name => '{{' + name + '}}';
  const documentOf = ({ text, blocks, panel }) => ({ text, blocks, panel });
  const validName = name => typeof name === 'string' && Boolean(name.trim()) &&
    name === name.trim() && !/[{}\r\n]/u.test(name);

  function validFields(fields) {
    if (fields === undefined) return true;
    if (!Array.isArray(fields)) return false;
    const names = fields.map(field => field?.name);
    return new Set(names).size === names.length && fields.every(field =>
      validName(field?.name) && typeof field.defaultValue === 'string');
  }

  function mapContent(value, render, key = '') {
    if (typeof value === 'string') return CONTENT_KEYS.has(key) ? render(value) : value;
    if (Array.isArray(value)) return value.map(item => mapContent(item, render, key));
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([name, item]) =>
      [name, mapContent(item, render, name)]));
  }

  function discover(entry) {
    const names = new Set();
    mapContent(documentOf(entry), text => {
      for (const match of text.matchAll(TOKEN)) names.add(match[1].trim());
      return text;
    });
    return [...names].filter(Boolean);
  }

  function fieldsOf(entry) {
    if (!validFields(entry.fields)) throw new Error('Invalid template field definitions.');
    const saved = new Map((entry.fields ?? []).map(field => [field.name, field.defaultValue]));
    return discover(entry).map(name => ({ name, defaultValue: saved.get(name) ?? '' }));
  }

  function replaceLiteral(text, original, replacement) {
    const parts = [];
    let start = 0;
    for (const match of text.matchAll(TOKEN)) {
      parts.push(text.slice(start, match.index).replaceAll(original, () => replacement), match[0]);
      start = match.index + match[0].length;
    }
    return parts.join('') + text.slice(start).replaceAll(original, () => replacement);
  }

  function define(entry, { name, original }) {
    if (!validName(name) || typeof original !== 'string' || !original.trim()) {
      throw new Error('A field name and matching source text are required.');
    }
    const source = documentOf(entry);
    const updated = mapContent(source, text => replaceLiteral(text, original, token(name)));
    if (JSON.stringify(updated) === JSON.stringify(source)) return null;
    const fields = fieldsOf(entry);
    const definitions = fields.some(field => field.name === name)
      ? fields : [...fields, { name, defaultValue: original }];
    return { ...entry, ...updated, fields: fieldsOf({ ...updated, fields: definitions }) };
  }

  function remove(entry, name) {
    const field = fieldsOf(entry).find(item => item.name === name);
    if (!field) throw new Error('Template field not found: ' + name);
    const updated = mapContent(documentOf(entry), text => text.replace(TOKEN, (match, key) =>
      key.trim() === name ? field.defaultValue : match));
    return { ...entry, ...updated, fields: fieldsOf({ ...updated, fields: entry.fields }) };
  }

  function fill(entry, values) {
    const fields = fieldsOf(entry);
    for (const { name } of fields) {
      if (!Object.hasOwn(values, name) || typeof values[name] !== 'string') {
        throw new Error('Missing template field value: ' + name);
      }
    }
    return mapContent(documentOf(entry), text => text.replace(TOKEN, (match, name) =>
      name.trim() ? values[name.trim()] : match));
  }

  const api = { validFields, fieldsOf, define, remove, fill, validName, token };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuTemplateFields = api;
})(globalThis);
