(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;
  const templateFields = typeof module !== 'undefined' ? require('./template-fields') : globalThis.OsuTemplateFields;

  const KEY = 'osu-description-editor:library:v1';
  const template = (name, text) => ({ name, text, blocks: null, panel: null });
  const blank = (name, text = '') => ({ ...template(name, text), history: [] });
  const snapshot = ({ text, blocks, panel }, name) => ({ name, text, blocks, panel });

  function readTemplate(filename, content) {
    if (!/\.txt$/i.test(filename)) throw l10n.error(() => (l10n.t("library.choose-a-txt-text-file")));
    const name = filename.replace(/\.txt$/i, '').trim();
    if (!name) throw l10n.error(() => (l10n.t("library.name-the-template-file-first")));
    const text = content.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    if (!text.trim()) throw l10n.error(() => (l10n.t("library.the-template-file-is-empty")));
    if (text.includes('\0')) throw l10n.error(() => (l10n.t("library.use-a-utf-8-plain-text")));
    return template(name, text);
  }

  function templateFilename(name) {
    const base = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
    if (!base) throw l10n.error(() => (l10n.t("library.rename-this-item-first-a-filename")));
    return base + '.txt';
  }

  function load(storage, oldKey) {
    const saved = storage.getItem(KEY);
    if (saved === null) return { drafts: [blank(l10n.t("library.first-draft"), storage.getItem(oldKey) ?? '')], active: 0, templates: [] };
    const state = JSON.parse(saved);
    const valid = entry => typeof entry?.name === 'string' && typeof entry.text === 'string' &&
      (entry.blocks === null || Array.isArray(entry.blocks)) && templateFields.validFields(entry.fields);
    if (!state?.drafts?.[state.active] || !state.drafts.every(draft => valid(draft) && draft.history.every(valid)) ||
        !state.templates.every(valid)) throw l10n.error(() => (l10n.t("library.invalid-draft-library-format-the-original")));
    return state;
  }

  function updateActive(state, patch) {
    const active = { ...state.drafts[state.active], ...patch };
    return { ...state, drafts: state.drafts.with(state.active, active) };
  }

  function record(state, label) {
    const draft = state.drafts[state.active];
    const entry = snapshot(draft, label + ' · ' + new Date().toLocaleString('zh-TW'));
    return updateActive(state, { history: [entry, ...draft.history] });
  }

  function remove(state, group, index) {
    const draft = state.drafts[state.active];
    const entries = group === 'history' ? draft.history : state[group];
    const rest = entries.filter((_, position) => index !== position);
    if (group === 'history') return updateActive(state, { history: rest });
    if (group === 'templates') return { ...state, templates: rest };
    if (!rest.length) return { ...state, active: 0, drafts: [blank(l10n.t("library.new-draft"))] };
    const active = index < state.active ? state.active - 1 : Math.min(state.active, rest.length - 1);
    return { ...state, active, drafts: rest };
  }

  function button(text, action) {
    const control = document.createElement('button');
    l10n.text(control, () => (text));
    control.className = 'btn btn--small btn--ghost';
    control.onclick = action;
    return control;
  }

  class Library {
    constructor({ storage, oldKey, createStore, dialog, actions, navigate, insert, label, download, edited, templates }) {
      this.dialog = dialog;
      this.actions = actions;
      this.navigate = navigate;
      this.insert = insert;
      this.download = download;
      this.edited = edited;
      this.templates = templates;
      this.status = dialog.querySelector('[role=status]');
      this.label = label;
      this.store = createStore(load(storage, oldKey));
      this.state = this.store.read();
      this.externalChange = false;
      this.reportedConflict = '';
      this.tab = 'drafts';
      this.bind();
      this.refresh();
    }

    get current() {
      return this.state.drafts[this.state.active];
    }

    bind() {
      this.dialog.querySelector('.dialog__close').onclick = () => this.dialog.close();
      for (const tab of this.dialog.querySelectorAll('[data-group]')) {
        tab.onclick = () => {
          this.tab = tab.dataset.group;
          this.refresh();
        };
      }
      this.dialog.querySelector('#libraryAdd').onclick = () => this.add();
      const file = this.dialog.querySelector('#templateFile');
      this.dialog.querySelector('#templateImport').onclick = () => file.click();
      file.onchange = () => {
        const [selected] = file.files;
        file.value = '';
        this.importTemplate(selected);
      };
      this.dialog.querySelector('#templateExport').onclick = () => this.exportTemplate(this.current);
      this.dialog.addEventListener('click', event => {
        if (event.target === this.dialog) this.dialog.close();
      });
    }

    commit(next) {
      try {
        this.state = this.store.commit(this.state, next);
      } catch (error) {
        this.storageError(error);
        return false;
      }
      this.externalChange = false;
      this.refresh();
      this.reportConflicts();
      this.edited(this.current);
      return true;
    }

    storageError(error) {
      l10n.text(this.label, () => (l10n.t("library.not-saved-value", [error.message])));
      this.label.classList.add('gen__help--error');
      if (this.dialog.open) this.message(this.label.textContent, true);
    }

    synchronize() {
      try {
        this.state = this.store.read(this.current);
      } catch (error) {
        this.storageError(error);
        return false;
      }
      this.externalChange = false;
      this.refresh();
      this.reportConflicts();
      return true;
    }

    changed(event) {
      if (!this.store.changed(event)) return;
      this.externalChange = true;
      this.showSyncStatus();
    }

    displayName(entry) {
      if (entry._record?.stale) return l10n.t("library.value-older-version-in-this-tab", [entry.name]);
      return entry.name + (entry._record?.conflict ? l10n.t("library.tab-conflict-version") : '');
    }

    showSyncStatus() {
      const stale = this.current._record.stale;
      const conflict = [...this.state.drafts, ...this.state.templates].some(entry => entry._record.conflict);
      const changed = this.externalChange || stale;
      l10n.text(this.label, () => (this.displayName(this.current) + (this.externalChange ? l10n.t("library.updated-in-another-tab") : '')));
      if (!this.dialog.open || !changed && !conflict) return;
      this.message(() => (changed ? l10n.t("library.another-tab-changed-the-library-your")
        : l10n.t("library.a-tab-conflict-was-detected-both")), true);
    }

    reportConflicts() {
      const entries = [...this.state.drafts, ...this.state.templates].filter(entry => entry._record.conflict);
      const signature = entries.map(entry => entry._record.id).sort().join('|');
      if (signature === this.reportedConflict) return;
      this.reportedConflict = signature;
      if (!signature) return;
      this.actions.notice(() => (l10n.t("library.tab-conflict-versions-kept")), () => (l10n.t("library.another-tab-changed-the-same-item")));
    }

    save(text) {
      if (text === this.current.text) return true;
      const next = this.current.blocks ? record(this.state, l10n.t("library.before-editing-block-source")) : this.state;
      return this.commit(updateActive(next, { text, blocks: null }));
    }

    saveBlocks(entry) {
      const panel = entry.blocks.find(block => block.type === 'panel')?.panel ?? this.current.panel;
      return this.commit(updateActive(this.state, { ...entry, panel }));
    }

    restoreEdit({ text, blocks, panel }) {
      return this.commit(updateActive(this.state, { text, blocks, panel }));
    }

    replace(entry, reason) {
      const previous = this.current.text || this.current.blocks ? record(this.state, reason) : this.state;
      const next = updateActive(previous, { text: entry.text, blocks: entry.blocks ?? null, panel: entry.panel ?? null });
      return this.switchTo(next);
    }

    switchTo(next) {
      if (!this.commit(next)) return false;
      this.dialog.close();
      this.navigate(this.current);
      return true;
    }

    refresh() {
      this.label.classList.remove('gen__help--error');
      this.showSyncStatus();
      if (!this.dialog.open) return;
      const entries = this.tab === 'history' ? this.current.history : this.state[this.tab];
      const titles = { drafts: l10n.t("library.new-draft-2"), templates: l10n.t("library.save-as-a-personal-template"), history: l10n.t("library.keep-current-version") };
      l10n.text(this.dialog.querySelector('#libraryAdd'), () => (({ drafts: l10n.t("library.new-draft-2"), templates: l10n.t("library.save-as-a-personal-template"), history: l10n.t("library.keep-current-version") })[this.tab]));
      this.showTemplateFiles(this.tab === 'templates');
      for (const item of this.dialog.querySelectorAll('[data-group]')) {
        item.setAttribute('aria-pressed', String(this.tab === item.dataset.group));
      }
      const rows = entries.map((entry, index) => this.row(entry, index));
      const empty = this.tab === 'templates' ? l10n.t("library.no-templates-yet-click-save-as") : l10n.t("library.no-items-yet");
      this.dialog.querySelector('#libraryList').replaceChildren(...(rows.length ? rows : [empty]));
      this.showSyncStatus();
    }

    message(text, error = false) {
      l10n.text(this.status, () => (text));
      this.status.classList.toggle('gen__help--error', error);
    }

    showTemplateFiles(visible) {
      for (const id of ['templateFiles', 'templateHelp', 'templateDraft', 'templateExport']) {
        this.dialog.querySelector('#' + id).hidden = !visible;
      }
      this.dialog.querySelector('#libraryHelp').hidden = visible;
      l10n.text(this.dialog.querySelector('#templateDraft'), () => (l10n.t("library.current-draft-value", [this.current.name])));
      this.dialog.querySelector('#templateExport').disabled = !this.current.text.trim();
      this.message(() => (visible ? '' : l10n.t("library.editing-value", [this.current.name])));
    }

    async importTemplate(file) {
      if (!file) return;
      try {
        const entry = readTemplate(file.name, await file.text());
        if (this.saveTemplate(entry)) this.message(() => (l10n.t("library.imported-value", [entry.name])));
      } catch (error) {
        this.message(() => (l10n.t("library.unable-to-import-value", [error.message])), true);
      }
    }

    exportTemplate(entry) {
      try {
        this.download(templateFilename(entry.name), entry.text, 'text/plain');
      } catch (error) {
        this.message(() => (l10n.t("library.unable-to-export-value", [error.message])), true);
      }
    }

    saveTemplate(entry) {
      return this.commit({ ...this.state, templates: [entry, ...this.state.templates] });
    }

    createDraft(name, entry = {}, previousPanel = this.current.panel) {
      const previous = updateActive(this.state, { panel: previousPanel });
      const drafts = [...previous.drafts, { ...blank(name), ...entry }];
      return this.switchTo({ ...this.state, drafts, active: drafts.length - 1 });
    }

    async add() {
      const draft = this.current;
      if (this.tab === 'history') return this.commit(record(this.state, l10n.t("library.manual-snapshot")));
      if (this.tab === 'templates') {
        const entry = await this.templates.edit(snapshot(draft, draft.name));
        if (entry) this.saveTemplate(entry);
        return;
      }
      const name = await this.actions.requestName({
        get title() { return l10n.t("library.new-draft-3"); },
        get label() { return l10n.t("library.draft-name"); },
        get action() { return l10n.t("library.create-draft"); },
      });
      if (!name) return;
      this.createDraft(name);
    }

    async editTemplate(entry) {
      const updated = await this.templates.edit(entry);
      if (!updated) return;
      const index = this.findEntry(entry, 'templates');
      if (index === -1) return this.actions.notice(() => l10n.t("library.item-updated"),
        () => l10n.t("library.this-item-has-changed-select-the"));
      this.commit({ ...this.state, templates: this.state.templates.with(index, updated) });
    }

    async insertTemplate(entry) {
      const filled = await this.templates.fill(entry, () => l10n.t("app.insert"));
      if (!filled) return;
      this.dialog.close();
      this.insert(filled);
    }

    findEntry(entry, group) {
      const entries = group === 'history' ? this.current.history : this.state[group];
      return entries.findIndex(candidate => group === 'history'
        ? JSON.stringify(candidate) === JSON.stringify(entry) : candidate._record.version === entry._record.version);
    }

    async rename(entry) {
      const group = this.tab;
      const label = group === 'drafts' ? l10n.t("library.draft-name") : l10n.t("library.template-name");
      const name = await this.actions.requestName({ title: () => (l10n.t("library.change-value", [(group === 'drafts' ? l10n.t("library.draft-name") : l10n.t("library.template-name"))])), label, value: entry.name, action: () => (l10n.t("library.save")) });
      if (!name) return;
      const index = this.findEntry(entry, group);
      if (index === -1) return this.actions.notice(() => (l10n.t("library.item-updated")), () => (l10n.t("library.this-item-has-changed-select-the")));
      const updated = this.state[group].with(index, { ...entry, name });
      this.commit({ ...this.state, [group]: updated });
    }

    async use(entry, index) {
      if (this.tab === 'drafts') return this.switchTo({ ...this.state, active: index });
      const history = this.tab === 'history';
      const action = history ? l10n.t("library.restore-version") : l10n.t("library.apply-template");
      const filled = history ? entry : await this.templates.fill(entry, () => l10n.t("library.apply-template"));
      if (!filled) return;
      if (this.current.text || this.current.blocks?.length) {
        const accepted = await this.actions.ask({
          title: action, action,
          message: () => (l10n.t("library.replace-the-current-draft-with-value", [entry.name])),
        });
        if (!accepted) return;
      }
      this.replace(filled, history ? l10n.t("library.before-restoring") : l10n.t("library.before-applying-template"));
    }

    async delete(entry) {
      const group = this.tab;
      const kind = { drafts: l10n.t("library.drafts"), templates: l10n.t("library.personal-templates"), history: l10n.t("library.version-history") }[group];
      const detail = group === 'drafts' ? l10n.t("library.all-version-history-for-this-draft") : '';
      const accepted = await this.actions.ask({
        title: () => (l10n.t("library.delete-value", [({ drafts: l10n.t("library.drafts"), templates: l10n.t("library.personal-templates"), history: l10n.t("library.version-history") }[group])])), action: () => (l10n.t("library.delete")), danger: true,
        message: () => (l10n.t("library.delete-value-valuethis-cannot-be-undone", [entry.name, (group === 'drafts' ? l10n.t("library.all-version-history-for-this-draft") : '')])),
      });
      if (!accepted) return;
      const index = this.findEntry(entry, group);
      if (index === -1) return this.actions.notice(() => (l10n.t("library.item-updated")), () => (l10n.t("library.this-item-has-changed-select-the-2")));
      const next = remove(this.state, group, index);
      if (group === 'drafts' && index === this.state.active) this.switchTo(next);
      else this.commit(next);
    }

    row(entry, index) {
      const current = this.tab === 'drafts' && this.state.active === index;
      const row = document.createElement('div');
      row.className = 'library-row';
      const title = button((current ? '● ' : '') + this.displayName(entry), () => this.use(entry, index));
      l10n.attr(title, "title", () => (entry.text));
      const size = document.createElement('span');
      l10n.text(size, () => (l10n.t("library.value-characters", [entry.text.length])));
      row.append(title, size);
      if (this.tab === 'templates') {
        row.classList.add('template-row');
        const count = templateFields.fieldsOf(entry).length;
        if (count) {
          size.classList.add('template-field-count');
          l10n.text(size, () => l10n.t('template-fields.count', [count]));
        }
        const exportButton = button(() => (l10n.t("library.export")), () => this.exportTemplate(entry));
        exportButton.disabled = !entry.text.trim();
        row.append(button(() => l10n.t('template-fields.settings'), () => this.editTemplate(entry)),
          button(() => l10n.t("app.insert"), () => this.insertTemplate(entry)), exportButton);
      }
      if (this.tab !== 'history') row.append(button(() => (l10n.t("library.rename")), () => this.rename(entry)));
      const action = { drafts: l10n.t("library.open"), templates: l10n.t("library.apply"), history: l10n.t("library.restore") }[this.tab];
      row.append(button(action, () => this.use(entry, index)), button(() => (l10n.t("library.delete")), () => this.delete(entry)));
      return row;
    }
  }

  if (typeof module !== 'undefined') module.exports = { load, updateActive, record, remove, readTemplate, templateFilename };
  else global.OsuLibrary = Library;
})(globalThis);
