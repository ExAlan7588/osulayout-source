(function (global) {
  'use strict';

  class CloudSyncUI {
    constructor({ document, localization, actions }) {
      Object.assign(this, { document, localization, actions });
      this.get = id => document.getElementById(id);
      this.dialog = this.get('cloudSyncDialog');
    }

    bind(sync) {
      this.sync = sync;
      for (const id of ['cloudSyncBtn', 'libraryCloudBtn', 'cloudSyncNoticeOpen']) this.get(id).onclick = () => {
        this.get('accountMenu').open = false;
        this.dialog.showModal();
      };
      this.get('cloudSyncClose').onclick = () => this.dialog.close();
      this.get('cloudSyncEnable').onclick = () => this.enable();
      this.get('cloudSyncNow').onclick = () => sync.synchronize();
      this.get('cloudSyncPause').onclick = () => this.perform(() => sync.setEnabled(false));
      this.get('cloudSyncDelete').onclick = () => this.remove();
      this.dialog.addEventListener('click', event => { if (event.target === this.dialog) this.dialog.close(); });
    }

    async perform(action) {
      try { await action(); } catch (error) { this.sync.fail(error); }
    }

    async enable() {
      await this.perform(async () => {
        const account = this.sync.account;
        if (!account) return;
        const accepted = await this.actions.ask({ title: () => this.localization.t('cloud.enable'),
          action: () => this.localization.t('cloud.enable'),
          message: () => this.localization.t('cloud.enable-confirm', [account.username]) });
        if (accepted && this.sync.account?.id === account.id) this.sync.setEnabled(true);
      });
    }

    async remove() {
      await this.perform(async () => {
        const account = this.sync.account;
        if (!account) return;
        const accepted = await this.actions.ask({ title: () => this.localization.t('cloud.delete'), danger: true,
          action: () => this.localization.t('cloud.delete'),
          message: () => this.localization.t('cloud.delete-confirm', [account.username]) });
        if (accepted && this.sync.account?.id === account.id) await this.sync.deleteCloud();
      });
    }

    message(state) {
      const t = (key, values) => this.localization.t('cloud.' + key, values);
      if (state.status === 'restricted') return this.localization.t('access.blocked-reason', [state.error]);
      if (state.status === 'error') return t('error', [state.error]);
      if (state.status === 'synced') {
        const time = state.updatedAt === null ? t('empty') : this.localization.date(state.updatedAt);
        const conflict = state.draftConflicts ? t('draft-conflicts', [state.draftConflicts]) : '';
        return t('synced', [time]) + conflict;
      }
      return t(state.status);
    }

    render(state) {
      const local = state.status === 'local';
      const signedIn = this.sync?.account !== null && this.sync?.account !== undefined;
      for (const id of ['cloudSyncBtn', 'libraryCloudBtn', 'libraryCloudStatus']) this.get(id).hidden = local;
      this.get('cloudSyncNotice').hidden = local || !this.noticeVisible(state);
      for (const id of ['cloudSyncStatus', 'libraryCloudStatus', 'cloudSyncNoticeText']) {
        this.localization.text(this.get(id), () => this.message(state));
        this.get(id).classList.toggle('gen__help--error', state.status === 'error' || state.status === 'conflict');
      }
      this.get('cloudSyncEnable').hidden = state.enabled;
      this.get('cloudSyncEnable').disabled = !signedIn || state.busy;
      this.get('cloudSyncPause').hidden = !state.enabled;
      this.get('cloudSyncPause').disabled = false;
      this.get('cloudSyncNow').disabled = !state.enabled || state.busy || Boolean(state.conflicts?.length);
      this.get('cloudSyncDelete').disabled = !signedIn || state.busy;
      this.get('cloudSyncConflicts').replaceChildren(...(state.conflicts ?? []).map(record => this.playerChoice(record)));
    }

    noticeVisible(state) {
      return state.enabled || ['error', 'deleted', 'deleted-elsewhere'].includes(state.status);
    }

    playerChoice(record) {
      const row = this.document.createElement('section');
      row.className = 'cloud-sync-choice';
      const text = this.document.createElement('p');
      text.textContent = record.value.map(player => [player.name, player.id && '#' + player.id, player.role].filter(Boolean).join(' · ')).join('、') ||
        this.localization.t('cloud.empty-players');
      const button = this.document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      this.localization.text(button, () => this.localization.t('cloud.choose-players', [record.value.length]));
      button.onclick = () => this.perform(() => this.sync.resolvePlayers(record.version));
      row.append(text, button);
      return row;
    }
  }

  global.OsuCloudSyncUI = CloudSyncUI;
})(window);
