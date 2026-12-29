(function (global) {
  'use strict';

  const get = id => document.getElementById(id);
  const FIELDS = Object.freeze({ version: 'updateLogVersion', date: 'updateLogDate',
    title: 'updateLogTitle', content: 'updateLogContent' });
  const LABELS = Object.freeze({ same: '完全相同', different: '內容不同',
    'current-only': '網站獨有', 'incoming-only': '更新包獨有' });

  function describe(entry) {
    return entry ? [entry.version + ' · ' + entry.title, entry.date, '', entry.content].join('\n') : '此來源沒有這筆紀錄。';
  }

  class UpdateChangelog {
    constructor({ access, changelog, model, merge, renderEntry, download }) {
      Object.assign(this, { access, changelog, model, merge, renderEntry, download, pending: false, value: null, dirty: false });
      this.notify = () => this.controls();
      get('updateLogReviewBtn').onclick = () => this.reload();
      get('updateLogSelect').onchange = () => this.select();
      get('updateLogFields').oninput = () => this.edit();
      get('updateLogKeepBtn').onclick = () => this.choose('current');
      get('updateLogTakeBtn').onclick = () => this.choose('incoming');
      get('updateLogSaveBtn').onclick = () => this.save();
      get('updateLogExportBtn').onclick = () => this.download({ revision: this.value.revision, entries: [...this.drafts.values()] });
    }

    onChange(notify) { this.notify = notify; }

    reset() {
      this.value = null;
      this.dirty = false;
      this.candidate = null;
      get('updateLogEditor').hidden = true;
      get('updateLogError').hidden = true;
      get('updateLogStatus').hidden = true;
      this.controls();
    }

    setCandidate({ candidate, busy }) {
      this.candidate = candidate;
      this.busy = busy;
      this.controls();
    }

    controls() {
      const disabled = this.pending || this.busy;
      this.reviewControls(disabled);
      this.editorControls(disabled);
      const row = this.value ? this.row() : null;
      get('updateLogKeepBtn').disabled = disabled || !row?.current;
      get('updateLogTakeBtn').disabled = disabled || !row?.incoming;
      get('updateLogEditor').setAttribute('aria-busy', String(Boolean(disabled)));
    }

    reviewControls(disabled) {
      get('updateLogReviewBtn').disabled = disabled || !this.candidate?.changelog;
      get('updateLogUnavailable').hidden = !this.candidate || Boolean(this.candidate.changelog);
      get('updateLogChanged').hidden = !this.value || this.selection === this.candidate?.selection;
    }

    editorControls(disabled) {
      get('updateLogFields').disabled = disabled || !this.value || !this.rows.length;
      get('updateLogSelect').disabled = disabled || !this.value;
      get('updateLogSaveBtn').disabled = disabled || !this.value || this.selection !== this.candidate?.selection;
      get('updateLogExportBtn').disabled = this.pending || !this.value;
    }

    row() { return this.rows.find(row => row.key === get('updateLogSelect').value); }

    accept({ current, release }) {
      const value = this.model.document(current);
      const incoming = this.model.entries(release.changelog.entries);
      const rows = this.merge.pairEntries({ current: value.entries, incoming });
      this.value = value;
      this.rows = rows;
      this.drafts = new Map(rows.map(row => [row.key, this.merge.draftEntry(row, row.current ? 'current' : 'incoming')]));
      this.selection = release.selection;
      this.release = release;
      this.dirty = false;
      const options = rows.map(row => {
        const option = document.createElement('option');
        option.value = row.key;
        option.textContent = (row.current ?? row.incoming).version + ' · ' + LABELS[row.status];
        return option;
      });
      get('updateLogSelect').replaceChildren(...options);
      const counts = Object.keys(LABELS).map(status => LABELS[status] + ' ' + rows.filter(row => row.status === status).length + ' 筆');
      get('updateLogSummary').textContent = '版本 ' + release.version + '；網站修訂 ' + current.revision + '。' + counts.join('、') + '。';
      get('updateLogEditor').hidden = false;
      this.select();
    }

    select() {
      const row = this.row();
      if (!row) { get('updateLogPreview').replaceChildren(); this.controls(); return; }
      const draft = this.drafts.get(row.key);
      get('updateLogCurrent').textContent = describe(row.current);
      get('updateLogIncoming').textContent = describe(row.incoming);
      for (const [field, target] of Object.entries(FIELDS)) get(target).value = draft[field];
      this.preview(draft);
      this.controls();
    }

    edit() {
      const row = this.row();
      const entry = { id: row.key, ...Object.fromEntries(Object.entries(FIELDS).map(([field, target]) => [field, get(target).value])) };
      this.drafts.set(row.key, entry);
      this.dirty = true;
      get('updateLogStatus').hidden = true;
      this.preview(entry);
    }

    preview(entry) { get('updateLogPreview').replaceChildren(this.renderEntry(entry)); }

    choose(source) {
      const row = this.row();
      this.drafts.set(row.key, this.merge.draftEntry(row, source));
      this.dirty = true;
      get('updateLogStatus').hidden = true;
      this.select();
    }

    async request(operation) {
      if (this.pending) return;
      this.pending = true;
      get('updateLogError').hidden = true;
      get('updateLogStatus').hidden = true;
      this.notify();
      try { await operation(); } catch (error) {
        get('updateLogError').textContent = error.message;
        get('updateLogError').hidden = false;
      } finally { this.pending = false; this.notify(); }
    }

    reload() {
      if (this.dirty && !global.confirm('重新比對會重建尚未儲存的草稿。請先下載 JSON 備份。確定重新比對？')) return;
      return this.request(async () => {
        const review = await this.access.system('review', this.candidate.selection);
        this.accept(review);
      });
    }

    save() {
      return this.request(async () => {
        const entries = this.model.entries([...this.drafts.values()]);
        const current = await this.access.mergeChangelog({ selection: this.selection, revision: this.value.revision, entries });
        this.changelog.replace(current);
        this.accept({ current, release: this.release });
        get('updateLogStatus').textContent = '合併紀錄已儲存並公開。程式版本仍需另按「立即更新」安裝。';
        get('updateLogStatus').hidden = false;
      });
    }
  }

  global.OsuUpdateChangelog = new UpdateChangelog({ access: global.OsuAccess, changelog: global.OsuChangelog,
    model: global.OsuChangelogModel, merge: global.OsuChangelogMerge, renderEntry: global.OsuChangelogEntry,
    download: global.OsuChangelogDownload });
})(window);
