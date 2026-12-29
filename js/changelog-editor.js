(function (global) {
  'use strict';

  const get = id => document.getElementById(id);
  const FIELDS = Object.freeze({ version: 'changelogVersion', date: 'changelogDate', title: 'changelogEntryTitle', content: 'changelogContent' });

  function download(value) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, '\t')], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'changelog.json';
    link.click();
    URL.revokeObjectURL(url);
  }

  class ChangelogEditor {
    constructor({ access, changelog, renderEntry }) {
      Object.assign(this, { access, changelog, renderEntry, value: null, entryId: null, pending: false, allowed: false });
      get('changelogManageBtn').onclick = () => this.open();
      get('changelogEditorClose').onclick = () => get('changelogEditorDialog').close();
      get('changelogEditorReload').onclick = () => this.reload();
      get('changelogExportBtn').onclick = () => download(this.value);
      get('changelogSelect').onchange = () => this.select(get('changelogSelect').value);
      get('changelogForm').oninput = () => this.preview();
      get('changelogForm').onsubmit = event => { event.preventDefault(); this.publish(); };
    }

    changed(state) {
      this.allowed = Boolean(state.authenticated && state.permissions?.changelog && !state.local);
      get('changelogManageBtn').hidden = !this.allowed;
      if (!this.allowed) get('changelogEditorDialog').close();
      this.controls();
    }

    open() {
      get('accountMenu').open = false;
      get('changelogEditorDialog').showModal();
      this.reload();
    }

    controls() {
      const disabled = this.pending || !this.allowed || !this.value;
      get('changelogFields').disabled = disabled;
      get('changelogPublishBtn').disabled = disabled;
      get('changelogExportBtn').disabled = disabled;
      get('changelogEditorReload').disabled = this.pending || !this.allowed;
      get('changelogForm').setAttribute('aria-busy', String(this.pending));
    }

    options() {
      const fresh = document.createElement('option');
      fresh.value = '';
      fresh.textContent = '新增更新紀錄';
      const options = this.value.entries.map(entry => {
        const option = document.createElement('option');
        option.value = entry.id;
        option.textContent = entry.version + ' · ' + entry.title;
        return option;
      });
      get('changelogSelect').replaceChildren(fresh, ...options);
      get('changelogSelect').value = this.entryId ?? '';
    }

    select(id) {
      this.entryId = id || null;
      const entry = id ? this.value.entries.find(item => item.id === id) : null;
      for (const [field, target] of Object.entries(FIELDS)) get(target).value = entry ? entry[field] : '';
      get('changelogEditorStatus').hidden = true;
      get('changelogEditorError').hidden = true;
      get('changelogPublishBtn').textContent = id ? '發布修改' : '發布更新紀錄';
      this.preview();
    }

    draft() {
      return { id: this.entryId, ...Object.fromEntries(Object.entries(FIELDS).map(([field, target]) => [field, get(target).value])) };
    }

    preview() {
      const entry = this.draft();
      get('changelogPreview').replaceChildren();
      if (entry.version || entry.title || entry.content) get('changelogPreview').append(this.renderEntry(entry));
    }

    error(error) {
      get('changelogEditorError').textContent = error.message;
      get('changelogEditorError').hidden = false;
    }

    async reload() {
      if (this.pending || !this.allowed) return;
      this.pending = true;
      get('changelogEditorError').hidden = true;
      get('changelogEditorStatus').hidden = true;
      this.controls();
      try {
        this.value = await this.changelog.refresh();
        this.options();
        get('changelogEditorStatus').textContent = '已載入最新清單，編輯欄位內尚未發布的文字會保留。';
        get('changelogEditorStatus').hidden = false;
      } catch (error) { this.error(error); } finally {
        this.pending = false;
        this.controls();
      }
    }

    async publish() {
      if (this.pending || !this.allowed || !this.value) return;
      this.pending = true;
      get('changelogEditorError').hidden = true;
      get('changelogEditorStatus').hidden = true;
      const entry = this.draft();
      this.controls();
      try {
        const published = await this.access.changelog({ revision: this.value.revision, entry });
        this.changelog.replace(published);
        this.value = this.changelog.value;
        this.entryId = this.value.entries.find(item => item.version === entry.version).id;
        this.options();
        get('changelogPublishBtn').textContent = '發布修改';
        get('changelogEditorStatus').textContent = '已發布，所有訪客現在都能閱讀這則更新紀錄。';
        get('changelogEditorStatus').hidden = false;
      } catch (error) { this.error(error); } finally {
        this.pending = false;
        this.controls();
      }
    }
  }

  global.OsuChangelogDownload = download;
  global.OsuChangelogEditor = new ChangelogEditor({
    access: global.OsuAccess, changelog: global.OsuChangelog, renderEntry: global.OsuChangelogEntry,
  });
})(window);
