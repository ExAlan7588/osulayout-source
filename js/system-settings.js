(function (global) {
  'use strict';

  const POLL_INTERVAL_MS = 2500;
  const RECONNECT_MS = 90000;
  const JOB_STATUS = Object.freeze({ running: '正在執行', complete: '執行完成', failed: '執行失敗', interrupted: '已中斷' });
  const JOB_STAGE = Object.freeze({
    preparing: '正在準備新版檔案', switching: '正在重新啟動網站', health: '正在確認網站狀態', complete: '已啟用所選版本',
  });
  const stamp = value => new Date(value).toLocaleString('zh-Hant');
  const get = id => document.getElementById(id);

  class SystemSettings {
    constructor({ access, review }) {
      this.access = access;
      this.review = review;
      review.onChange(() => { if (this.value) this.render(); else review.controls(); });
      this.value = null;
      this.pending = false;
      this.timer = null;
      get('systemSettingsBtn').onclick = () => this.open();
      get('systemSettingsClose').onclick = () => get('systemSettingsDialog').close();
      get('systemSettingsDialog').addEventListener('close', () => clearTimeout(this.timer));
      get('updateCheckBtn').onclick = () => this.perform('check');
      get('updateInstallBtn').onclick = () => this.review.dirty
        ? this.confirm('install') : this.perform('install', this.value.candidate.selection);
      get('updateRollbackBtn').onclick = () => this.confirm('rollback');
      get('updateCancelBtn').onclick = () => { get('updateConfirmation').hidden = true; };
      get('updateConfirmBtn').onclick = () => this.perform(this.confirmation.action, this.confirmation.selection);
    }

    changed(state) {
      const allowed = Boolean(state.authenticated && state.permissions?.systemSettings && !state.local);
      get('systemSettingsBtn').hidden = !allowed;
      if (allowed) return;
      clearTimeout(this.timer);
      this.value = null;
      this.reconnectUntil = null;
      this.review.reset();
      get('systemSettingsDialog').close();
      get('updateConfirmation').hidden = true;
    }

    async open() {
      get('accountMenu').open = false;
      get('systemSettingsDialog').showModal();
      get('updateConfirmation').hidden = true;
      if (await this.perform('status') && this.value.job?.status !== 'running' && get('systemSettingsDialog').open && !this.review.dirty) {
        await this.perform('check');
      }
    }

    confirm(action) {
      const version = action === 'install' ? this.value.candidate.version : this.value.rollbackVersion + ' · ' + this.value.rollbackRevision.slice(0, 8);
      const selection = action === 'install' ? this.value.candidate.selection : this.value.rollbackRevision;
      this.confirmation = Object.freeze({ action, selection });
      get('updateConfirmationText').textContent = action === 'install' ? '確定更新至 ' + version + '？' :
        '確定切回版本 ' + version + '？登入與草稿資料會保留。';
      get('updateConfirmBtn').classList.toggle('btn--danger', action === 'rollback');
      get('updateConfirmBtn').classList.toggle('btn--primary', action !== 'rollback');
      get('updateConfirmation').classList.toggle('system-settings__confirmation--danger', action === 'rollback');
      get('updateLogUnsaved').hidden = action !== 'install' || !this.review.dirty;
      get('updateConfirmation').hidden = false;
      get('updateConfirmBtn').focus();
    }

    render() {
      const value = this.value;
      const running = value.job?.status === 'running';
      const pending = this.pending || this.review.pending || this.reconnectUntil > Date.now();
      this.review.setCandidate({ candidate: value.candidate, busy: this.pending || running });
      get('updateCurrent').textContent = value.current.version;
      get('updateRevision').textContent = value.current.revision.slice(0, 8);
      get('updateRevision').title = value.current.revision;
      get('updateCandidate').textContent = this.checking ? '檢查中…' :
        value.candidate?.version ?? (value.checkedAt ? '已是最新版本' : '尚未檢查');
      get('updateCandidateRevision').textContent = value.candidate?.revision.slice(0, 8) ?? '';
      get('updateNotesGroup').hidden = !value.candidate;
      get('updateLogSection').hidden = !value.candidate && !this.review.value;
      get('updateNotes').textContent = value.candidate?.notes ?? '';
      get('updateChecked').textContent = value.checkedAt ? stamp(value.checkedAt) : '尚未檢查';
      this.renderControls({ value, pending, running });
      this.renderJob(value.job);
      this.renderHistory(value.history);
    }

    renderControls({ value, pending, running }) {
      get('updateInstallBtn').disabled = pending || running || !value.available;
      get('updateRollbackBtn').hidden = !value.canRollback;
      get('updateRollbackBtn').disabled = pending || running || !value.canRollback;
      get('updateCheckBtn').disabled = pending || running;
      get('updateConfirmBtn').disabled = pending || running;
    }

    renderJob(job) {
      get('updateJob').hidden = !job;
      if (!job) return;
      get('updateJobStatus').textContent = JOB_STATUS[job.status];
      get('updateJobStage').textContent = JOB_STAGE[job.stage];
      get('updateJobError').textContent = job.error ?? '';
      get('updateJobError').hidden = !job.error;
    }

    renderHistory(history) {
      const entries = history.slice().reverse().map(entry => {
        const item = document.createElement('li');
        item.textContent = stamp(entry.finishedAt) + ' · ' + (entry.version ?? '') + ' · ' +
          JOB_STATUS[entry.status] + (entry.error ? ' · ' + entry.error : '');
        return item;
      });
      get('updateHistory').replaceChildren(...entries);
      get('updateHistoryEmpty').hidden = entries.length > 0;
    }

    poll() {
      if (get('systemSettingsDialog').open) this.timer = setTimeout(() => this.perform('status'), POLL_INTERVAL_MS);
    }

    async perform(action, confirmedSelection) {
      if (this.pending) return;
      clearTimeout(this.timer);
      this.pending = true;
      this.checking = action === 'check';
      if (action === 'install' || action === 'rollback') this.reconnectUntil = Date.now() + RECONNECT_MS;
      get('updateError').hidden = true;
      get('updateConfirmation').hidden = true;
      if (this.value) this.render();
      try {
        this.value = await this.access.system(action, confirmedSelection);
        if (this.value.job?.status === 'running') {
          this.reconnectUntil ??= Date.now() + RECONNECT_MS;
          this.poll();
        } else this.reconnectUntil = null;
        return true;
      } catch (error) {
        const offline = error instanceof TypeError || [502, 503, 504].includes(error.status);
        if (offline && this.reconnectUntil > Date.now()) {
          get('updateError').textContent = '網站正在重新啟動，正在恢復連線…';
          this.poll();
        } else {
          this.reconnectUntil = null;
          get('updateError').textContent = error.message;
        }
        if (this.checking && this.value) this.value = { ...this.value, available: false, candidate: null, checkedAt: null };
        get('updateError').hidden = false;
      } finally {
        this.pending = false;
        this.checking = false;
        if (this.value) this.render();
      }
    }
  }

  global.OsuSystemSettings = new SystemSettings({ access: global.OsuAccess, review: global.OsuUpdateChangelog });
})(window);
