(function (global) {
  'use strict';

  const STORAGE_KEY = 'osu-description-editor:translation-progress:v1';

  class TranslationSession {
    constructor({ storage, model, source, clock, lock }) {
      Object.assign(this, { storage, model, source, clock, lock });
      this.project = null;
      this.savedRaw = null;
      this.dirty = false;
      this.loaded = false;
    }

    load() {
      const raw = this.readRaw();
      const project = raw === null ? null : this.parse(raw);
      this.acceptBaseline(raw);
      this.project = project;
      this.dirty = false;
      return project;
    }

    parse(text) { return this.model.validate(JSON.parse(text)); }
    readRaw() { return this.storage.getItem(STORAGE_KEY); }
    acceptBaseline(raw) { this.savedRaw = raw; this.loaded = true; }

    stage(project) { this.project = project; this.dirty = true; }

    create({ language, seed }) {
      this.stage(this.model.create({ language, source: this.source, seed, now: this.clock() }));
    }

    select(key) {
      const project = this.model.adopt({ project: this.project, key, source: this.source });
      this.stage({ ...project, selectedKey: key, updatedAt: this.clock() });
    }

    edit(key, text) { this.stage(this.model.edit({ project: this.project, key, text, now: this.clock() })); }
    finish(key) { this.stage(this.model.finish({ project: this.project, key, source: this.source, now: this.clock() })); }
    status(key) { return this.model.status({ project: this.project, key, source: this.source }); }
    entries() {
      const project = this.project;
      const completed = new Set(project.completed);
      return [...new Set([...Object.keys(this.source), ...Object.keys(project.translations)])].map(key => ({ key,
        source: Object.hasOwn(this.source, key) ? this.source[key] : project.source[key],
        translation: Object.hasOwn(project.translations, key) ? project.translations[key] : '',
        status: this.model.status({ project, key, source: this.source, completed }) }));
    }
    summary() { return this.model.summary({ project: this.project, source: this.source }); }
    preview() { return this.model.preview({ project: this.project, source: this.source }); }
    catalog() { return this.model.catalog({ project: this.project, source: this.source }); }
    serialize() { return JSON.stringify(this.model.validate(this.project), null, 2) + '\n'; }

    async persist() {
      const project = this.project;
      await this.lock(() => {
        if (!this.loaded) throw new Error('Translation storage has not been read.');
        const current = this.storage.getItem(STORAGE_KEY);
        if (current !== this.savedRaw) {
          const error = new Error('Translation progress changed in another tab.');
          error.code = 'translation_storage_conflict';
          throw error;
        }
        const raw = JSON.stringify(project);
        this.storage.setItem(STORAGE_KEY, raw);
        this.savedRaw = raw;
        this.dirty = this.project !== project;
      });
    }

    changed(event) { return event.storageArea === this.storage && (event.key === STORAGE_KEY || event.key === null); }
  }

  global.OsuTranslationSession = TranslationSession;
})(globalThis);
