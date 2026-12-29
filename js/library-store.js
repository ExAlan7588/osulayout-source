(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const PREFIX = 'osu-description-editor:library:changes:v1:';
  const SELECTION_KEY = 'osu-description-editor:library:selection:v1';
  const GROUPS = Object.freeze(['drafts', 'templates']);
  const content = entry => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== '_record'));
  const sameContent = (first, second) => JSON.stringify(content(first)) === JSON.stringify(content(second));

  function seedRecords(state) {
    return GROUPS.flatMap(group => state[group].map((value, index) => ({
      group, id: 'legacy:' + group + ':' + index, version: 'legacy:' + group + ':' + index,
      createdAt: group === 'drafts' ? index : -index, parents: [], value,
    })));
  }

  function validEntry(value) {
    if (typeof value?.name !== 'string' || typeof value.text !== 'string') return false;
    return value.blocks === null || Array.isArray(value.blocks);
  }

  function validValue(value, group) {
    if (value === null) return true;
    if (!validEntry(value)) return false;
    return group !== 'drafts' || Array.isArray(value.history) && value.history.every(validEntry);
  }

  function validRecord(record, transaction, index) {
    return GROUPS.includes(record?.group) && typeof record.id === 'string' && record.id.length > 0 &&
      record.version === transaction + ':' + index && Number.isFinite(record.createdAt) &&
      Array.isArray(record.parents) && record.parents.every(parent => typeof parent === 'string') &&
      validValue(record.value, record.group);
  }

  function decodeTransaction(key, raw) {
    const transaction = JSON.parse(raw);
    const valid = transaction?.id === key.slice(PREFIX.length) && Array.isArray(transaction.changes) &&
      transaction.changes.every((record, index) => validRecord(record, transaction.id, index));
    if (!valid) throw l10n.error(() => (l10n.t("library-store.invalid-draft-synchronization-data-the-original")));
    return transaction;
  }

  function headsOf(records) {
    const replaced = new Set(records.flatMap(record => record.parents));
    return records.filter(record => !replaced.has(record.version));
  }

  function entryOf(record, conflicts) {
    const { value, ...metadata } = record;
    return { ...value, _record: { ...metadata, conflict: conflicts.has(record.id) } };
  }

  function conflictIds(heads) {
    const counts = new Map();
    for (const record of heads.filter(item => item.value !== null)) counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
    return new Set([...counts].filter(([, count]) => count > 1).map(([id]) => id));
  }

  function orderedEntries(heads, group) {
    const direction = group === 'drafts' ? 1 : -1;
    const ordered = heads.filter(record => record.group === group && record.value !== null)
      .toSorted((first, second) => direction * (first.createdAt - second.createdAt) ||
        first.id.localeCompare(second.id) || first.version.localeCompare(second.version));
    const conflicts = conflictIds(heads);
    return ordered.map(record => entryOf(record, conflicts));
  }

  function pinCurrent(drafts, current) {
    if (!current || drafts.some(entry => entry._record.version === current._record.version)) return drafts;
    return [...drafts, { ...current, _record: { ...current._record, stale: true } }];
  }

  function activeIndex(drafts, selection) {
    const exact = drafts.findIndex(entry => entry._record.version === selection?.version);
    if (exact !== -1) return exact;
    const related = drafts.findIndex(entry => entry._record.id === selection?.id);
    return related === -1 ? 0 : related;
  }

  function changedEntries(before, next, group) {
    const originals = new Map(before[group].map(entry => [entry._record.version, entry]));
    const retained = new Set(next[group].map(entry => entry._record?.version));
    const updates = next[group].filter(entry => !entry._record || !sameContent(originals.get(entry._record.version), entry))
      .map(entry => ({ group, entry, previous: entry._record, value: content(entry) }));
    const removals = before[group].filter(entry => !retained.has(entry._record.version))
      .map(entry => ({ group, previous: entry._record, value: null }));
    return [...updates, ...removals];
  }

  class LibraryStore {
    constructor({ storage, initial, identify, clock }) {
      this.storage = storage;
      this.seeds = seedRecords(initial);
      this.initialSelection = this.seeds.filter(record => record.group === 'drafts')[initial.active];
      this.identify = identify;
      this.clock = clock;
    }

    keys() {
      return Object.keys(this.storage).filter(key => key.startsWith(PREFIX)).sort();
    }

    transactions() {
      // Keys are immutable. A stable key snapshot also excludes reads interrupted by compaction.
      for (;;) {
        const keys = this.keys();
        const values = keys.map(key => this.storage.getItem(key));
        if (values.includes(null) || JSON.stringify(keys) !== JSON.stringify(this.keys())) continue;
        return keys.map((key, index) => decodeTransaction(key, values[index]));
      }
    }

    records(transactions) {
      const changes = transactions.flatMap(transaction => transaction.changes);
      const changedIds = new Set(changes.map(record => record.id));
      return [...this.seeds.filter(record => !changedIds.has(record.id)), ...changes];
    }

    read(current) {
      const heads = headsOf(this.records(this.transactions()));
      const drafts = pinCurrent(orderedEntries(heads, 'drafts'), current);
      if (!drafts.length) throw l10n.error(() => (l10n.t("library-store.no-draft-can-be-opened-the")));
      const selection = current?._record ?? this.selection();
      return { drafts, templates: orderedEntries(heads, 'templates'), active: activeIndex(drafts, selection) };
    }

    selection() {
      const saved = this.storage.getItem(SELECTION_KEY);
      if (saved === null) return this.initialSelection;
      const selection = JSON.parse(saved);
      if (typeof selection?.id !== 'string' || typeof selection.version !== 'string') {
        throw l10n.error(() => (l10n.t("library-store.invalid-draft-selection-data-the-original")));
      }
      return selection;
    }

    makeRecord(change, options) {
      const { previous } = change;
      // Keep ancestors still present in shared transactions so compaction cannot revive an older version.
      const parents = previous ? [previous.version, ...previous.parents].filter(version => options.present.has(version)) : [];
      return {
        group: change.group, id: previous?.id ?? this.identify(), version: options.version,
        createdAt: previous?.createdAt ?? this.clock(), parents, value: change.value,
      };
    }

    compact(transactions) {
      const heads = new Set(headsOf(this.records(transactions)).map(record => record.version));
      for (const transaction of transactions) {
        if (transaction.changes.every(record => !heads.has(record.version))) this.storage.removeItem(PREFIX + transaction.id);
      }
    }

    select(record) {
      this.storage.setItem(SELECTION_KEY, JSON.stringify({ id: record.id, version: record.version }));
    }

    commit(before, next) {
      const transactions = this.transactions();
      const present = new Set(this.records(transactions).map(record => record.version));
      const changes = GROUPS.flatMap(group => changedEntries(before, next, group));
      const id = this.identify();
      const records = changes.map((change, index) => this.makeRecord(change, { present, version: id + ':' + index }));
      const transaction = { id, changes: records };
      if (records.length) this.storage.setItem(PREFIX + id, JSON.stringify(transaction));
      const selected = next.drafts[next.active];
      const changedIndex = changes.findIndex(change => change.entry === selected);
      const current = changedIndex === -1 ? selected : entryOf(records[changedIndex], new Set());
      this.select(current._record);
      if (records.length) this.compact([...transactions, transaction]);
      return this.read(current);
    }

    changed(event) {
      return event.storageArea === this.storage && (event.key === null || event.key.startsWith(PREFIX) && event.newValue !== null);
    }
  }

  if (typeof module !== 'undefined') module.exports = { LibraryStore };
  else global.OsuLibraryStore = LibraryStore;
})(globalThis);
