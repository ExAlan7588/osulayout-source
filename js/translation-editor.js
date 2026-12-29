(function (global) {
  'use strict';

  const SAVE_DELAY_MS = 400;

  class TranslationEditor {
    constructor({ document, localization, session, actions, download, environment }) {
      Object.assign(this, { document, l10n: localization, session, actions, download, environment });
      this.get = id => document.getElementById(id);
      this.active = false;
      this.projectDialog = this.get('translationProjectDialog');
      this.entryDialog = this.get('translationEntryDialog');
    }

    bind({ browser, languagePicker }) {
      this.browser = browser;
      this.languagePicker = languagePicker;
      this.click('translationEditorStart', () => this.openProject());
      this.click('translationEditorProject', () => this.openProject());
      this.click('translationProjectResume', () => this.resume());
      this.click('translationProjectReload', () => this.reload());
      this.click('translationEditorSave', () => this.saveProgress());
      this.click('translationEditorBrowse', () => this.browser.open());
      this.click('translationEditorExit', () => this.exit());
      this.click('translationEditorCatalog', () => this.exportCatalog());
      for (const id of ['translationEditorExport', 'translationEntryExport']) this.click(id, () => this.exportProgress());
      for (const id of ['translationEditorImport', 'translationProjectImport']) this.get(id).onclick = () => this.get('translationProgressFile').click();
      this.get('translationProjectClose').onclick = () => this.projectDialog.close();
      this.get('translationEntryClose').onclick = () => this.entryDialog.close();
      this.get('translationEntryKeys').onchange = () => this.perform(() => this.selectEntry(this.get('translationEntryKeys').value));
      this.get('translationEntryText').oninput = () => this.perform(() => this.input());
      this.get('translationEntryUseReference').onclick = () => this.perform(() => this.useReference());
      this.get('translationEditorPreview').onchange = () => this.perform(() => this.updatePreview());
      this.get('translationProjectForm').onsubmit = event => { event.preventDefault(); this.perform(() => this.create()); };
      this.get('translationEntryForm').onsubmit = event => { event.preventDefault(); this.perform(() => this.finish()); };
      this.get('translationProgressFile').onchange = () => {
        const [file] = this.get('translationProgressFile').files;
        this.get('translationProgressFile').value = '';
        if (file) this.perform(() => this.importProgress(file));
      };
      this.entryDialog.addEventListener('close', () => { if (this.browser.dialog.open) this.browser.render(); });
      this.bindStorage();
      this.l10n.onChange(() => this.refresh());
    }

    bindStorage() {
      this.environment.addEventListener('beforeunload', event => {
        if (!this.session.dirty) return;
        event.preventDefault();
        event.returnValue = '';
      });
      this.document.addEventListener('visibilitychange', () => {
        if (this.document.hidden && this.session.dirty && !this.saveError) this.perform(() => this.saveProgress());
      });
      this.environment.addEventListener('storage', event => {
        if (!this.session.project || !this.session.changed(event)) return;
        this.environment.clearTimeout(this.timer);
        const error = new Error('Translation progress changed in another tab.');
        error.code = 'translation_storage_conflict';
        this.report(error, true);
      });
    }

    click(id, action) { this.get(id).onclick = () => this.perform(action); }
    t(key, params = []) { return this.l10n.t('translation-editor.' + key, params); }
    text(id, key, params = []) { this.l10n.text(this.get(id), () => this.t(key, params)); }

    async perform(action) {
      for (const node of this.document.querySelectorAll('[data-translation-error]')) node.hidden = true;
      try { await action(); } catch (error) { this.report(error, this.saveError === error); }
    }

    errorText(error) {
      if (error.code === 'invalid_translation_progress' && error.field === 'target.osuProfileUrl') return this.t('osu-profile-invalid');
      if (error.code === 'invalid_translation_progress') return this.t('invalid-field', [error.field]);
      if (error.code === 'translation_storage_conflict') return this.t('storage-conflict');
      if (error.code === 'translation_incomplete') return this.t('incomplete', [error.remaining]);
      if (error instanceof SyntaxError || error.code === 'translation_invalid_json') return this.t('invalid-json');
      return this.t('error', [error.message]);
    }

    storageErrorText(error) {
      const dataError = ['translation_storage_conflict', 'invalid_translation_progress'].includes(error.code) || error instanceof SyntaxError;
      return dataError ? this.errorText(error) : this.t('save-error', [error.message]);
    }

    report(error, storage = false) {
      if (storage) this.saveError = error;
      for (const node of this.document.querySelectorAll('[data-translation-error]')) {
        this.l10n.text(node, () => storage ? this.storageErrorText(error) : this.errorText(error));
        node.hidden = false;
      }
      this.renderSaveStatus();
    }

    requireProject() { if (!this.session.project) throw this.l10n.error(() => this.t('no-project')); }

    openProject() {
      this.get('translationDialog').close();
      this.projectDialog.showModal();
      if (!this.session.loaded) this.loadStored();
      this.projectInfo();
      this.seedOption();
      if (this.saveError) this.report(this.saveError, true);
    }

    loadStored() {
      try { const project = this.session.load(); this.saveError = null; return project; }
      catch (error) { this.saveError = error; throw error; }
    }

    projectInfo() {
      const project = this.session.project;
      this.get('translationProjectResume').hidden = project === null;
      if (!project) { this.get('translationProjectResumeInfo').textContent = ''; return; }
      const counts = this.session.summary();
      this.l10n.text(this.get('translationProjectResumeInfo'), () => this.t('project-info', [project.target.name, project.target.code, counts.complete, counts.total]) +
        '\n' + this.t('source-changes', [counts.changed, counts.new, counts.removed]));
    }

    seedOption() {
      const code = this.get('translationProjectCode').value.trim();
      this.get('translationProjectSeed').disabled = !Object.hasOwn(this.l10n.catalogs, code);
      if (this.get('translationProjectSeed').disabled) this.get('translationProjectSeed').checked = false;
    }

    async replacementBaseline() {
      this.environment.clearTimeout(this.timer);
      if (this.saving) await this.saving;
      if (this.session.dirty && !this.saveError) await this.saveProgress();
      return this.session.readRaw();
    }

    async create() {
      if (!this.get('translationProjectForm').reportValidity()) return;
      const language = { ...this.languagePicker.value(), author: this.get('translationProjectAuthor').value.trim(),
        osuProfileUrl: this.session.model.profileUrl(this.get('translationProjectOsuProfile').value) };
      const baseline = await this.replacementBaseline();
      if (this.session.project || baseline !== null) {
        const accepted = await this.actions.ask({ title: () => this.t('new-project'), message: () => this.t('create-confirm'), action: () => this.t('create'), danger: true });
        if (!accepted) return;
      }
      const seed = this.get('translationProjectSeed').checked ? this.l10n.catalogs[language.code] : {};
      this.environment.clearTimeout(this.timer);
      this.session.create({ language, seed });
      this.session.acceptBaseline(baseline);
      this.saveError = null;
      this.activate();
      await this.saveProgress();
    }

    resume() {
      this.requireProject();
      this.activate();
      this.resumeEntry();
    }

    resumeEntry() {
      const key = this.session.project.selectedKey;
      if (key) this.presentEntry({ references: [{ key, property: 'textContent' }], context: '', node: null });
    }

    activate() {
      this.active = true;
      this.projectDialog.close();
      this.get('translationEditorPreview').checked = false;
      this.document.documentElement.dataset.translationMode = 'active';
      this.refresh();
      this.updatePreview();
    }

    async reload() {
      if (this.session.dirty && !await this.actions.ask({ title: () => this.t('reload-browser'), message: () => this.t('reload-confirm'), action: () => this.t('reload-browser'), danger: true })) return;
      this.environment.clearTimeout(this.timer);
      if (this.saving) await this.saving;
      this.loadStored();
      if (!this.session.project) this.deactivate();
      this.projectInfo();
      this.refresh();
      this.updatePreview();
    }

    async exit() {
      this.environment.clearTimeout(this.timer);
      if (this.session.dirty && !this.saveError) {
        try { await this.saveProgress(); } catch (error) { this.report(error, true); }
      }
      if (this.session.dirty && !await this.actions.ask({ title: () => this.t('exit'), message: () => this.t('exit-unsaved'), action: () => this.t('exit'), danger: true })) return;
      this.deactivate();
    }

    deactivate() {
      this.active = false;
      this.entryDialog.close();
      this.browser.dialog.close();
      this.get('translationContextMenu').close();
      delete this.document.documentElement.dataset.translationMode;
      this.get('translationEditorBar').hidden = true;
      this.l10n.previewMessages({});
    }

    refresh() {
      this.get('translationEditorBar').hidden = !this.active;
      if (!this.session.project) return;
      const counts = this.session.summary();
      const { name, code } = this.session.project.target;
      this.text('translationEditorIdentity', 'identity', [name, code]);
      this.text('translationEditorProgress', 'progress', [counts.complete, counts.total, counts.total - counts.complete]);
      this.renderSaveStatus();
      if (this.projectDialog.open) this.projectInfo();
    }

    renderSaveStatus() {
      if (!this.session.project) return;
      const node = this.get('translationEditorSaveStatus');
      node.classList.toggle('translation-editor-error', Boolean(this.saveError));
      this.l10n.text(node, () => {
        if (this.saving) return this.t('saving');
        if (this.saveError) return this.storageErrorText(this.saveError);
        return this.t(this.session.dirty ? 'pending' : 'saved');
      });
    }

    queueSave() {
      this.environment.clearTimeout(this.timer);
      this.refresh();
      if (this.saveError) return;
      this.timer = this.environment.setTimeout(() => this.perform(() => this.saveProgress()), SAVE_DELAY_MS);
    }

    async saveProgress() {
      this.requireProject();
      this.environment.clearTimeout(this.timer);
      const promise = this.session.persist();
      this.saving = promise;
      this.renderSaveStatus();
      try { await promise; this.saveError = null; } catch (error) { this.saveError = error; throw error; }
      finally { if (this.saving === promise) this.saving = null; this.renderSaveStatus(); }
    }

    openEntry(selection) { return this.perform(() => this.presentEntry(selection)); }

    presentEntry(selection) {
      this.requireProject();
      this.selection = selection;
      const keys = [...new Set(selection.references.map(reference => reference.key))];
      const options = keys.map(key => {
        const option = this.document.createElement('option');
        option.value = key;
        const properties = [...new Set(selection.references.filter(reference => reference.key === key).map(reference => reference.property))];
        const source = Object.hasOwn(this.session.source, key) ? this.session.source[key] : this.session.project.source[key];
        option.textContent = properties.map(property => this.t('field-' + property)).join(' / ') + ' · ' + source;
        return option;
      });
      this.get('translationEntryKeys').replaceChildren(...options);
      const key = keys.includes(this.session.project.selectedKey) ? this.session.project.selectedKey : keys[0];
      this.selectEntry(key);
      this.entryDialog.showModal();
      this.get('translationEntryText').focus();
    }

    selectEntry(key) {
      this.session.select(key);
      this.key = key;
      this.get('translationEntryKeys').value = key;
      this.get('translationEntryContextBox').hidden = !this.selection.context;
      this.get('translationEntryContext').textContent = this.selection.context;
      const project = this.session.project;
      const current = Object.hasOwn(this.session.source, key);
      const source = current ? this.session.source[key] : project.source[key];
      this.get('translationEntrySource').textContent = source;
      this.get('translationEntryPreviousBox').hidden = !current || project.source[key] === source;
      this.get('translationEntryPrevious').textContent = project.source[key];
      const reference = Object.hasOwn(this.l10n.catalogs.en, key);
      this.get('translationEntryReference').textContent = reference ? this.l10n.catalogs.en[key] : this.t('no-reference');
      this.get('translationEntryUseReference').disabled = !current || !reference;
      this.get('translationEntryText').value = Object.hasOwn(project.translations, key) ? project.translations[key] : '';
      this.get('translationEntryText').disabled = !current;
      this.validateEntry();
      this.queueSave();
    }

    input() {
      const completed = this.session.status(this.key) === 'complete';
      this.session.edit(this.key, this.get('translationEntryText').value);
      this.validateEntry();
      if (completed) this.updatePreview();
      this.queueSave();
    }

    validateEntry() {
      const current = Object.hasOwn(this.session.source, this.key);
      const text = this.get('translationEntryText').value;
      const source = current ? this.session.source[this.key] : this.session.project.source[this.key];
      const valid = current && this.session.model.validText(source, text);
      this.get('translationEntryFinish').disabled = !valid;
      this.text('translationEntryState', 'state-' + this.session.status(this.key));
      if (!current) { this.text('translationEntryValidation', 'state-removed'); return; }
      if (!text.trim()) { this.text('translationEntryValidation', 'validation-empty'); return; }
      if (valid) { this.text('translationEntryValidation', 'validation-valid'); return; }
      const original = this.session.model.tokens(source) || this.t('no-placeholders');
      const translated = this.session.model.tokens(text) || this.t('no-placeholders');
      this.text('translationEntryValidation', 'validation-invalid', [original, translated]);
    }

    useReference() { this.get('translationEntryText').value = this.l10n.catalogs.en[this.key]; this.input(); }

    async finish() {
      this.session.finish(this.key);
      this.validateEntry();
      this.refresh();
      this.updatePreview();
      await this.saveProgress();
    }

    updatePreview() { this.l10n.previewMessages(this.active && this.get('translationEditorPreview').checked ? this.session.preview() : {}); }

    async importProgress(file) {
      let text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()); } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        error.code = 'translation_invalid_json';
        throw error;
      }
      const project = this.session.parse(text);
      const counts = this.session.model.summary({ project, source: this.session.source });
      const params = [project.target.name, project.target.code, counts.complete, counts.total];
      const baseline = await this.replacementBaseline();
      if (!await this.actions.ask({ title: () => this.t('import-progress'), message: () => this.t('import-confirm', params), action: () => this.t('import-progress'), danger: true })) return;
      this.environment.clearTimeout(this.timer);
      this.session.stage(project);
      this.session.acceptBaseline(baseline);
      this.saveError = null;
      this.activate();
      this.resumeEntry();
      await this.saveProgress();
    }

    async exportProgress() {
      this.requireProject();
      const filename = this.session.project.target.code + '-translation-progress.json';
      this.download({ filename, text: this.session.serialize() });
      await this.actions.notice(() => this.t('export-progress'), () => this.t('progress-exported', [filename]));
    }

    async exportCatalog() {
      this.requireProject();
      const catalog = this.session.catalog();
      if (!await this.actions.ask({ title: () => this.t('export-catalog'), message: () => this.t('catalog-export-confirm'), action: () => this.t('export-catalog') })) return;
      const filename = this.session.project.target.code + '.json';
      this.download({ filename, text: JSON.stringify(catalog, null, 2) + '\n' });
      await this.actions.notice(() => this.t('export-catalog'), () => this.t('catalog-exported', [filename]));
    }
  }

  global.OsuTranslationEditor = TranslationEditor;
})(globalThis);
