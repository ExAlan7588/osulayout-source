(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;
  const templateFields = typeof module !== 'undefined' ? require('./template-fields') : globalThis.OsuTemplateFields;

  const PREFIX = 'osu-description-editor:library:changes:v1:';
  const SELECTION_KEY = 'osu-description-editor:library:selection:v1';
  const CLOUD_KEY = 'osu-description-editor:library:cloud:v1';
  const syncModel = typeof module !== 'undefined' ? require('./cloud-sync-model') : globalThis.OsuCloudSyncModel;
  const GROUPS = Object.freeze(['drafts', 'templates']);
  const content = entry => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== '_record'));
  const sameContent = (first, second) => JSON.stringify(content(first)) === JSON.stringify(content(second));

  function cloudRecord(record, scope) {
    const qualify = value => value.startsWith('legacy:') ? scope + ':' + value : value;
    return { ...record, id: qualify(record.id), version: qualify(record.version), parents: record.parents.map(qualify) };
  }

  function seedRecords(state) {
    return GROUPS.flatMap(group => state[group].map((value, index) => ({
      group, id: 'legacy:' + group + ':' + index, version: 'legacy:' + group + ':' + index,
      createdAt: group === 'drafts' ? index : -index, parents: [], value,
    })));
  }

  function validEntry(value) {
    if (typeof value?.name !== 'string' || typeof value.text !== 'string') return false;
    return (value.blocks === null || Array.isArray(value.blocks)) && templateFields.validFields(value.fields);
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
      const cloud = this.cloudSnapshot();
      const included = new Set(cloud?.observed ?? []);
      // Edits committed during the network request remain outside the imported snapshot.
      const local = transactions.filter(transaction => !included.has(transaction.id)).flatMap(transaction => transaction.changes);
      const changes = [...(cloud?.snapshot.records ?? []), ...(cloud ? local.map(record => cloudRecord(record, cloud.scope)) : local)];
      const changedIds = new Set(changes.map(record => record.id));
      return [...(cloud ? [] : this.seeds.filter(record => !changedIds.has(record.id))), ...changes];
    }

    cloudSnapshot() {
      const raw = this.storage.getItem(CLOUD_KEY);
      if (raw === null) return null;
      const value = JSON.parse(raw);
      syncModel.validateSnapshot(value.snapshot);
      if (typeof value.scope !== 'string' || !Array.isArray(value.observed) || value.observed.some(id => typeof id !== 'string') ||
          value.snapshot.records.some(record => record.group === 'players')) throw new Error('Invalid local cloud library.');
      return value;
    }

    exportCloud(scope) {
      const transactions = this.transactions();
      const records = headsOf(this.records(transactions)).filter(record => record.value !== null).map(record => cloudRecord(record, scope));
      return { snapshot: { schema: syncModel.SCHEMA, records }, observed: transactions.map(transaction => transaction.id) };
    }

    importCloud(value) {
      syncModel.validateSnapshot(value.snapshot);
      this.storage.setItem(CLOUD_KEY, JSON.stringify(value));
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

    obsoleteTransactions(transactions) {
      const heads = new Set(headsOf(this.records(transactions)).map(record => record.version));
      return transactions.filter(transaction => transaction.changes.every(record => !heads.has(record.version)));
    }

    compact(transactions) {
      for (const transaction of this.obsoleteTransactions(transactions)) this.storage.removeItem(PREFIX + transaction.id);
    }

    select(record) {
      this.storage.setItem(SELECTION_KEY, JSON.stringify({ id: record.id, version: record.version }));
    }

    prepare(before, next) {
      const transactions = this.transactions();
      const present = new Set(this.records(transactions).map(record => record.version));
      const changes = GROUPS.flatMap(group => changedEntries(before, next, group));
      const id = this.identify();
      const records = changes.map((change, index) => this.makeRecord(change, { present, version: id + ':' + index }));
      const transaction = { id, changes: records };
      const selected = next.drafts[next.active];
      const changedIndex = changes.findIndex(change => change.entry === selected);
      const current = changedIndex === -1 ? selected : entryOf(records[changedIndex], new Set());
      return { transactions, transaction, current };
    }

    restoreEntries(state) {
      const { transactions, transaction, current } = this.prepare(this.read(), state);
      const { id, version } = current._record;
      const timestamp = this.clock();
      // Restored items need distinct ordering timestamps; UUID tie-breaking would shuffle them.
      const changes = transaction.changes.map((record, index) => record.value === null ? record : {
        ...record, createdAt: timestamp + index * (record.group === 'drafts' ? 1 : -1),
      });
      const restored = { ...transaction, changes };
      const obsolete = this.obsoleteTransactions([...transactions, restored]);
      return [
        { key: PREFIX + transaction.id, value: JSON.stringify(restored) },
        { key: SELECTION_KEY, value: JSON.stringify({ id, version }) },
        ...obsolete.map(entry => ({ key: PREFIX + entry.id, value: null })),
      ];
    }

    commit(before, next) {
      const { transactions, transaction, current } = this.prepare(before, next);
      const changed = transaction.changes.length > 0;
      if (changed) this.storage.setItem(PREFIX + transaction.id, JSON.stringify(transaction));
      this.select(current._record);
      if (changed) this.compact([...transactions, transaction]);
      const state = this.read(current);
      if (changed) this.committed?.();
      return state;
    }

    changed(event) {
      return event.storageArea === this.storage && (event.key === null || event.key === CLOUD_KEY ||
        event.key.startsWith(PREFIX) && event.newValue !== null);
    }
  }

  if (typeof module !== 'undefined') module.exports = { LibraryStore };
  else global.OsuLibraryStore = LibraryStore;
})(globalThis);
