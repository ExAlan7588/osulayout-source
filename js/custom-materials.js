(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const STORAGE_KEY = 'osu-description-editor:materials:v1';
  const TITLE = '{標題}';
  const GUIDES = {
    '邊框': [l10n.t("custom-materials.put-the-top-border-on-the"), '╭──── ✦ ────╮\n╰──── ✦ ────╯'],
    '分隔線': [l10n.t("custom-materials.paste-a-single-line-divider-pattern"), '─── ✧ ─── ✧ ───'],
    '漸層文字': [l10n.t("custom-materials.use-title-to-mark-the-text"), l10n.t("custom-materials.title")],
  };

  function heading(line) {
    const [left, right, extra] = line.split(TITLE);
    if (right === undefined || extra !== undefined) throw l10n.error(() => (l10n.t("custom-materials.include-exactly-one-title-marker-in")));
    return { left, right };
  }

  function parseLines(kind, lines) {
    const [first, second, third, extra] = lines;
    if (kind === '邊框') {
      if (extra !== undefined || !second?.trim()) throw l10n.error(() => (l10n.t("custom-materials.the-top-and-bottom-borders-each")));
      const marker = third === undefined ? TITLE : second;
      return { top: first, bottom: third ?? second, ...heading(marker) };
    }
    if (second !== undefined) throw l10n.error(() => (l10n.t("custom-materials.dividers-and-headings-must-each-fit")));
    if (kind === '分隔線') return { top: first };
    if (kind === '漸層文字') return heading(first);
    throw l10n.error(() => (l10n.t("custom-materials.unknown-material-type")));
  }

  function parse({ kind, name, text }) {
    if (typeof name !== 'string' || !name.trim()) throw l10n.error(() => (l10n.t("custom-materials.give-the-material-a-name")));
    if (typeof text !== 'string' || !text.trim()) throw l10n.error(() => (l10n.t("custom-materials.paste-a-pattern-or-choose-a")));
    if (/[\[\]\0]/.test(text)) throw l10n.error(() => (l10n.t("custom-materials.remove-bbcode-tags-use-full-width")));
    const lines = text.trim().split(/\r\n?|\n/).map(line => line.trim());
    const pattern = parseLines(kind, lines);
    if (pattern.top?.includes(TITLE) || pattern.bottom?.includes(TITLE)) throw l10n.error(() => (l10n.t("custom-materials.title-can-only-appear-on-the")));
    return { kind, name: name.trim(), ...pattern, custom: true };
  }

  function catalog(entries, builtins) {
    if (!Array.isArray(entries)) throw l10n.error(() => (l10n.t("custom-materials.invalid-custom-material-list")));
    const names = new Set(builtins.map(item => item.name));
    const custom = entries.map(entry => {
      const material = parse(entry);
      if (names.has(material.name)) throw l10n.error(() => (l10n.t("custom-materials.a-material-with-this-name-already")));
      names.add(material.name);
      return material;
    });
    return [...custom, ...builtins];
  }

  function view(material) {
    const title = material.kind === '分隔線' ? '' : material.left + 'Title' + material.right;
    return [material.top, title, material.bottom].filter(Boolean).join('\n');
  }

  class CustomMaterials {
    constructor({ storage, builtins, get, actions }) {
      this.storage = storage;
      this.actions = actions;
      this.builtins = builtins;
      this.get = get;
      const saved = storage.getItem(STORAGE_KEY);
      this.entries = saved === null ? [] : JSON.parse(saved);
      this.items = catalog(this.entries, builtins);
      this.dialog = get('materialDialog');
      this.form = get('materialForm');
    }

    bind({ selected, refresh }) {
      const get = this.get;
      this.refresh = refresh;
      get('importMaterial').onclick = () => this.open(selected().kind);
      get('removeMaterial').onclick = () => this.remove(selected());
      this.dialog.querySelector('.dialog__close').onclick = get('cancelMaterial').onclick = () => this.dialog.close();
      get('readMaterial').onclick = () => get('customFile').click();
      get('customFile').onchange = event => this.readFile(event.target.files[0]);
      this.form.oninput = () => this.preview();
      this.form.onsubmit = event => {
        event.preventDefault();
        this.save();
      };
    }

    open(kind) {
      this.form.reset();
      this.get('customKind').value = kind;
      this.preview();
      this.dialog.showModal();
      this.get('customName').focus();
    }

    read() {
      const get = this.get;
      return { kind: get('customKind').value, name: get('customName').value.trim(), text: get('customText').value.trim() };
    }

    error(message) {
      const status = this.get('customError');
      status.hidden = !message;
      l10n.text(status, () => (message));
    }

    preview() {
      const entry = this.read();
      const [guide, example] = GUIDES[entry.kind];
      l10n.text(this.get('customGuide'), () => (guide));
      l10n.attr(this.get('customText'), "placeholder", () => (example));
      const output = this.get('customPreview');
      this.error('');
      l10n.text(output, () => (''));
      if (!entry.text) return;
      try {
        l10n.text(output, () => (view(parse({ ...entry, name: l10n.t("custom-materials.preview") }))));
      } catch (error) {
        this.error(error.message);
      }
    }

    async readFile(file) {
      if (!file) return;
      const get = this.get;
      const input = get('customFile');
      get('saveMaterial').disabled = true;
      try {
        if (!/\.txt$/i.test(file.name)) throw l10n.error(() => (l10n.t("custom-materials.choose-a-txt-file")));
        const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
        if (input.files[0] !== file) return;
        get('customText').value = text;
        if (!get('customName').value.trim()) get('customName').value = file.name.replace(/\.txt$/i, '');
        this.preview();
      } catch (error) {
        this.error(l10n.t("custom-materials.unable-to-read-the-file-check", [error.message]));
      } finally {
        if (input.files[0] === file) input.value = '';
        get('saveMaterial').disabled = false;
      }
    }

    commit(entries) {
      const items = catalog(entries, this.builtins);
      this.storage.setItem(STORAGE_KEY, JSON.stringify(entries));
      this.entries = entries;
      this.items = items;
    }

    save() {
      try {
        this.commit([this.read(), ...this.entries]);
      } catch (error) {
        return this.error(l10n.t("custom-materials.import-failed-value", [error.message]));
      }
      this.dialog.close();
      this.refresh(this.items[0]);
    }

    async remove(material) {
      const accepted = await this.actions.ask({
        title: () => (l10n.t("custom-materials.remove-custom-material")), action: () => (l10n.t("app.remove")), danger: true,
        message: () => (l10n.t("custom-materials.remove-value-from-your-materials-patterns", [l10n.caption(material.name)])),
      });
      if (!accepted) return;
      try {
        this.commit(this.entries.filter(entry => entry.name !== material.name));
      } catch (error) {
        return this.actions.notice(() => (l10n.t("custom-materials.unable-to-remove-material")), () => (error.message));
      }
      this.refresh(this.items.find(item => item.kind === material.kind));
    }
  }

  CustomMaterials.catalog = catalog;
  global.OsuCustomMaterials = CustomMaterials;
})(window);
