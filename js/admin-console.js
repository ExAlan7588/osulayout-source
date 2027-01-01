(function (global) {
  'use strict';

  const PERCENT = 100;
  const ratio = value => value.cacheHits + value.cacheMisses ?
    (value.cacheHits / (value.cacheHits + value.cacheMisses) * PERCENT).toFixed(1) + '%' : '—';

  class AdminConsole {
    constructor({ document, access, actions, render }) {
      Object.assign(this, { document, access, actions, render });
      this.get = id => document.getElementById(id);
      this.dialog = this.get('adminConsoleDialog');
      this.loaded = new Set();
      this.generation = 0;
      this.tab = 'overview';
      this.get('opsAuditDay').value = new Date().toISOString().slice(0, 'YYYY-MM-DD'.length);
    }

    bind({ accounts, content }) {
      Object.assign(this, { accounts, content });
      this.get('adminConsoleBtn').onclick = () => {
        this.get('accountMenu').open = false;
        this.dialog.showModal();
        this.select(this.tab);
      };
      this.get('opsClose').onclick = () => this.dialog.close();
      for (const button of this.dialog.querySelectorAll('[data-ops-tab]')) button.onclick = () => this.select(button.dataset.opsTab);
      this.click('opsOverviewRefresh', () => this.overview());
      this.click('opsUsageRefresh', () => this.usage());
      this.submit('opsAuditForm', () => this.audit());
      this.click('opsAuditNext', () => this.audit(this.auditNext));
      this.submit('opsCacheForm', () => this.cache());
      this.click('opsCacheClear', () => this.clearCache());
      this.submit('opsCloudForm', () => this.cloud());
      accounts.bind();
      content.bind();
    }

    changed(state) {
      const allowed = Boolean(state.authenticated && state.permissions?.operations && !state.local && !state.restriction);
      this.get('adminConsoleBtn').hidden = !allowed;
      if (this.allowed === allowed) return;
      this.allowed = allowed;
      this.generation++;
      if (allowed) return;
      this.dialog.close();
      this.loaded.clear();
      for (const node of this.dialog.querySelectorAll('.ops-facts, .ops-table-wrap')) node.replaceChildren();
      this.accounts.reset();
      this.content.reset();
      this.get('opsStatus').textContent = '';
      this.get('opsError').hidden = true;
    }

    read(name, query) { return this.access.operations({ name, query }); }
    write(name, value) { return this.access.operations({ name, value }); }
    ask(options) {
      return this.actions.ask({ ...options, fixedLabels: { lang: this.dialog.lang, close: '關閉', cancel: '取消' } });
    }
    stamp(value) { return value == null ? '—' : new Date(value).toLocaleString(this.dialog.lang); }
    click(id, action) { this.get(id).onclick = () => this.run(action); }
    submit(id, action) {
      this.get(id).onsubmit = event => { event.preventDefault(); if (this.get(id).reportValidity()) this.run(action); };
    }

    async run(action) {
      if (this.pending) { this.error('目前操作仍在執行，請等待完成。'); return; }
      const generation = this.generation;
      this.pending = true;
      this.get('opsError').hidden = true;
      this.get('opsStatus').textContent = '正在處理…';
      this.busy(true);
      try {
        await action();
        if (generation === this.generation) this.get('opsStatus').textContent = '已完成。';
      } catch (error) {
        if (generation === this.generation) { this.get('opsStatus').textContent = ''; this.error(error.message); }
      } finally {
        this.pending = false;
        this.busy(false);
      }
    }

    error(message) { this.get('opsError').textContent = message; this.get('opsError').hidden = false; }
    busy(value) {
      this.dialog.setAttribute('aria-busy', String(value));
      for (const panel of this.dialog.querySelectorAll('[data-ops-panel]')) panel.inert = value;
      for (const button of this.dialog.querySelectorAll('[data-ops-tab]')) button.disabled = value;
    }

    select(tab) {
      this.tab = tab;
      for (const panel of this.dialog.querySelectorAll('[data-ops-panel]')) panel.hidden = panel.dataset.opsPanel !== tab;
      for (const button of this.dialog.querySelectorAll('[data-ops-tab]')) button.setAttribute('aria-pressed', String(button.dataset.opsTab === tab));
      if (this.loaded.has(tab)) return;
      if (['cache', 'cloud'].includes(tab)) return;
      const loaders = { overview: () => this.overview(), audit: () => this.audit(), settings: () => this.content.settings(),
        accounts: () => this.accounts.list(), templates: () => this.content.templates(), usage: () => this.usage() };
      this.run(async () => { await loaders[tab](); this.loaded.add(tab); });
    }

    facts(id, entries) {
      this.get(id).replaceChildren(...entries.map(([label, value]) => {
        const row = this.document.createElement('div');
        const term = this.document.createElement('dt');
        const detail = this.document.createElement('dd');
        term.textContent = label;
        detail.textContent = value ?? '—';
        row.append(term, detail);
        return row;
      }));
    }

    table(id, columns, rows) {
      if (!rows.length) { this.get(id).textContent = '沒有符合條件的資料。'; return; }
      const table = this.document.createElement('table');
      const head = table.createTHead().insertRow();
      for (const column of columns) {
        const cell = this.document.createElement('th');
        cell.scope = 'col';
        cell.textContent = column.label;
        head.append(cell);
      }
      const body = table.createTBody();
      for (const row of rows) {
        const line = body.insertRow();
        for (const column of columns) line.insertCell().append(column.value(row) ?? '—');
      }
      this.get(id).replaceChildren(table);
    }

    async overview() {
      const value = await this.read('overview');
      const website = value.website;
      this.facts('opsOverview', [
        ['網站與資料儲存', website.status === 'ok' ? '正常' : '失敗：' + website.error],
        ['目前程式版本', website.status === 'ok' ? website.value.revision : '無法確認'],
        ['今日活躍帳號', value.today.activeAccounts], ['今日動態請求', value.today.requests],
        ['今日失敗請求', value.today.errors], ['今日快取命中率', ratio(value.today)],
      ]);
      this.get('opsRetention').textContent = '統計日期：' + value.today.day + '（UTC）。紀錄依現有設定保留 ' + value.retentionDays + ' 天；統計只涵蓋尚未到期的紀錄。';
    }

    async audit(before) {
      const fields = { day: this.get('opsAuditDay').value, userId: this.get('opsAuditUser').value.trim(),
        requestId: this.get('opsAuditRequest').value.trim(), operation: this.get('opsAuditOperation').value.trim(),
        errorsOnly: String(this.get('opsAuditErrors').checked), excludeAdmin: String(this.get('opsAuditExcludeAdmin').checked) };
      const query = { ...(before === undefined ? fields : this.auditQuery), before };
      const value = await this.read('audit', query);
      this.auditQuery = query;
      this.auditNext = value.next;
      this.get('opsAuditNext').hidden = value.next === null;
      this.table('opsAuditResults', [
        { label: '時間', value: row => this.stamp(row.time) }, { label: '玩家 ID', value: row => row.userId },
        { label: '操作／目標', value: row => row.operation + (row.targetUserId ? ' → ' + row.targetUserId : '') },
        { label: '結果', value: row => row.status + ' · ' + row.outcome }, { label: '快取', value: row => row.cache },
        { label: '耗時 ms', value: row => row.durationMs }, { label: '請求編號', value: row => row.requestId },
      ], value.events);
    }

    async usage() {
      const value = await this.read('usage');
      this.table('opsUsageResults', [
        { label: 'UTC 日期', value: row => row.day }, { label: '活躍帳號', value: row => row.activeAccounts },
        { label: '動態請求', value: row => row.requests }, { label: '譜面／封面查詢', value: row => row.lookups },
        { label: '同步請求', value: row => row.syncs }, { label: '同步失敗', value: row => row.syncErrors },
        { label: '全部失敗', value: row => row.errors }, { label: '快取命中率', value: ratio },
        { label: '合併查詢', value: row => row.coalesced },
      ], value.days);
    }

    async cache() {
      if (!this.get('opsCacheForm').reportValidity()) return;
      const value = await this.read('cache', { id: this.get('opsCacheId').value.trim() });
      this.table('opsCacheResults', [{ label: '快取項目', value: row => row.name },
        { label: '狀態', value: row => row.ttlSeconds === -2 ? '不存在' : row.ttlSeconds === -1 ? '未設定到期時間' : '剩餘 ' + row.ttlSeconds + ' 秒' }], value.entries);
    }

    async clearCache() {
      if (!this.get('opsCacheForm').reportValidity()) return;
      const id = this.get('opsCacheId').value.trim();
      if (!await this.ask({ title: '清除譜面快取', message: '清除譜面組 #' + id + ' 的資料與封面快取？', action: '清除快取', danger: true })) return;
      const value = await this.write('cache', { id });
      this.get('opsCacheResults').textContent = '已清除 ' + value.removed + ' 筆快取。';
    }

    async cloud() {
      const value = await this.read('cloud', { userId: this.get('opsCloudId').value.trim() });
      this.facts('opsCloudResults', [['玩家 ID', value.userId], ['雲端資料', value.exists ? value.cleared ? '已清除，保留修訂標記' : '已保存' : '尚無資料'],
        ['最後更新', this.stamp(value.updatedAt)], ['儲存大小（bytes）', value.bytes], ['草稿數', value.counts.drafts],
        ['個人範本數', value.counts.templates], ['玩家名單群組', value.counts.players], ['保存的記錄版本數', value.versions], ['今日同步失敗（UTC）', value.todaySyncErrors]]);
    }
  }

  global.OsuAdminConsole = AdminConsole;
})(window);
