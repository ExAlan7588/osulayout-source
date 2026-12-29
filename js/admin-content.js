(function (global) {
  'use strict';

  const MINUTE_MS = 60000;
  const localTime = value => value === null ? '' : new Date(value - new Date(value).getTimezoneOffset() * MINUTE_MS)
    .toISOString().slice(0, 'YYYY-MM-DDTHH:mm'.length);
  const emptyTemplate = () => ({ id: '', name: { 'zh-Hant': '', en: '' }, description: { 'zh-Hant': '', en: '' }, text: '', published: false, recommended: false });

  class AdminContent {
    constructor({ view, published }) { this.view = view; this.get = view.get; this.published = published; }

    bind() {
      this.view.click('opsSettingsReload', () => this.reloadSettings());
      this.view.submit('opsSettingsForm', () => this.saveSettings());
      this.get('opsSettingsForm').addEventListener('input', () => { this.settingsDirty = true; });
      this.view.click('opsTemplatesReload', () => this.reloadTemplates());
      this.view.click('opsTemplateNew', async () => { if (await this.discardTemplate()) this.edit(emptyTemplate()); });
      this.view.submit('opsTemplateForm', () => this.saveTemplate());
      this.view.click('opsTemplatePreviewBtn', () => this.preview());
      this.view.click('opsTemplateDelete', () => this.deleteTemplate());
      this.view.click('opsTemplateUp', () => this.move(-1));
      this.view.click('opsTemplateDown', () => this.move(1));
      this.get('opsTemplateForm').addEventListener('input', () => { this.templateDirty = true; });
      this.get('opsTemplateList').onchange = () => this.view.run(async () => {
        const id = this.get('opsTemplateList').value;
        if (!await this.discardTemplate()) { this.get('opsTemplateList').value = this.editing ?? ''; return; }
        const entry = this.catalog.entries.find(item => item.id === id);
        if (entry) this.edit(entry);
      });
    }

    reset() {
      this.settingsValue = null;
      this.catalog = null;
      this.editing = null;
      this.settingsDirty = false;
      this.templateDirty = false;
      this.get('opsSettingsForm').reset();
      this.get('opsTemplateForm').reset();
      this.get('opsTemplateList').replaceChildren();
      this.get('opsTemplatePreview').replaceChildren();
    }

    async reloadSettings() {
      if (this.settingsDirty && !await this.view.actions.ask({ title: '重新載入網站設定', message: '這會捨棄尚未儲存的設定。', action: '重新載入' })) return;
      await this.settings();
    }

    async settings() {
      const value = await this.view.read('settings');
      this.settingsValue = value;
      this.get('opsAnnouncementEnabled').checked = value.announcement.enabled;
      this.get('opsAnnouncementMessage').value = value.announcement.message;
      this.get('opsAnnouncementStart').value = localTime(value.announcement.startsAt);
      this.get('opsAnnouncementEnd').value = localTime(value.announcement.endsAt);
      this.get('opsMaintenanceLookup').checked = value.maintenance.lookup;
      this.get('opsMaintenanceSync').checked = value.maintenance.sync;
      this.get('opsMaintenanceReason').value = value.maintenance.reason;
      this.settingsDirty = false;
    }

    async saveSettings() {
      if (!this.settingsValue) throw new Error('請先成功讀取網站設定。');
      const timestamp = id => this.get(id).value ? new Date(this.get(id).value).getTime() : null;
      const value = { revision: this.settingsValue.revision,
        announcement: { enabled: this.get('opsAnnouncementEnabled').checked, message: this.get('opsAnnouncementMessage').value,
          startsAt: timestamp('opsAnnouncementStart'), endsAt: timestamp('opsAnnouncementEnd') },
        maintenance: { lookup: this.get('opsMaintenanceLookup').checked, sync: this.get('opsMaintenanceSync').checked,
          reason: this.get('opsMaintenanceReason').value } };
      if (!await this.view.actions.ask({ title: '儲存公告與維護設定', message: '設定儲存後立即供網站使用，確認發布？', action: '儲存並套用' })) return;
      this.settingsValue = await this.view.write('settings', value);
      this.settingsDirty = false;
      await this.published('settings');
    }

    async discardTemplate() {
      return !this.templateDirty || await this.view.actions.ask({ title: '捨棄範本編輯', message: '目前範本有尚未儲存的內容，確定捨棄？', action: '捨棄編輯', danger: true });
    }

    async reloadTemplates() { if (await this.discardTemplate()) await this.templates(); }

    async templates() {
      this.catalog = await this.view.read('templates');
      this.list();
      this.edit(this.catalog.entries.find(item => item.id === this.editing) ?? this.catalog.entries[0] ?? emptyTemplate());
    }

    list() {
      this.get('opsTemplateList').replaceChildren(...this.catalog.entries.map(entry => {
        const option = this.view.document.createElement('option');
        option.value = entry.id;
        option.textContent = (entry.recommended ? '★ ' : '') + entry.name['zh-Hant'] + (entry.published ? ' · 已發布' : ' · 草稿');
        return option;
      }));
    }

    edit(entry) {
      this.editing = this.catalog.entries.some(item => item.id === entry.id) ? entry.id : null;
      this.get('opsTemplateList').value = this.editing ?? '';
      this.get('opsTemplateId').disabled = this.editing !== null;
      this.get('opsTemplateId').value = entry.id;
      this.get('opsTemplateNameZh').value = entry.name['zh-Hant'];
      this.get('opsTemplateNameEn').value = entry.name.en;
      this.get('opsTemplateDescriptionZh').value = entry.description['zh-Hant'];
      this.get('opsTemplateDescriptionEn').value = entry.description.en;
      this.get('opsTemplateText').value = entry.text;
      this.get('opsTemplatePublished').checked = entry.published;
      this.get('opsTemplateRecommended').checked = entry.recommended;
      this.templateDirty = false;
      this.orderButtons();
      this.preview();
    }

    orderButtons() {
      const index = this.catalog.entries.findIndex(entry => entry.id === this.editing);
      this.get('opsTemplateUp').disabled = index <= 0;
      this.get('opsTemplateDown').disabled = index < 0 || index === this.catalog.entries.length - 1;
      this.get('opsTemplateDelete').disabled = index < 0;
    }

    entry() {
      return { id: this.get('opsTemplateId').value.trim(),
        name: { 'zh-Hant': this.get('opsTemplateNameZh').value.trim(), en: this.get('opsTemplateNameEn').value.trim() },
        description: { 'zh-Hant': this.get('opsTemplateDescriptionZh').value.trim(), en: this.get('opsTemplateDescriptionEn').value.trim() },
        text: this.get('opsTemplateText').value, published: this.get('opsTemplatePublished').checked, recommended: this.get('opsTemplateRecommended').checked };
    }

    preview() { this.get('opsTemplatePreview').innerHTML = this.view.render(this.get('opsTemplateText').value).html; }

    async commit(entries, selected) {
      const catalog = await this.view.write('templates', { revision: this.catalog.revision, entries });
      this.catalog = catalog;
      this.list();
      this.edit(catalog.entries.find(entry => entry.id === selected) ?? emptyTemplate());
      await this.published('templates');
    }

    async saveTemplate() {
      if (!this.catalog) throw new Error('請先成功讀取官方範本清單。');
      const entry = this.entry();
      const entries = this.editing === null ? [...this.catalog.entries, entry] : this.catalog.entries.map(item => item.id === this.editing ? entry : item);
      await this.commit(entries, entry.id);
    }

    async deleteTemplate() {
      if (!this.editing) throw new Error('請先選擇已儲存的範本。');
      if (!await this.view.actions.ask({ title: '刪除官方範本', message: '刪除後會從網站移除，已套用到使用者草稿的內容仍會保留。確定刪除？', action: '刪除', danger: true })) return;
      await this.commit(this.catalog.entries.filter(entry => entry.id !== this.editing), null);
    }

    async move(direction) {
      if (!await this.discardTemplate()) return;
      const index = this.catalog.entries.findIndex(entry => entry.id === this.editing);
      const destination = index + direction;
      if (index < 0 || destination < 0 || destination >= this.catalog.entries.length) throw new Error('無法再往此方向移動。');
      const entries = this.catalog.entries.map((entry, position) => {
        if (position === index) return this.catalog.entries[destination];
        if (position === destination) return this.catalog.entries[index];
        return entry;
      });
      await this.commit(entries, this.editing);
    }
  }

  global.OsuAdminContent = AdminContent;
})(window);
