(function (global) {
  'use strict';

  const FORMAT = 'osu-layout-backup';
  const VERSION = 1;
  const JSON_INDENT = 2;
  const KEYS = Object.freeze({
    players: 'osu-description-editor:players:v1',
    materials: 'osu-description-editor:materials:v1',
    language: 'osu-description-editor:language:v1',
    previewMode: 'osu-description-editor:preview-mode:v2',
    preferences: 'osu-description-editor:preferences:v1',
  });
  const cleanEntry = ({ _record, ...entry }) => entry;
  const cleanLibrary = state => ({
    active: state.active, templates: state.templates.map(cleanEntry),
    drafts: state.drafts.map(draft => ({ ...cleanEntry(draft), history: draft.history.map(cleanEntry) })),
  });
  const write = (storage, { key, value }) => value === null ? storage.removeItem(key) : storage.setItem(key, value);
  const growth = entry => (entry.previous?.length ?? 0) - (entry.value?.length ?? 0);

  function rollback(storage, entries) {
    const errors = [];
    // Free space before restoring larger values, including when the write failed at the quota.
    const ordered = entries.toSorted((first, second) => growth(first) - growth(second));
    for (const entry of ordered) {
      try {
        write(storage, { key: entry.key, value: entry.previous });
      } catch (error) {
        errors.push(error);
      }
    }
    return errors;
  }

  class Backup {
    constructor({ storage, store, schema, clock, l10n }) {
      Object.assign(this, { storage, store, schema, clock, l10n });
    }

    create(state) {
      const readList = key => JSON.parse(this.storage.getItem(key) ?? '[]');
      return this.schema.validate({
        format: FORMAT, version: VERSION, createdAt: this.clock().toISOString(),
        data: {
          library: cleanLibrary(state), players: readList(KEYS.players), materials: readList(KEYS.materials),
          settings: {
            language: this.storage.getItem(KEYS.language), previewMode: this.storage.getItem(KEYS.previewMode),
            preferences: JSON.parse(this.storage.getItem(KEYS.preferences) ?? 'null'),
          },
        },
      });
    }

    parse(text) {
      const parsed = JSON.parse(text.replace(/^\uFEFF/, ''));
      return this.schema.validate(parsed);
    }

    serialize(backup) {
      return JSON.stringify(backup, null, JSON_INDENT);
    }

    filename(backup) {
      return 'osu-layout-backup-' + backup.createdAt.replace(/[:.]/g, '-') + '.json';
    }

    restore(backup) {
      const { data } = this.schema.validate(backup);
      const library = cleanLibrary(data.library);
      const entries = [
        ...this.store.restoreEntries(library),
        { key: KEYS.players, value: JSON.stringify(data.players) },
        { key: KEYS.materials, value: JSON.stringify(data.materials) },
        ...['language', 'previewMode'].map(name => ({ key: KEYS[name], value: data.settings[name] })),
        ...this.preferenceEntries(data.settings),
      ];
      this.commit(entries);
    }

    preferenceEntries(settings) {
      if (!Object.hasOwn(settings, 'preferences')) return [];
      const value = settings.preferences === null ? null : JSON.stringify(settings.preferences);
      return [{ key: KEYS.preferences, value }];
    }

    commit(entries) {
      const changes = entries.map(entry => ({ ...entry, previous: this.storage.getItem(entry.key) }));
      const applied = [];
      try {
        for (const entry of changes) {
          write(this.storage, entry);
          applied.push(entry);
        }
      } catch (error) {
        const errors = rollback(this.storage, applied);
        if (errors.length) {
          const details = [error.message, errors.map(failure => failure.message).join('; ')];
          throw new AggregateError([error, ...errors], this.l10n.t('backup.rollback-failed', details));
        }
        throw this.l10n.error(() => this.l10n.t('backup.write-failed', [error.message]), { cause: error });
      }
    }
  }

  global.OsuBackup = Object.freeze({ Backup, FORMAT, VERSION });
})(globalThis);
