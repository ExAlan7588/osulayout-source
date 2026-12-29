(function (global) {
  'use strict';

  const FIELDS = Object.freeze(['id', 'version', 'date', 'title', 'content']);
  const DATE_LENGTH = 10;

  function validateShape(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).length !== FIELDS.length || FIELDS.some(key => typeof value[key] !== 'string')) {
      throw new TypeError('更新紀錄必須包含 id、version、date、title、content 字串。');
    }
  }

  function validateText(value) {
    if (['version', 'title', 'content'].some(key => !value[key].trim())) throw new TypeError('版本、標題與內容不可留空。');
    if (value.version !== value.version.trim() || value.title !== value.title.trim()) {
      throw new TypeError('版本與標題的開頭或結尾不可含空白。');
    }
  }

  function validDate(value) {
    if (value === '') return true;
    return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString().slice(0, DATE_LENGTH) === value;
  }

  function entry(value) {
    validateShape(value);
    validateText(value);
    if (!/^[A-Za-z0-9_-]+$/.test(value.id)) throw new TypeError('更新紀錄 ID 只接受英數字、底線及連字號。');
    if (!validDate(value.date)) {
      throw new TypeError('日期必須是有效的 YYYY-MM-DD，未知日期可留空。');
    }
    return Object.freeze(Object.fromEntries(FIELDS.map(key => [key, value[key]])));
  }

  function entries(values) {
    if (!Array.isArray(values)) throw new TypeError('更新紀錄清單必須是陣列。');
    const result = values.map(entry);
    if (new Set(result.map(item => item.id)).size !== result.length ||
        new Set(result.map(item => item.version)).size !== result.length) {
      throw new TypeError('更新紀錄的 ID 與版本不可重複。');
    }
    return Object.freeze(result);
  }

  function document(value) {
    if (!value || !Number.isSafeInteger(value.revision) || value.revision < 0) {
      throw new TypeError('更新紀錄的修訂編號必須是非負整數。');
    }
    return Object.freeze({ revision: value.revision, entries: entries(value.entries) });
  }

  const model = Object.freeze({ entry, entries, document });
  if (typeof module !== 'undefined') module.exports = model;
  else global.OsuChangelogModel = model;
})(globalThis);
