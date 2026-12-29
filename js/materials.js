(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const get = id => document.getElementById(id);
  const LEGACY_LAYOUTS = { Collab: 'Classic' };
  const FOLLOW_STYLE = 'auto';
  const TILE_NUMBER_WIDTH = 2;
  const DECORATION_ORDER = ['divider', 'top', 'bottom'];
  const notifyInput = node => node.dispatchEvent(new Event('input', { bubbles: true }));

  function colorControl(host, label, follow = false) {
    const root = get('colorControl').content.firstElementChild.cloneNode(true);
    const mode = root.querySelector('select');
    const stops = root.querySelector('.color-stops');
    const start = stops.querySelector('[data-stop=start]');
    const end = stops.querySelector('[data-stop=end]');
    const reverse = stops.querySelector('button');
    if (follow) mode.prepend(l10n.option(() => (l10n.t("materials.follow-layout")), FOLLOW_STYLE));
    l10n.attr(mode, 'aria-label', () => (l10n.t("materials.value-colors", [label])));
    l10n.attr(end, 'aria-label', () => (l10n.t("materials.value-end-color", [label])));
    l10n.attr(reverse, 'aria-label', () => (l10n.t("materials.reverse-value-gradient", [label])));
    host.append(root);

    function display() {
      const gradient = mode.value === 'gradient';
      const name = gradient ? l10n.t("materials.start") : l10n.t("materials.color");
      stops.hidden = !gradient && mode.value !== 'solid';
      l10n.text(stops.querySelector('span'), () => ((gradient ? l10n.t("materials.start") : l10n.t("materials.color"))));
      l10n.attr(start, 'aria-label', () => (l10n.resolve(label) + ' ' + (gradient ? l10n.t("materials.start") : l10n.t("materials.color"))));
      end.closest('label').hidden = reverse.hidden = !gradient;
    }
    function restore(value) {
      mode.value = value.mode;
      if (!mode.value) throw l10n.error(() => (l10n.t("materials.unknown-color-mode-for-value", [label])));
      start.value = value.start;
      end.value = value.end;
      display();
    }
    const read = () => ({ mode: mode.value, start: start.value, end: end.value });
    mode.oninput = display;
    reverse.onclick = () => {
      [start.value, end.value] = [end.value, start.value];
      notifyInput(start);
    };
    return { read, restore, root };
  }

  function colorTools(host, choose) {
    host.append(get('panelColorTools').content.cloneNode(true));
    for (const button of host.querySelectorAll('button')) button.onclick = () => choose(button.value);
  }

  function decorationOptions(designs, side, useText) {
    const kind = side === 'divider' ? '分隔線' : '邊框';
    return designs.materials.filter(material => material.kind === kind).map(material => {
      const sample = side === 'bottom' ? material.bottom : material.top;
      const prefix = material.custom ? l10n.t("materials.my") : '';
      const value = material.custom ? { name: material.name, text: sample } : material.name;
      const key = material.custom ? JSON.stringify(value) : value;
      return l10n.option(() => ((material.custom ? l10n.t("materials.my") : '') + l10n.caption(material.name) + '　' + sample), useText ? sample : key);
    });
  }

  function setDecoration(select, value) {
    const custom = value && typeof value === 'object';
    const key = custom ? JSON.stringify(value) : value ?? FOLLOW_STYLE;
    if (custom && ![...select.options].some(option => option.value === key)) {
      select.add(l10n.option(() => (l10n.t("materials.draft-value-value", [value.name, value.text])), key));
    }
    select.value = key;
  }

  function selectedDecoration(select) {
    return select.value.startsWith('{') ? JSON.parse(select.value) : select.value;
  }

  function decorationField(container, designs, side) {
    const field = document.createElement('div');
    field.className = 'gen__field';
    field.dataset.part = side;
    const label = document.createElement('label');
    const line = document.createElement('div');
    line.className = 'color-line';
    const select = document.createElement('select');
    select.id = container.id + '-' + side;
    select.className = 'gen__input';
    label.htmlFor = select.id;
    l10n.text(label, () => (side === 'divider' && container.id === 'panelDecorations' ? l10n.t("materials.divider-below-message") : l10n.caption(designs.DECORATION_NAMES[side])));
    const automatic = l10n.option(() => (l10n.t("materials.follow-layout")), FOLLOW_STYLE);
    function reload() {
      const value = select.options.length ? selectedDecoration(select) : FOLLOW_STYLE;
      select.replaceChildren(automatic, l10n.option(() => (l10n.t("materials.hidden")), ''), ...decorationOptions(designs, side, false));
      setDecoration(select, value);
    }
    reload();
    line.append(select);
    field.append(label, line);
    container.append(field);
    const control = colorControl(line, label.textContent, true);
    let defaultName;
    function refresh() {
      const name = select.value === FOLLOW_STYLE ? defaultName : select.value;
      control.root.hidden = !name;
    }
    function setDefault(name) {
      defaultName = name;
      automatic.text = l10n.t("materials.follow-layout-value", [name || l10n.t("materials.none")]);
      refresh();
    }
    select.oninput = refresh;
    return { side, select, control, setDefault, reload };
  }

  function decorationControls(container, designs) {
    const fields = DECORATION_ORDER.map(side => decorationField(container, designs, side));
    const title = colorControl(get(container.id + '-title'), '譜面標題', true);
    const controls = [{ side: 'title', control: title }, ...fields];
    let palette;
    function style(layout) {
      const defaults = designs.decorationDefaults(layout);
      palette = designs.panelPalette(layout);
      for (const { side, setDefault } of fields) setDefault(defaults[side]);
      for (const { side, control } of controls) {
        if (control.read().mode === FOLLOW_STYLE) control.restore({ ...palette[side], mode: FOLLOW_STYLE });
      }
    }
    function restore(layout, choices = {}) {
      for (const { side, select } of fields) setDecoration(select, choices[side]);
      style(layout);
      for (const { side, control } of controls) {
        control.restore(choices.colors?.[side] ?? { ...palette[side], mode: FOLLOW_STYLE });
      }
    }
    function read() {
      const selected = fields.filter(({ select }) => select.value !== FOLLOW_STYLE);
      const choices = Object.fromEntries(selected.map(({ side, select }) => [side, selectedDecoration(select)]));
      const colors = controls.map(({ side, control }) => [side, control.read()]);
      const manual = colors.filter(([, color]) => color.mode !== FOLLOW_STYLE);
      return manual.length ? { ...choices, colors: Object.fromEntries(manual) } : choices;
    }
    colorTools(get(container.id + '-tools'), mode => {
      for (const { side, control } of controls) {
        const colors = mode === FOLLOW_STYLE ? palette[side] : control.read();
        control.restore({ ...colors, mode });
      }
      notifyInput(container);
    });
    return { style, restore, read, reload: () => fields.forEach(field => field.reload()) };
  }

  function dividerGroups(designs) {
    return DECORATION_ORDER.map(side => {
      const group = document.createElement('optgroup');
      group.dataset.side = side;
      l10n.attr(group, "label", () => (l10n.caption(designs.DECORATION_NAMES[side])));
      group.append(...decorationOptions(designs, side, true));
      return group;
    });
  }

  function tile(label, sample, action) {
    const button = document.createElement('button');
    button.type = 'button';
    const caption = document.createElement('span');
    l10n.text(caption, () => (label));
    const art = document.createElement('strong');
    art.append(sample);
    art.setAttribute('aria-hidden', 'true');
    button.append(art, caption);
    button.onclick = action;
    return button;
  }

  function highlight(container, chosen) {
    for (const button of container.children) button.setAttribute('aria-pressed', String(button === chosen));
  }

  function materialSample(design) {
    const art = document.createDocumentFragment();
    const line = (part, text) => {
      const sample = document.createElement('span');
      sample.dataset.part = part;
      l10n.text(sample, () => (text));
      art.append(sample);
    };
    if (design.kind === '分隔線') line('divider', design.top);
    else {
      if (design.top) line('top', design.top);
      line('title', design.left + 'Title' + design.right);
      if (design.bottom) line('bottom', design.bottom);
    }
    return art;
  }

  function previewPalette(palette, mode) {
    const grid = get('materialGrid');
    grid.dataset.mode = mode;
    for (const [part, color] of Object.entries(palette)) {
      const end = color.mode === 'solid' ? color.start : color.end;
      grid.style.setProperty('--' + part + '-ink', 'linear-gradient(90deg, ' + color.start + ', ' + end + ')');
    }
    const presets = get('materialPalettes');
    presets.parentElement.hidden = !['solid', 'gradient'].includes(mode);
    presets.dataset.mode = mode;
  }

  class Studio {
    constructor({ designs, render, change, insert, enqueue, materialBlocks }) {
      this.designs = designs;
      this.materialBlocks = materialBlocks;
      this.render = render;
      this.layout = designs.layouts[0].id;
      this.materialLayout = this.layout;
      this.decorations = decorationControls(get('panelDecorations'), designs);
      this.decorations.restore(this.layout);
      this.materialColors = colorControl(get('materialColors'), () => (l10n.caption(l10n.t("materials.material"))), true);
      const [, start, end] = designs.palettes[0];
      this.materialColors.restore({ mode: 'gradient', start, end });
      this.addLayouts(change);
      this.addPalettes();
      this.addCategories();
      get('materialInsert').onclick = () => insert(this.block());
      get('materialQueue').onclick = () => enqueue(this.block());
      get('panelMaterials').oninput = () => this.preview();
    }

    addLayouts(change) {
      const list = get('layoutChoices');
      for (const layout of this.designs.layouts) {
        const button = tile(() => l10n.caption(layout.name), layout.icon || '●  ●  ●', () => {
          this.restoreLayout(layout.id);
          change();
        });
        button.style.setProperty('--ink', layout.color || 'var(--accent-hover)');
        list.append(button);
      }
      highlight(list, list.firstChild);
    }

    restoreLayout(id) {
      const currentId = LEGACY_LAYOUTS[id] || id;
      const index = this.designs.layouts.findIndex(layout => layout.id === currentId);
      const layout = this.designs.layouts[index];
      this.layout = layout.id;
      this.materialLayout = layout.id;
      this.decorations.style(layout.id);
      l10n.text(get('layoutName'), () => (l10n.caption(layout.name) + ' · ' + layout.id));
      const list = get('layoutChoices');
      highlight(list, list.children[index]);
    }

    addCategories() {
      const kinds = get('materialKinds');
      for (const kind of ['邊框', '分隔線', '漸層文字']) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.kind = kind;
        button.onclick = () => {
          highlight(kinds, button);
          this.addTiles(this.designs.materials.filter(entry => entry.kind === kind));
        };
        kinds.append(button);
      }
      this.refreshCatalog({ kind: '邊框' });
    }

    refreshCatalog(selected) {
      this.decorations.reload();
      for (const button of get('materialKinds').children) {
        const { kind } = button.dataset;
        const count = this.designs.materials.filter(entry => entry.kind === kind).length;
        l10n.text(button, () => ((kind === '漸層文字' ? l10n.t("materials.heading-text") : l10n.caption(kind)) + ' · ' + count));
        if (kind === selected.kind) button.click();
      }
    }

    addTiles(options) {
      const grid = get('materialGrid');
      const tiles = options.map((design, index) => {
        const prefix = String(index + 1).padStart(TILE_NUMBER_WIDTH, '0');
        const caption = () => (design.custom ? l10n.t("materials.my-2") : prefix) + '  /  ' +
          (design.custom ? materialName(design) : l10n.caption(materialName(design)));
        const button = tile(caption, materialSample(design), () => {
          this.selected = design;
          highlight(grid, button);
          this.preview();
        });
        return button;
      });
      grid.replaceChildren(...tiles);
      grid.scrollTop = 0;
      grid.parentElement.scrollTop = 0;
      tiles[0].click();
    }

    addPalettes() {
      for (const [name, start, end] of this.designs.palettes) {
        const button = document.createElement('button');
        button.type = 'button';
        l10n.attr(button, "title", () => l10n.caption(name));
        l10n.attr(button, 'aria-label', () => l10n.caption(name));
        button.style.setProperty('--start', start);
        button.style.setProperty('--end', end);
        button.onclick = () => {
          const current = this.materialColors.read();
          this.materialColors.restore({ ...current, start, end: current.mode === 'solid' ? current.end : end });
          this.preview();
        };
        get('materialPalettes').append(button);
      }
    }

    prepare(selection, layout = this.layout) {
      this.materialLayout = LEGACY_LAYOUTS[layout] || layout;
      if (selection && !/[\r\n]/.test(selection)) {
        get('materialTitle').value = selection;
        get('materialKinds').lastChild.click();
      }
      l10n.text(get('materialInsert'), () => (selection ? l10n.t("app.replace-selection") : l10n.t("app.insert-at-cursor")));
    }

    materialOptions() {
      return {
        ...this.materialColors.read(), layout: this.materialLayout,
        title: get('materialTitle').value, body: get('materialBody').value,
      };
    }

    block() {
      const options = this.materialOptions();
      const text = this.designs.buildMaterial(this.selected, options);
      const blocks = this.materialBlocks(this.selected, options);
      return { id: 'material', title: materialName(this.selected), blocks, text, inline: false, sel: [text.length, text.length] };
    }

    preview() {
      const { kind } = this.selected;
      const options = this.materialOptions();
      const text = this.designs.buildMaterial(this.selected, options);
      previewPalette(this.designs.materialPalette(options), options.mode);
      const style = get('materialStyleName');
      style.hidden = options.mode !== FOLLOW_STYLE;
      if (!style.hidden) {
        const layout = this.designs.layouts.find(entry => entry.id === options.layout);
        l10n.text(style, () => (l10n.t("materials.use-the-default-colors-of-value", [l10n.caption(layout.name)])));
      }
      get('materialTitle').closest('label').hidden = kind === '分隔線';
      get('materialBody').closest('label').hidden = kind !== '邊框';
      get('materialPreview').innerHTML = this.render(text).html;
      l10n.text(get('materialName'), () => this.selected.custom ? materialName(this.selected) : l10n.caption(materialName(this.selected)));
      get('removeMaterial').hidden = !this.selected.custom;
      l10n.text(get('materialHint'), () => (text ? l10n.t("materials.will-generate-value-characters-plain-bbcode", [text.length]) : l10n.t("materials.enter-heading-text-first")));
      get('materialInsert').disabled = !text;
      get('materialQueue').disabled = !text;
    }
  }

  function materialName(design) {
    return design.name === '純漸層' ? l10n.t("materials.plain-text") : design.name;
  }

  Object.assign(Studio, { colorControl, decorationControls, dividerGroups });
  global.OsuStudio = Studio;
})(window);
