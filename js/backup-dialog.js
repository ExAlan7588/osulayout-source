(function (global) {
  'use strict';

  const summary = backup => {
    const { library, players, materials } = backup.data;
    return [library.drafts.length, library.drafts.reduce((total, draft) => total + draft.history.length, 0),
      library.templates.length, players.length, materials.length];
  };

  class BackupDialog {
    constructor({ root, backup, actions, prepare, current, download, restored, l10n }) {
      Object.assign(this, { root, backup, actions, prepare, current, download, restored, l10n });
      this.exportButton = root.querySelector('#backupExport');
      this.restoreButton = root.querySelector('#backupRestore');
      this.input = root.querySelector('#backupFile');
      this.status = root.querySelector('#backupStatus');
      this.exportButton.onclick = () => this.export();
      this.restoreButton.onclick = () => this.input.click();
      this.input.onchange = () => {
        const [file] = this.input.files;
        this.input.value = '';
        if (file) this.restore(file);
      };
    }

    message(key, params = [], error = false) {
      this.l10n.text(this.status, () => this.l10n.t(key, params));
      this.status.classList.toggle('gen__help--error', error);
    }

    busy(value) {
      this.exportButton.disabled = this.restoreButton.disabled = value;
      this.root.setAttribute('aria-busy', String(value));
    }

    save() {
      if (!this.prepare()) throw this.l10n.error(() => this.l10n.t('backup.save-required'));
    }

    export() {
      try {
        this.save();
        const backup = this.backup.create(this.current());
        this.download(this.backup.filename(backup), this.backup.serialize(backup), 'application/json');
        this.message('backup.exported', summary(backup));
      } catch (error) {
        this.message('backup.export-error', [error.message], true);
      }
    }

    confirm(backup, filename) {
      const params = [filename, this.l10n.date(backup.createdAt), ...summary(backup),
        backup.data.library.drafts[backup.data.library.active].name];
      return this.actions.ask({
        title: () => this.l10n.t('backup.confirm-title'), action: () => this.l10n.t('backup.confirm-action'), danger: true,
        message: () => this.l10n.t('backup.confirm-message', params),
      });
    }

    async restore(file) {
      this.busy(true);
      this.message('backup.reading');
      try {
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        const backup = this.backup.parse(text);
        if (!await this.confirm(backup, file.name)) return this.message('backup.cancelled');
        this.save();
        this.backup.restore(backup);
      } catch (error) {
        this.message('backup.restore-error', [error.message], true);
        return;
      } finally {
        this.busy(false);
      }
      this.message('backup.restored');
      this.restored();
    }
  }

  global.OsuBackupDialog = BackupDialog;
})(globalThis);
