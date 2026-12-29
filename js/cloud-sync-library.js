(function (global) {
  'use strict';

  const model = global.OsuCloudSyncModel;
  const PLAYER_KEY = 'osu-description-editor:players:v1';
  const PLAYER_RECORD_KEY = 'osu-description-editor:cloud:players:v1';
  const SCOPE_KEY = 'osu-description-editor:cloud:device:v1';
  const contentEmpty = record => record.group === 'drafts' && !record.value.text &&
    !record.value.blocks?.length && !record.value.history.length && record.value.panel == null;

  class CloudSyncLibrary {
    constructor({ library, storage, identify, clock, save, localization, playersChanged }) {
      Object.assign(this, { library, storage, identify, clock, save, localization, playersChanged });
      const saved = storage.getItem(SCOPE_KEY);
      this.scope = saved ?? identify();
      if (saved === null) storage.setItem(SCOPE_KEY, this.scope);
    }

    players() {
      const players = model.validatePlayers(JSON.parse(this.storage.getItem(PLAYER_KEY) ?? '[]'));
      const raw = this.storage.getItem(PLAYER_RECORD_KEY);
      const previous = raw === null ? null : JSON.parse(raw);
      if (previous !== null) {
        model.validateRecord(previous);
        if (previous.group !== 'players') throw new Error('Invalid local cloud player record.');
      }
      if (previous && model.same(previous.value, players)) return previous;
      if (!previous && !players.length) return null;
      const record = { group: 'players', id: 'players', version: this.identify(), createdAt: this.clock(),
        parents: previous ? [previous.version, ...previous.parents] : [], value: players };
      this.storage.setItem(PLAYER_RECORD_KEY, JSON.stringify(record));
      return record;
    }

    capture({ remote, first }) {
      if (!this.save()) throw new Error(this.localization.t('cloud.local-save-failed'));
      const exported = this.library.store.exportCloud(this.scope);
      const skipBlank = first && remote.records.some(record => record.group === 'drafts') && this.pristineOnly(exported.snapshot);
      const records = skipBlank ? [] : exported.snapshot.records;
      const players = this.players();
      return { observed: exported.observed, playerVersion: players?.version ?? null,
        snapshot: { schema: model.SCHEMA, records: [...records, ...(players ? [players] : [])] } };
    }

    pristineOnly(snapshot) {
      if (snapshot.records.length !== 1) return false;
      const [record] = snapshot.records;
      return contentEmpty(record) && record.version.startsWith(this.scope + ':legacy:drafts:') &&
        record.value.name === this.localization.t('library.first-draft');
    }

    current() {
      const draft = this.library.current;
      const qualify = value => value.startsWith('legacy:') ? this.scope + ':' + value : value;
      return { ...draft, _record: { ...draft._record, id: qualify(draft._record.id),
        version: qualify(draft._record.version), parents: draft._record.parents.map(qualify) } };
    }

    blank() {
      return { group: 'drafts', id: this.identify(), version: this.identify(), createdAt: this.clock(), parents: [],
        value: { name: this.localization.t('library.new-draft'), text: '', blocks: null, panel: null, history: [] } };
    }

    apply({ snapshot, observed, playerVersion }) {
      model.validateSnapshot(snapshot);
      if (!this.save()) throw new Error(this.localization.t('cloud.local-save-failed'));
      const variants = model.playerVariants(snapshot);
      if (variants.length > 1) throw new Error(this.localization.t('cloud.players-conflict'));
      const records = snapshot.records.filter(record => record.group !== 'players');
      this.applyLibrary({ records, observed });
      if ((this.players()?.version ?? null) === playerVersion) this.applyPlayers(variants[0] ?? null);
    }

    applyLibrary({ records, observed }) {
      const libraryRecords = records.some(record => record.group === 'drafts') ? records : [...records, this.blank()];
      const current = this.current();
      const fresh = !current.text && !current.blocks?.length && !current.history.length && current.panel == null;
      this.library.store.importCloud({ snapshot: { schema: model.SCHEMA, records: libraryRecords }, observed, scope: this.scope });
      const retained = libraryRecords.some(record => record.version === current._record.version);
      this.library.state = this.library.store.read(fresh && !retained ? undefined : current);
      this.library.store.select(this.library.current._record);
      this.library.externalChange = !retained && !fresh;
      this.library.refresh();
      if (fresh && !retained) this.library.navigate(this.library.current);
    }

    applyPlayers(record) {
      const value = record?.value ?? [];
      const previous = this.storage.getItem(PLAYER_KEY);
      this.storage.setItem(PLAYER_KEY, JSON.stringify(value));
      if (record === null) this.storage.removeItem(PLAYER_RECORD_KEY);
      else this.storage.setItem(PLAYER_RECORD_KEY, JSON.stringify(record));
      if (previous !== JSON.stringify(value)) this.playersChanged();
    }
  }

  global.OsuCloudSyncLibrary = CloudSyncLibrary;
})(window);
