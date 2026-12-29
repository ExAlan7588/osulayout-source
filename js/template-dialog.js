(function (global) {
  'use strict';

  class TemplateDialog {
    constructor({ dialog, fields, localization, compile }) {
      Object.assign(this, { dialog, fields, l10n: localization, compile });
      this.get = id => dialog.querySelector('#' + id);
      this.get('templateFieldCancel').onclick = dialog.querySelector('.dialog__close').onclick =
        () => dialog.close('');
      this.get('templateDefineField').onclick = () => this.defineField();
      this.get('templateFieldSource').onselect = () => this.selectSource();
      this.get('templateFieldForm').onsubmit = event => this.submit(event);
      for (const button of dialog.querySelectorAll('[data-template-field]')) {
        button.onclick = () => {
          this.get('templateFieldName').value = this.l10n.t(button.dataset.templateField);
          this.get('templateFieldOriginal').focus();
        };
      }
    }

    edit(entry) { return this.open(entry, 'edit'); }

    fill(entry, action) {
      if (!this.fields.fieldsOf(entry).length) return Promise.resolve(entry);
      return this.open(entry, 'fill', action);
    }

    open(entry, mode, action) {
      this.entry = { ...entry, fields: this.fields.fieldsOf(entry) };
      this.mode = mode;
      this.result = null;
      this.dialog.returnValue = '';
      this.get('templateEntryName').value = entry.name;
      this.get('templateEntryName').required = mode === 'edit';
      this.get('templateFieldName').value = '';
      this.get('templateFieldOriginal').value = '';
      for (const node of this.dialog.querySelectorAll('[data-template-edit]')) node.hidden = mode !== 'edit';
      this.get('templateFillHelp').hidden = mode !== 'fill';
      this.l10n.text(this.get('templateFieldsTitle'), () => this.l10n.t(
        mode === 'edit' ? 'template-fields.edit-title' : 'template-fields.fill-title', [entry.name]));
      this.l10n.text(this.get('templateFieldAccept'), () => mode === 'edit'
        ? this.l10n.t('library.save-template') : this.l10n.resolve(action));
      this.message('');
      this.renderFields();
      this.dialog.showModal();
      const focus = mode === 'edit' ? this.get('templateEntryName')
        : this.get('templateFieldValues').querySelector('textarea');
      focus.focus();
      return new Promise(resolve => this.dialog.addEventListener('close', () =>
        resolve(this.dialog.returnValue === 'accept' ? this.result : null), { once: true }));
    }

    message(text) {
      this.l10n.text(this.get('templateFieldError'), () => text);
      this.get('templateFieldError').hidden = !text;
    }

    selectSource() {
      if (this.mode !== 'edit') return;
      const source = this.get('templateFieldSource');
      const selected = source.value.slice(source.selectionStart, source.selectionEnd);
      if (selected) this.get('templateFieldOriginal').value = selected;
    }

    defineField() {
      const name = this.get('templateFieldName').value.trim();
      const original = this.get('templateFieldOriginal').value;
      if (!this.fields.validName(name) || !original.trim()) {
        return this.message(() => this.l10n.t('template-fields.invalid-definition'));
      }
      const entry = this.fields.define(this.withDefaults(), { name, original });
      if (!entry) return this.message(() => this.l10n.t('template-fields.not-found'));
      this.entry = entry;
      this.get('templateFieldOriginal').value = '';
      this.message('');
      this.renderFields();
    }

    values() {
      return Object.fromEntries([...this.get('templateFieldValues').querySelectorAll('textarea')]
        .map(input => [input.dataset.field, input.value]));
    }

    withDefaults() {
      const values = this.values();
      return { ...this.entry, fields: this.entry.fields.map(field =>
        ({ ...field, defaultValue: values[field.name] })) };
    }

    fieldRow(field) {
      const row = this.get('templateFieldRow').content.firstElementChild.cloneNode(true);
      const label = row.querySelector('label');
      const name = row.querySelector('strong');
      name.textContent = field.name;
      row.querySelector('code').textContent = this.fields.token(field.name);
      const input = row.querySelector('textarea');
      input.dataset.field = field.name;
      input.value = field.defaultValue;
      this.l10n.text(label.querySelector('span'), () => this.l10n.t(
        this.mode === 'edit' ? 'template-fields.default-value' : 'template-fields.value'));
      this.l10n.attr(input, 'aria-label', () => field.name + ' · ' + this.l10n.t(
        this.mode === 'edit' ? 'template-fields.default-value' : 'template-fields.value'));
      input.oninput = () => this.updatePreview();
      const remove = row.querySelector('button');
      remove.hidden = this.mode !== 'edit';
      this.l10n.text(remove, () => this.l10n.t('template-fields.remove'));
      this.l10n.attr(remove, 'aria-label', () => this.l10n.t('template-fields.remove-named', [field.name]));
      remove.onclick = () => {
        this.entry = this.fields.remove(this.withDefaults(), field.name);
        this.renderFields();
      };
      return row;
    }

    renderFields() {
      const rows = this.entry.fields.map(field => this.fieldRow(field));
      this.get('templateFieldValues').replaceChildren(...rows);
      this.get('templateFieldsEmpty').hidden = Boolean(rows.length);
      this.updatePreview();
    }

    prepare() { return this.compile(this.fields.fill(this.entry, this.values())); }

    updatePreview() {
      this.get('templateFieldAccept').disabled = false;
      if (this.mode === 'edit') {
        this.get('templateFieldSource').value = this.entry.text;
        return;
      }
      try {
        this.get('templateFieldSource').value = this.prepare().text;
        this.message('');
      } catch (error) {
        this.get('templateFieldSource').value = '';
        this.get('templateFieldAccept').disabled = true;
        this.message(() => this.l10n.t('template-fields.invalid-values', [error.message]));
      }
    }

    submit(event) {
      event.preventDefault();
      const name = this.get('templateEntryName').value.trim();
      if (this.mode === 'edit' && !name) {
        this.message(() => this.l10n.t('interface.enter-a-name-it-cannot-consist'));
        this.get('templateEntryName').focus();
        return;
      }
      try {
        this.result = this.mode === 'edit'
          ? { ...this.withDefaults(), name } : this.prepare();
        this.dialog.close('accept');
      } catch (error) {
        this.message(() => this.l10n.t('template-fields.invalid-values', [error.message]));
      }
    }
  }

  global.OsuTemplateDialog = TemplateDialog;
})(globalThis);
