(function (global) {
  'use strict';

  const FIELDS = Object.freeze(['id', 'version', 'date', 'title', 'content']);

  function matchingEntry({ entry, byId, byVersion }) {
    const idMatch = byId.get(entry.id);
    const versionMatch = byVersion.get(entry.version);
    if (idMatch && versionMatch && idMatch !== versionMatch) {
      throw new TypeError('更新包的 ID 與版本分別對應不同網站紀錄：' + entry.version + '。請先編輯紀錄解決衝突。');
    }
    return idMatch ?? versionMatch;
  }

  function incomingRow({ entry, match }) {
    const same = match && FIELDS.every(field => match[field] === entry[field]);
    return Object.freeze({ key: match?.id ?? entry.id, current: match ?? null, incoming: entry,
      status: match ? (same ? 'same' : 'different') : 'incoming-only' });
  }

  function pairEntries({ current, incoming }) {
    const byId = new Map(current.map(entry => [entry.id, entry]));
    const byVersion = new Map(current.map(entry => [entry.version, entry]));
    const paired = new Set();
    const rows = incoming.map(entry => {
      const match = matchingEntry({ entry, byId, byVersion });
      if (match && paired.has(match.id)) throw new TypeError('多筆包內紀錄對應同一筆網站紀錄：' + match.version);
      if (match) paired.add(match.id);
      return incomingRow({ entry, match });
    });
    const remaining = current.filter(entry => !paired.has(entry.id)).map(entry => Object.freeze({
      key: entry.id, current: entry, incoming: null, status: 'current-only',
    }));
    return Object.freeze([...rows, ...remaining]);
  }

  function draftEntry(row, source) {
    const entry = row[source];
    if (!entry) throw new TypeError('此紀錄沒有選取的來源。');
    return Object.freeze({ ...entry, id: row.key });
  }

  const api = Object.freeze({ pairEntries, draftEntry });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuChangelogMerge = api;
})(globalThis);
