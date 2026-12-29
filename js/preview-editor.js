(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const PRESETS = { NAT: '#FA371A', BN: '#bb99ff' };
  const HEX = /^#[\da-f]{6}$/i;
  const WEB = /^https?:\/\/[^\s\[\]<>"']+$/i;

  function range(node) {
    if (!node?.dataset.range) return null;
    const [start, inner, outer, end] = node.dataset.range.split(':').map(Number);
    return { start, inner, outer, end };
  }

  function targetOf(node, source) {
    const start = Number(node.dataset.offset);
    const end = start + Number(node.dataset.length);
    const image = node.dataset.bb === 'img';
    const anchor = node.closest('a');
    const colorNode = image ? null : node.closest('[data-bb=color]');
    const colorRange = range(colorNode);
    const ownColor = colorNode?.querySelectorAll('[data-offset]').length === 1;
    const color = colorRange ? source.slice(colorRange.start + '[color='.length, colorRange.inner - 1).trim() : '';
    return {
      source, start, end, image, imageRange: image ? range(node) : null,
      label: node.dataset.bb === 'atomic' ? node.textContent : source.slice(start, end),
      href: anchor?.getAttribute('href') || '', link: range(anchor),
      color, colorRange: ownColor ? colorRange : null,
    };
  }

  function validateAddress(href) {
    if (!WEB.test(href) || !URL.canParse(href)) throw l10n.error(() => (l10n.t("preview-editor.enter-a-complete-http-or-https")));
  }

  function validate(target, fields) {
    const { label, color, href } = fields;
    if (label !== target.label && /\[\/?(?:[a-z]+|\*)(?:=|\])/i.test(label)) throw l10n.error(() => (l10n.t("preview-editor.enter-plain-text-without-bbcode-tags")));
    if (target.image && label !== target.label) validateAddress(label);
    if (color && color !== target.color && !HEX.test(color)) throw l10n.error(() => (l10n.t("preview-editor.use-a-color-in-rrggbb-format")));
    if (href && href !== target.href) validateAddress(href);
  }

  function wrapper(pair, open, close) {
    return [
      { start: pair.start, end: pair.inner, text: open },
      { start: pair.outer, end: pair.end, text: close },
    ];
  }

  function colorPatches(target, fields, text) {
    const { color, href } = fields;
    const { link, colorRange } = target;
    if (!link && href && colorRange) {
      const paint = color ? `[color=${color}]` : '';
      const patches = wrapper(colorRange, `[url=${href}]` + paint, (color ? '[/color]' : '') + '[/url]');
      return { text, patches };
    }
    if (colorRange && color !== target.color) {
      const patches = wrapper(colorRange, color ? `[color=${color}]` : '', color ? '[/color]' : '');
      return { text, patches };
    }
    if (color && color !== target.color) return { text: `[color=${color}]${text}[/color]`, patches: [] };
    return { text, patches: [] };
  }

  function patchesFor(target, fields) {
    const { label, href } = fields;
    const { link, colorRange, image, imageRange } = target;
    const content = image ? `[img]${label}[/img]` : label;
    let { text, patches } = colorPatches(target, fields, content);
    if (link && href !== target.href) {
      patches.push(...wrapper(link, href ? `[url=${href}]` : '', href ? '[/url]' : ''));
    } else if (!link && href && !colorRange) {
      text = `[url=${href}]${text}[/url]`;
    }
    return [...patches, { start: imageRange?.start ?? target.start, end: imageRange?.end ?? target.end, text }];
  }

  function replacement(target, fields) {
    validate(target, fields);
    const { source, image } = target;
    const patches = patchesFor(target, fields);
    patches.sort((left, right) => left.start - right.start);
    const start = patches[0].start;
    const end = patches.at(-1).end;
    const parts = patches.map((patch, index) => {
      const previous = index ? patches[index - 1].end : start;
      return source.slice(previous, patch.start) + patch.text;
    });
    return { start, end, text: parts.join(''), source, image, ...fields };
  }

  function presets(container, choose) {
    for (const [name, hex] of Object.entries(PRESETS)) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn btn--small btn--ghost role-color';
      button.style.setProperty('--role-color', hex);
      l10n.text(button, () => (name));
      l10n.attr(button, "title", () => (name + ' ' + hex));
      button.onclick = () => choose(hex);
      container.append(button);
    }
  }

  class PreviewEditor {
    constructor(dialog) {
      this.dialog = dialog;
      this.get = id => dialog.querySelector('#' + id);
      this.label = this.get('editLabel');
      this.href = this.get('editHref');
      this.hex = this.get('editHex');
      this.picker = this.get('editColor');
      this.picker.oninput = () => this.setColor(this.picker.value);
      this.hex.oninput = () => this.setColor(this.hex.value);
      presets(this.get('editPresets'), color => this.setColor(color));
      this.get('editClearColor').onclick = () => this.setColor('');
      this.get('editUnlink').onclick = () => { this.href.value = ''; this.href.focus(); };
      dialog.querySelector('.dialog__close').onclick = () => dialog.close();
      this.get('editCancel').onclick = () => dialog.close();
      dialog.querySelector('form').onsubmit = event => this.submit(event);
    }

    setColor(value) {
      this.hex.value = value;
      this.picker.value = HEX.test(value) ? value : '#ffffff';
      for (const button of this.get('editPresets').children) {
        button.setAttribute('aria-pressed', String(PRESETS[button.textContent].toLowerCase() === value.toLowerCase()));
      }
    }

    bind(preview, read, save) {
      preview.addEventListener('contextmenu', event => {
        const node = event.target.closest('[data-offset]');
        if (!node || node.matches('.imagemap')) return;
        event.preventDefault();
        const source = read();
        if (!node.isConnected) return;
        this.open(targetOf(node, source), save);
      });
    }

    quickEdits(container, { source, preview, range }, save) {
      if (!range) return container.replaceChildren(l10n.t("preview-editor.show-the-block-to-choose-the"));
      const nodes = [...preview.querySelectorAll('[data-offset]:not(.imagemap)')];
      const visible = nodes.filter(node => {
        const offset = Number(node.dataset.offset);
        const editable = node.dataset.bb === 'img' || /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(node.textContent);
        return offset >= range.start && offset < range.end && editable;
      });
      let images = 0;
      const buttons = visible.map(node => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn--ghost';
        const target = targetOf(node, source);
        l10n.text(button, () => (target.image ? l10n.t("preview-editor.image-value", [++images]) : target.label.trim()));
        l10n.attr(button, "title", () => (target.href || target.label));
        button.onclick = () => this.open(target, save);
        return button;
      });
      container.replaceChildren(...(buttons.length ? buttons : [l10n.t("preview-editor.you-can-edit-this-block-s")]));
    }

    open(target, save) {
      this.target = target;
      this.save = save;
      l10n.text(this.get('editTitle'), () => (target.image ? l10n.t("preview-editor.edit-image") : l10n.t("preview-editor.edit-text-and-link")));
      l10n.text(this.get('editLabelTitle'), () => (target.image ? l10n.t("preview-editor.image-url") : l10n.t("preview-editor.display-text")));
      this.label.value = target.label;
      this.href.value = target.href;
      this.get('editUnlink').hidden = !target.href;
      this.get('editStyle').hidden = target.image;
      this.setColor(target.color);
      this.get('editClearColor').hidden = Boolean(target.color && !target.colorRange);
      this.get('editError').hidden = true;
      this.dialog.showModal();
      this.label.select();
    }

    async submit(event) {
      event.preventDefault();
      const fields = { label: this.label.value, href: this.href.value.trim(), color: this.hex.value.trim() };
      if (Object.keys(fields).every(key => fields[key] === this.target[key])) return this.dialog.close();
      try {
        const afterClose = await this.save(replacement(this.target, fields));
        if (afterClose === false) return;
        this.dialog.close();
        afterClose?.();
      } catch (error) {
        l10n.text(this.get('editError'), () => (error.message));
        this.get('editError').hidden = false;
      }
    }
  }

  PreviewEditor.presets = presets;
  if (typeof module !== 'undefined') module.exports = { replacement, PRESETS };
  else global.OsuPreviewEditor = PreviewEditor;
})(globalThis);
