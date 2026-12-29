(function (global) {
  'use strict';

  const POLL_INTERVAL_MS = 4000;
  const l10n = global.OsuLocalization;
  const get = id => document.getElementById(id);

  class SystemSettings {
    constructor({ access }) {
      this.access = access;
      this.value = null;
      this.pending = false;
      this.timer = null;
      get('systemSettingsBtn').onclick = () => this.open();
      get('systemSettingsClose').onclick = () => get('systemSettingsDialog').close();
      get('systemSettingsDialog').addEventListener('close', () => clearTimeout(this.timer));
      get('updateCheckBtn').onclick = () => this.perform('check');
      get('updateRefreshBtn').onclick = () => this.perform('status');
      get('updateInstallBtn').onclick = () => this.confirm('install');
      get('updateRollbackBtn').onclick = () => this.confirm('rollback');
      get('updateCancelBtn').onclick = () => { get('updateConfirmation').hidden = true; };
      get('updateConfirmBtn').onclick = () => this.perform(this.confirmation);
      l10n.onChange(() => { if (this.value) this.render(); });
    }

    changed(state) {
      const allowed = Boolean(state.authenticated && state.permissions?.systemSettings && !state.local);
      get('systemSettingsBtn').hidden = !allowed;
      if (allowed) return;
      clearTimeout(this.timer);
      this.value = null;
      get('systemSettingsDialog').close();
      get('updateConfirmation').hidden = true;
    }

    open() {
      get('accountMenu').open = false;
      get('systemSettingsDialog').showModal();
      get('updateConfirmation').hidden = true;
      this.perform('status');
    }

    confirm(action) {
      this.confirmation = action;
      const version = action === 'install' ? this.value.candidate.version : this.value.rollbackRevision;
      l10n.text(get('updateConfirmationText'), () => l10n.t('system.confirm-' + action, [version]));
      get('updateConfirmation').hidden = false;
      get('updateConfirmBtn').focus();
    }

    render() {
      const value = this.value;
      const running = value.job?.status === 'running';
      l10n.text(get('updateCurrent'), () => value.recoveryRequired ? l10n.t('system.current-uncertain', [value.current.version]) : value.current.version);
      get('updateRevision').textContent = value.current.revision;
      get('updateRecoveryWarning').hidden = !value.recoveryRequired;
      l10n.text(get('updateRecoveryWarning'), () => l10n.t('system.recovery-warning', [value.servingRevision]));
      l10n.text(get('updateCandidate'), () => value.candidate?.version ?? l10n.t('system.no-candidate'));
      get('updateNotes').textContent = value.candidate?.notes ?? '';
      l10n.text(get('updateChecked'), () => value.checkedAt ? l10n.date(value.checkedAt) : l10n.t('system.not-checked'));
      get('updateInstallBtn').disabled = this.pending || running || !value.available || value.recoveryRequired;
      get('updateRollbackBtn').disabled = this.pending || running || !value.canRollback;
      get('updateCheckBtn').disabled = this.pending || running;
      get('updateRefreshBtn').disabled = this.pending;
      this.renderJob(value.job);
      this.renderHistory(value.history);
    }

    renderJob(job) {
      get('updateJob').hidden = !job;
      if (!job) return;
      l10n.text(get('updateJobStatus'), () => l10n.t('system.status-' + job.status));
      l10n.text(get('updateJobStage'), () => l10n.t('system.stage-' + job.stage));
      get('updateJobError').textContent = job.error ?? '';
      get('updateJobError').hidden = !job.error;
    }

    renderHistory(history) {
      const entries = history.map(entry => {
        const item = document.createElement('li');
        l10n.text(item, () => l10n.date(entry.finishedAt) + ' · ' + (entry.version ?? '') + ' · ' +
          l10n.t('system.status-' + entry.status) + (entry.error ? ' · ' + entry.error : ''));
        return item;
      });
      get('updateHistory').replaceChildren(...entries);
      get('updateHistoryEmpty').hidden = entries.length > 0;
    }

    async perform(action) {
      if (this.pending) return;
      clearTimeout(this.timer);
      this.pending = true;
      get('updateError').hidden = true;
      get('updateConfirmation').hidden = true;
      if (this.value) this.render();
      try {
        const selection = action === 'install' ? this.value.candidate.selection : this.value?.rollbackRevision;
        this.value = await this.access.system(action, selection);
        this.render();
        if (this.value.job?.status === 'running' && get('systemSettingsDialog').open) {
          this.timer = setTimeout(() => this.perform('status'), POLL_INTERVAL_MS);
        }
      } catch (error) {
        l10n.text(get('updateError'), () => error.message);
        get('updateError').hidden = false;
      } finally {
        this.pending = false;
        if (this.value) this.render();
      }
    }
  }

  global.OsuSystemSettings = new SystemSettings({ access: global.OsuAccess });
})(window);
