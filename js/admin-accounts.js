(function (global) {
  'use strict';

  class AdminAccounts {
    constructor({ view }) { this.view = view; this.get = view.get; }

    bind() {
      this.view.submit('opsAccountForm', () => this.lookup());
      this.view.click('opsBlocksRefresh', () => this.list());
      this.view.click('opsBlock', () => this.change('block'));
      this.view.click('opsUnblock', () => this.change('unblock'));
      this.view.click('opsRevoke', () => this.change('revoke'));
      this.get('opsAccountId').addEventListener('input', () => this.reset());
    }

    reset() {
      this.account = null;
      this.get('opsAccountDetails').hidden = true;
      this.get('opsBlockReason').value = '';
    }

    async lookup() {
      const value = await this.view.read('accounts', { userId: this.get('opsAccountId').value.trim() });
      this.show(value);
    }

    show(value) {
      this.account = value;
      this.get('opsAccountDetails').hidden = false;
      this.get('opsBlockReason').value = value.restriction?.reason ?? '';
      this.get('opsUnblock').disabled = !value.restriction;
      this.view.facts('opsAccountFacts', [['玩家 ID', value.userId], ['限制狀態', value.restriction ? '已封鎖登入限定功能' : '未封鎖'],
        ['封鎖原因', value.restriction?.reason ?? '—'], ['有效登入數', value.sessions.length],
        ['更新時間', value.restriction?.updatedAt ? new Date(value.restriction.updatedAt).toLocaleString() : '—']]);
      this.view.table('opsAccountSessions', [{ label: '玩家名稱', value: row => row.username },
        { label: '最長有效期限', value: row => new Date(row.expiresAt).toLocaleString() },
        { label: '閒置期限', value: row => new Date(row.idleExpiresAt).toLocaleString() }], value.sessions);
    }

    async list() {
      const value = await this.view.read('accounts');
      this.view.table('opsBlockedAccounts', [{ label: '玩家 ID', value: row => this.accountButton(row.userId) },
        { label: '封鎖原因', value: row => row.reason }, { label: '設定者', value: row => row.actorId },
        { label: '更新時間', value: row => row.updatedAt ? new Date(row.updatedAt).toLocaleString() : '舊版紀錄' }], value.accounts);
    }

    accountButton(id) {
      const button = this.view.document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn--small';
      button.textContent = '#' + id;
      button.onclick = () => this.view.run(async () => { this.get('opsAccountId').value = String(id); await this.lookup(); });
      return button;
    }

    async change(action) {
      if (!this.account) throw new Error('請先查詢要管理的帳號。');
      const userId = this.account.userId;
      const reason = this.get('opsBlockReason').value.trim();
      if (action === 'block' && !reason) throw new Error('請填寫使用者可見的封鎖原因。');
      const labels = { block: '封鎖／更新原因', unblock: '解除封鎖', revoke: '撤銷全部登入' };
      const message = '玩家 #' + userId + '\n' + (action === 'block' ? '封鎖原因：' + reason : labels[action]) + '\n確定執行？';
      if (!await this.view.actions.ask({ title: labels[action], message, action: labels[action], danger: action !== 'unblock' })) return;
      this.show(await this.view.write('accounts', { action, userId, reason }));
      this.view.loaded.delete('accounts');
      this.get('opsBlockedAccounts').replaceChildren();
    }
  }

  global.OsuAdminAccounts = AdminAccounts;
})(window);
