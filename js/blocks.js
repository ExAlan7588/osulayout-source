(function (global, tree, imagemap, designs) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const TYPES = {
    text: '文字', image: '圖片／封面', link: '連結', bn: 'BN 名單', mods: 'Mods 名單',
    difficulty: '難度徽章', divider: designs.DECORATION_NAMES.divider, notice: 'Notice 外框', raw: '自訂 BBCode',
  };
  const MORE_BLOCKS = {
    title: '標題', ...designs.DECORATION_NAMES,
    difficulty: TYPES.difficulty, bn: TYPES.bn, mods: TYPES.mods, raw: TYPES.raw,
  };
  const GAP = '\n\n';
  const PLAIN = /[\[\]]/g;
  const plain = text => text.replace(PLAIN, mark => mark === '[' ? '［' : '］');

  function make(type, options = {}) {
    return {
      type, name: TYPES[type], value: '', title: '', center: ['image', 'link'].includes(type),
      hidden: false, size: '', color: '', links: type === 'bn', gap: GAP,
      ...(type === 'notice' ? { children: [] } : {}), ...options,
    };
  }

  const IMAGE = /^(?:\[centre\])?(?:\[url=(https?:\/\/[^\[\]\s<>"']+)\])?\[img\](https?:\/\/[^\[\]\s<>"']+)\[\/img\](?:\[\/url\])?(?:\[\/centre\])?$/;

  function parseBlock({ value, gap }) {
    const map = imagemap.parse(value);
    if (map) {
      const block = make('image', { ...map, gap: gap || GAP, sourceGap: Boolean(gap) });
      if (format(block) === value) return block;
    }
    const image = IMAGE.exec(value);
    if (image && URL.canParse(image[2]) && (!image[1] || URL.canParse(image[1]))) {
      const block = make('image', { value: image[2], href: image[1] || '', center: value.startsWith('[centre]'), gap: gap || GAP, sourceGap: Boolean(gap) });
      if (format(block) === value) return block;
    }
    return parseTextBlock(value, gap);
  }

  const SIZED_TEXT = /^\[size=(50|85|100|125|150|200)\]([\s\S]+)\[\/size\]$/;
  const COLORED_TEXT = /^\[color=(#[\da-fA-F]{6})\]([^\[\]]+)\[\/color\]$/;

  function parseTextBlock(value, gap) {
    const sized = SIZED_TEXT.exec(value);
    const body = sized?.[2] ?? value;
    const colored = COLORED_TEXT.exec(body);
    const text = colored?.[2] ?? body;
    if (/[\[\]]/.test(text)) return make('raw', { name: '原文區塊', value, gap });
    return make('text', { value: text, gap, size: sized?.[1] ?? '', color: colored?.[1] ?? '' });
  }

  function separateCover(block) {
    if (block.type !== 'raw' || block.center || block.size || block.color) return [block];
    const boundary = block.value.search(/\[notice\]/i);
    if (boundary <= 0) return [block];
    const cover = parseBlock({ value: block.value.slice(0, boundary), gap: '' });
    if (cover.type !== 'image') return [block];
    return [{ ...cover, gap: '', hidden: block.hidden }, { ...block, value: block.value.slice(boundary) }];
  }

  function panelItems(opts, { cover, rows, mods, bn }, templates) {
    const difficulties = opts.difficulties ?? templates.getDifficultyPreset('standard-six');
    return {
      cover: cover && panelCoverBlock(cover, opts),
      difficulty: rows && make('difficulty', {
        difficulties, mode: opts.mode, display: opts.display, center: Boolean(opts.centerDifficulties),
        value: difficulties.map(item => item.name).join('\n'),
      }),
      mods: mods && make('mods', { value: opts.modsText, links: opts.modsLinks }),
      bn: bn && make('bn', { value: opts.bnText, links: opts.bnLinks }),
    };
  }

  function panelBlocks(opts, templates) {
    const items = panelItems(opts, templates.panelSections(opts), templates);
    const resources = [['Music Video', opts.mv], ['Hitsounds', opts.hitsounds], ['Background', opts.bg]];
    const links = resources.filter(([, url]) => url?.trim()).map(([title, url]) =>
      make('link', { title, name: title, value: templates.normalizeUrl(url) }));
    return [
      items.cover,
      opts.title?.trim() && make('text', { value: opts.title, name: '譜面標題', size: '150', center: Boolean(opts.centerTitle) }),
      opts.message?.trim() && make('text', { value: opts.message, center: Boolean(opts.centerMessage) }),
      items.difficulty, ...links, items.mods, items.bn,
    ].filter(Boolean);
  }

  function ungroupPanel(panel, templates) {
    const opts = panelOptions(panel);
    const sections = templates.panelSections(opts);
    const items = panelItems(opts, sections, templates);
    const links = sections.links && make('resources', {
      name: '作品連結', value: sections.links, mv: opts.mv, hitsounds: opts.hitsounds,
      bg: opts.bg, center: opts.layout === 'Classic',
    });
    const parts = { ...items, ...designs.panelFields(opts, sections), links };
    const children = designs.panelOrder(opts).map(key => parts[key]).filter(part => part?.value)
      .map(part => make(part.type, part));
    const body = panel.notice === false || !children.length ? children : [make('notice', { children })];
    const bn = items.bn && make('notice', { compact: true, children: [items.bn] });
    const output = [items.cover, ...body, bn].filter(Boolean);
    return output.map((block, index) => {
      const adjacent = block === items.cover || output[index + 1] === bn && bn;
      return adjacent && index < output.length - 1 ? { ...block, gap: '\n' } : block;
    });
  }

  function panelCoverBlock(value, { coverUrl, coverRegions }) {
    const block = parseBlock({ value, gap: GAP });
    const regions = coverUrl && coverRegions?.length ? coverRegions : block.regions;
    return { ...block, regions, sourceGap: false };
  }

  function materialBlocks(design, options) {
    const framed = design.kind === '邊框';
    const children = designs.materialRows(design, options).map(row => make(row.type, { ...row, center: !framed }));
    return framed ? [make('notice', { children, center: true })] : children;
  }

  const webAddress = imagemap.webAddress;

  function difficultyItems(block, templates) {
    const saved = block.difficulties ?? [];
    if (saved.map(item => item.name).join('\n') === block.value) return saved;
    // Older drafts stored a list of names separately from the original map data.
    const names = block.value.split(/\r?\n/).map(templates.cleanDiffName).filter(Boolean);
    const available = new Map();
    for (const item of saved) {
      const name = templates.cleanDiffName(item.name);
      if (!available.has(name)) available.set(name, []);
      available.get(name).push(item);
    }
    return names.map(name => {
      const matches = available.get(name);
      return matches?.length ? matches.shift() : { name };
    });
  }

  function imageCode({ value, href, regions }) {
    if (imagemap.hasRegions(regions)) return imagemap.build(value, regions);
    const image = '[img]' + webAddress(value) + '[/img]';
    return href ? '[url=' + webAddress(href) + ']' + image + '[/url]' : image;
  }

  const encoders = {
    text: block => plain(block.value),
    divider: block => plain(block.value),
    image: imageCode,
    link: block => '[url=' + webAddress(block.value) + ']' + paint(plain(block.title || block.value), block.color) + '[/url]',
    bn: (block, templates) => templates.buildBnBody(block.value, block.links, block.color),
    mods: (block, templates) => templates.buildModsBlock(block.value, block.links, block.color),
    difficulty: (block, templates) => templates.difficultyRows(difficultyItems(block, templates), block.mode, block.display).join('\n'),
    panel: block => block.value,
    resources: block => block.value,
    raw: block => block.value,
  };

  function content(block, templates) {
    if (!block.value && block.type === 'link' && block.title) throw l10n.error(() => (l10n.t("blocks.enter-a-link-url")));
    if (!block.value) return '';
    if (!Object.hasOwn(encoders, block.type)) throw l10n.error(() => (l10n.t("blocks.unsupported-block-value", [block.type])));
    return encoders[block.type](block, templates);
  }

  function paint(text, color) {
    return color ? `[color=${color}]${text}[/color]` : text;
  }

  function format(block, templates) {
    return styled(block, content(block, templates));
  }

  function styled(block, value) {
    let text = value;
    if (!text) return '';
    if (!['link', 'bn', 'mods'].includes(block.type)) text = designs.paintMaterial(text, block);
    if (block.size) text = `[size=${block.size}]${text}[/size]`;
    if (block.center) text = `[centre]${text}[/centre]`;
    return text;
  }

  function included(block) {
    if (block.hidden) return false;
    if (block.type === 'notice') return block.children.some(included);
    return Boolean(block.value || (block.type === 'link' && block.title));
  }
  const attachedCover = block => block.type === 'image' && block.gap === '';

  function moveBlocks(blocks, { from, to }, move) {
    const hasSpacingSlot = block => included(block) && !attachedCover(block);
    const slots = blocks.filter(hasSpacingSlot).values();
    return move(blocks, from, to).map(block => {
      if (!hasSpacingSlot(block)) return block;
      const { gap } = slots.next().value;
      return block.gap === gap ? block : { ...block, gap };
    });
  }

  function noticeTags(block) {
    const layout = block.compact ? '[notice]\0[/notice]' : '[notice]\n\0\n[/notice]';
    return styled(block, layout).split('\0');
  }

  function originalSpacing(previous) {
    if (!previous || attachedCover(previous)) return '';
    return previous.gap || GAP;
  }

  const startsNotice = block => block.type === 'notice' || (block.type === 'raw' && /^(?:\[centre\])?\[notice\]/i.test(block.value));
  const stackable = block => ['image', 'notice', 'panel'].includes(block.type);

  function coverSpacing(previous, next) {
    if (previous?.type !== 'image' || previous.gap !== GAP || previous.sourceGap) return originalSpacing(previous);
    if (!startsNotice(next)) return GAP;
    return previous.center || imagemap.hasRegions(previous.regions) ? '\n' : '';
  }

  function spacing(previous, next) {
    const gap = coverSpacing(previous, next);
    if (gap !== GAP || previous.sourceGap || !stackable(previous)) return gap;
    return stackable(next) || startsNotice(next) ? '\n' : gap;
  }

  // Upgrade only when an older editor would have produced the exact saved text.
  function matchesPreviousSpacing(draft, items, templates) {
    return [coverSpacing, originalSpacing].some(between => compose(items, templates, between).text === draft.text);
  }

  // Only leaves own preview ranges. Count the enclosing tags in each child's offset.
  function compose(blocks, templates, between = spacing) {
    const { roots } = tree.outline(blocks);
    const ranges = [];
    function renderRows(rows, offset) {
      let text = '';
      let previous;
      for (const row of rows) {
        const { block, index, muted } = row;
        if (muted) continue;
        const separator = between(previous, block);
        const start = offset + text.length + separator.length;
        const value = renderRow(row, start);
        if (!value) continue;
        if (block.type !== 'notice') ranges.push({ index, start, end: start + value.length });
        text += separator + value;
        previous = block;
      }
      return text;
    }
    function renderRow({ block, children }, start) {
      if (block.type !== 'notice') return format(block, templates);
      const [open, close] = noticeTags(block);
      const body = renderRows(children, start + open.length);
      return body && open + body + close;
    }
    return { text: renderRows(roots, 0), ranges };
  }

  function join(blocks, templates) {
    return compose(blocks, templates).text;
  }

  function updateFields(block, value, change) {
    const { label, href, color, image } = change;
    if (block.type === 'raw') {
      const marker = '\0';
      const original = format({ ...block, value: marker });
      const offset = original.indexOf(marker);
      const suffix = original.length - offset - marker.length;
      return { ...block, value: value.slice(offset, value.length - suffix) };
    }
    if (href && !/^https?:\/\//i.test(href)) return null;
    if (block.type === 'image') return { ...block, value: label, href };
    if (image || !['text', 'link'].includes(block.type)) return null;
    const type = href ? 'link' : 'text';
    const name = type === block.type ? block.name : TYPES[type];
    return { ...block, type, name, color, title: href ? label : '', value: href || label };
  }

  function editBlocks(blocks, change, templates) {
    const { text, ranges } = compose(blocks, templates);
    const range = ranges.find(part => part.start <= change.start && part.end >= change.end);
    if (!range || text !== change.source) throw l10n.error(() => (l10n.t("blocks.unable-to-identify-a-single-block")));
    const { start, end, index } = range;
    const value = text.slice(start, change.start) + change.text + text.slice(change.end, end);
    const row = tree.outline(blocks).rows[index];
    const { block } = row;
    const updated = updateFields(block, value, change);
    if (updated && format(updated, templates) === value) {
      return { index, blocks: tree.replace(blocks, row, [updated]) };
    }
    const raw = make('raw', { name: '原文區塊', value, gap: block.gap });
    return { index, blocks: tree.replace(blocks, row, [raw]), converted: block.type !== 'raw', name: block.name };
  }

  function action(icon, title, handler) {
    const button = document.createElement('button');
    button.type = 'button';
    l10n.attr(button, "title", () => (title));
    l10n.attr(button, 'aria-label', () => (title));
    button.className = 'btn block-action';
    button.onclick = handler;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.classList.add('icon');
    svg.setAttribute('aria-hidden', 'true');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '#i-' + icon);
    svg.append(use);
    button.append(svg);
    return button;
  }

  function selectedBadge({ checked, item }, mode) {
    return checked && (!item.mode || mode === 'all' || item.mode === mode);
  }

  function panelOptions(panel) {
    const { mode, badges, ...fields } = panel;
    const selected = badges.entries.filter(row => selectedBadge(row, mode));
    return { ...fields, mode, difficulties: selected.map(row => row.item) };
  }

  function badgeRows(panel) {
    return panel.badges.entries.filter(row => selectedBadge(row, panel.mode)).map(({ item, ...source }) => ({ ...item, source }));
  }

  function badgeChanges(panel, patch) {
    const { badges, mode } = panel;
    if (patch.mode) return { mode: patch.mode, badges: { ...badges, mode: patch.mode } };
    if (patch.display) return { display: patch.display };
    if (Object.hasOwn(patch, 'centerDifficulties')) return { centerDifficulties: patch.centerDifficulties };
    const visible = patch.difficulties.map(({ source, ...item }) => {
      const entry = source ?? { original: item, extra: true, checked: true };
      return { ...entry, item };
    });
    let next = 0;
    const entries = badges.entries.flatMap(row => {
      if (!selectedBadge(row, mode)) return [row];
      return next < visible.length ? [visible[next++]] : [];
    });
    return { badges: { ...badges, edited: true, entries: [...entries, ...visible.slice(next)] } };
  }

  function panelBlock(panel, render) {
    const value = render(panelOptions(panel));
    return make('panel', { name: '譜面面板', panel, value });
  }

  function previousNotice(block) {
    if (!['bn', 'difficulty'].includes(block.type) || !block.value.trim()) return block;
    const compact = block.type === 'bn';
    const child = { ...block, center: false, size: '', color: compact ? block.color : '', gap: GAP };
    return make('notice', {
      children: [child], gap: block.gap, compact, center: block.center, size: block.size, color: compact ? '' : block.color,
    });
  }

  function restoreBlockName(block) {
    if (block.type === 'notice') return { ...block, children: block.children.map(restoreBlockName) };
    if (block.type !== 'text' || !['譜面介紹', '介紹或留言'].includes(block.name)) return block;
    return { ...block, name: TYPES.text };
  }

  function savedBlocks(draft, templates) {
    const items = draft.blocks.map(restoreBlockName).flatMap(separateCover);
    // Restore implicit frames only when they reproduce the exact saved BBCode.
    if (!draft.text?.includes('[notice]') || items.some(block => block.type === 'notice')) return items;
    if (!items.some(block => ['bn', 'difficulty'].includes(block.type))) return items;
    const framed = items.map(previousNotice);
    return compose(framed, templates, originalSpacing).text === draft.text ? framed : items;
  }

  function quickBlocks(id, { names, mode, url }, text) {
    if (id === 'cover') return [make('image', { value: url })];
    if (id === 'difficulty') return [make('difficulty', { value: names.join('\n'), mode })];
    if (id !== 'notice') return null;
    const body = text.slice('[notice]\n'.length, -'\n[/notice]'.length);
    const children = body.split(GAP).map(value => parseBlock({ value, gap: GAP }));
    return [make('notice', { children })];
  }

  function documentBlocks(draft, { renderPanel, paragraphs, templates }) {
    if (draft.blocks) return savedBlocks(draft, templates);
    if (draft.text && draft.panel?.badges && draft.panel.layout !== 'Collab') {
      const block = panelBlock(draft.panel, renderPanel);
      if (block.value === draft.text) return [block];
    }
    return paragraphs(draft.text).map(parseBlock).flatMap(separateCover);
  }

  function summary(block) {
    if (block.type === 'notice') return block.children.length ? l10n.t("blocks.value-blocks-drag-here-to-add", [block.children.length]) : l10n.t("blocks.drag-blocks-here");
    if (block.type === 'panel') {
      const { title, difficulties } = panelOptions(block.panel);
      return title || difficulties.map(item => item.name).join(' · ') || l10n.t("app.custom-panel");
    }
    if (block.type === 'link') return block.title || block.value;
    const text = block.value.replace(/\[img\][^[]*\[\/img\]/gi, '').replace(/\[\/?[a-z]+(?:=[^\]]+)?\]/gi, '');
    return text.trim().replace(/\s+/g, ' ') || (block.value ? block.name : l10n.t("blocks.not-filled-in"));
  }

  const ICONS = {
    text: 'text', image: 'image', link: 'link', bn: 'award', mods: 'user', difficulty: 'map',
    divider: 'centre', raw: 'doc', panel: 'template', notice: 'notice', resources: 'link',
  };

  const NOTICE_EDGE = 0.2;
  function placement(rows, { from, to, fraction }) {
    const target = rows[to];
    if (tree.contains(rows[from].path, target.path)) return null;
    if (target.block.type !== 'notice') return from > to ? 'before' : 'after';
    if (fraction < NOTICE_EDGE) return 'before';
    if (fraction > 1 - NOTICE_EDGE) return 'after';
    return 'inside';
  }

  class Blocks {
    constructor({ root, templates, bbcode, reorder, designs, studio, sync, pickImage, editPanel, refreshRaw, BadgeEditor, PanelEditor, colors }) {
      this.templates = templates;
      this.bbcode = bbcode;
      this.sync = sync;
      this.refreshRaw = refreshRaw;
      this.pickImage = pickImage;
      this.renderPanel = options => designs.styledSections(templates, options);
      this.get = id => root.querySelector('#' + id);
      this.list = this.get('blockList');
      this.fields = this.get('blockFields');
      this.panelFields = this.get('panelFields');
      this.badges = new BadgeEditor({ get: this.get, templates, reorder, action, colors, change: patch => this.changeBadges(patch) });
      this.moveList = (list, indices) => moveBlocks(list, indices, reorder.move);
      const selector = this.get('blockType');
      selector.replaceChildren(...Object.entries(MORE_BLOCKS).map(([key, label]) => l10n.option(() => l10n.caption(label), key)));
      selector.selectedIndex = -1;
      this.dividerGroups = () => studio.dividerGroups(designs);
      this.get('blockDivider').replaceChildren(...this.dividerGroups());
      this.colors = studio.colorControl(this.get('blockColors'), () => (l10n.caption(l10n.t("app.block"))));
      this.panelEditor = new PanelEditor({
        get: this.get, designs, studio, reorder, action, change: patch => this.changePanel(patch),
      });
      this.get('editPanel').onclick = () => editPanel(this.rows[this.index].block.panel, this.index);
      this.bind(reorder);
    }

    bind(reorder) {
      reorder.bind(this.list, {
        item: '.block-row', handle: '.block-handle, .block-title',
        placement: position => placement(this.rows, position),
        onMove: (from, to, where) => this.move(from, to, where),
        onArrow: (from, key) => this.arrow(from, key),
      });
      this.get('blockType').onchange = event => {
        const type = event.target.value;
        event.target.selectedIndex = -1;
        if (type) this.add(type);
      };
      this.get('blockAdd').onclick = () => this.add('text');
      this.get('blockDivider').oninput = event => {
        const option = event.target.selectedOptions[0];
        this.update({ name: option.dataset.saved ?? option.parentElement.label, value: option.value });
      };
      this.get('blockDividerAfter').onclick = () => this.insertDivider();
      this.get('blockAddNotice').onclick = () => this.add('notice');
      this.get('noticeChild').onchange = event => this.move(Number(event.target.value), this.index, 'inside');
      this.get('leaveNotice').onclick = () => this.move(this.index, this.rows[this.index].parent, 'after');
      this.get('unwrapNotice').onclick = () => this.remove(this.index);
      this.get('noticeText').onclick = () => this.addInside();
      this.get('blockAddLink').onclick = () => this.add('link');
      this.get('blockAddImage').onclick = () => this.pickImage({
        initial: '', submitLabel: () => (l10n.t("app.add-blocks")), onPick: url => this.add('image', url),
      });
      this.get('blockPickImage').onclick = () => this.insertImage();
      this.get('toggleRaw').onclick = () => this.expandRaw(this.fields.hidden);
      this.fields.addEventListener('input', event => {
        const input = event.target;
        if (this.colors.root.contains(input)) return this.update(designs.colorStyle(this.colors.read()));
        if (!input.name) return;
        const value = input.type === 'checkbox' ? input.checked : input.value;
        if (this.get('blockResources').contains(input)) {
          const next = { ...this.rows[this.index].block, [input.name]: value };
          return this.update({ [input.name]: value, value: this.templates.resourceLinks(next) });
        }
        this.update({ [input.name]: value });
      });
      this.get('clearBlockColor').onclick = () => this.setColor('');
    }

    parse(draft) {
      return documentBlocks(draft, { renderPanel: this.renderPanel, paragraphs: this.bbcode.paragraphs, templates: this.templates });
    }

    refreshMaterials() {
      this.panelEditor.decorations.reload();
      const select = this.get('blockDivider');
      select.replaceChildren(...this.dividerGroups());
      const block = this.rows[this.index]?.block;
      if (block?.type === 'divider') this.selectDivider(block);
    }

    selectDivider({ name, value }) {
      const select = this.get('blockDivider');
      select.querySelector('[data-saved]')?.remove();
      const match = [...select.options].find(option => option.value === value && option.parentElement.label === name);
      if (match) {
        match.selected = true;
        return;
      }
      const saved = l10n.option(() => (l10n.t("blocks.draft-value", [value])), value);
      saved.dataset.saved = name;
      select.add(saved);
      saved.selected = true;
    }

    open(draft, index = 0) {
      this.show(this.parse(draft), index, false);
      if (draft.blocks && this.compiled && this.compiled.text !== draft.text) {
        if (matchesPreviousSpacing(draft, this.blocks, this.templates)) {
          this.sync({ text: this.compiled.text, blocks: this.blocks });
        }
      }
    }

    expandRaw(visible) {
      this.fields.hidden = !visible;
      l10n.text(this.get('toggleRaw'), () => (visible ? l10n.t("blocks.hide-block-source") : l10n.t("blocks.edit-block-source")));
      this.get('toggleRaw').setAttribute('aria-expanded', String(visible));
    }

    changeBadges(patch) {
      const { block } = this.rows[this.index];
      if (block.type !== 'panel') return this.update(patch);
      this.changePanel(badgeChanges(block.panel, patch));
    }

    changePanel(patch) {
      const current = this.rows[this.index].block.panel;
      const panel = { ...current, ...patch };
      try {
        const { value } = panelBlock(panel, this.renderPanel);
        this.update({ value, panel });
      } catch (error) {
        this.invalid(error);
      }
    }

    editPanel(panel) {
      this.panelEditor.open(panel);
      const badges = this.get('blockBadges');
      this.get('panelBadges').append(badges);
      badges.hidden = false;
      this.badges.open(panel, badgeRows(panel));
    }

    insertImage() {
      const field = this.get('blockValue');
      const raw = this.rows[this.index].block.type === 'raw';
      const { selectionStart, selectionEnd } = field;
      this.pickImage({
        initial: raw ? '' : field.value, submitLabel: () => (raw ? l10n.t("blocks.insert-image") : l10n.t("blocks.apply-image")),
        onPick: url => {
          if (raw) field.setRangeText(`[img]${url}[/img]`, selectionStart, selectionEnd, 'end');
          else field.value = url;
          this.update({ value: field.value });
          field.focus();
        },
      });
    }

    move(from, to, placement) {
      const result = tree.move(this.blocks, { source: this.rows[from], target: this.rows[to], placement }, this.moveList);
      this.show(result.blocks, result.index);
      this.list.children[result.index].querySelector('.block-title').focus({ preventScroll: true });
    }

    arrow(index, key) {
      const { path, parent } = this.rows[index];
      if (key === 'ArrowLeft' && parent !== null) return this.move(index, parent, 'after');
      const siblings = this.rows.filter(row => row.parent === parent);
      const next = key === 'ArrowDown' || key === 'ArrowRight';
      const target = siblings[path.at(-1) + (next ? 1 : -1)];
      if (target) this.move(index, target.index, next ? 'after' : 'before');
    }

    replaceAt(index, items) {
      return tree.replace(this.blocks, this.rows[index], items);
    }

    divider(side) {
      const group = this.get('blockDivider').querySelector('optgroup[data-side="' + side + '"]');
      return make('divider', { name: group.label, center: true, value: group.firstElementChild.value });
    }

    insertDivider() {
      const { index, block } = this.rows[this.index];
      this.show(this.replaceAt(index, [block, this.divider('divider')]), index + 1);
      this.focusField('divider');
    }

    createBlock(type, value) {
      if (Object.hasOwn(designs.DECORATION_NAMES, type)) return this.divider(type);
      if (type === 'title') return make('text', { name: MORE_BLOCKS.title, value, center: true, ...designs.TITLE_STYLE });
      return make(type, { value });
    }

    add(type, value = '') {
      const block = this.createBlock(type, value);
      this.show([...this.blocks, block], this.rows.length);
      this.focusField(block.type);
    }

    focusField(type) {
      if (type === 'difficulty') return this.get('blockBadgeList').querySelector('input').focus();
      if (type === 'resources') return this.get('blockResources').querySelector('input').focus();
      const fields = { panel: 'inlineTitle', notice: 'noticeText', link: 'blockTitle', divider: 'blockDivider' };
      this.get(fields[type] ?? 'blockValue').focus();
    }

    addInside() {
      const { index, block } = this.rows[this.index];
      const notice = { ...block, children: [make('text'), ...block.children] };
      this.show(this.replaceAt(index, [notice]), index + 1);
      this.focusField('text');
    }

    update(patch) {
      const { block } = this.rows[this.index];
      const item = { ...block, ...patch };
      this.blocks = this.replaceAt(this.index, [item]);
      this.rows = tree.outline(this.blocks).rows;
      this.list.children[this.index].replaceWith(this.row(this.rows[this.index]));
      this.preview();
    }

    select(index) {
      this.index = index;
      for (const child of this.list.children) child.classList.toggle('selected', child === this.list.children[index]);
      const row = this.rows[index];
      const { block } = row;
      this.get('blockParent').hidden = row.parent === null;
      this.panelFields.hidden = block.type !== 'panel';
      this.get('noticeFields').hidden = block.type !== 'notice';
      this.fields.hidden = ['panel', 'notice'].includes(block.type);
      this.get('rawHelp').hidden = block.type !== 'raw';
      if (block.type === 'panel') this.editPanel(block.panel);
      else if (block.type === 'notice') this.editNotice(row);
      else this.edit(block);
      if (block.type === 'raw') {
        this.expandRaw(!block.value);
        this.refreshRaw();
      }
      this.list.children[index].scrollIntoView({ block: 'nearest' });
    }

    editNotice(parent) {
      const choices = this.rows.filter(row => !tree.contains(row.path, parent.path) && row.parent !== parent.index);
      const selector = this.get('noticeChild');
      const prompt = l10n.option(() => (choices.length ? l10n.t("blocks.add-an-existing-block") : l10n.t("blocks.no-other-blocks")), '');
      prompt.disabled = prompt.hidden = true;
      const options = choices.map(({ block, index }) => l10n.option(() => ((index + 1) + '. ' + l10n.caption(block.name) + ' · ' + summary(block)), index));
      selector.replaceChildren(prompt, ...options);
      selector.selectedIndex = 0;
      selector.disabled = !choices.length;
    }

    locate(start) {
      const range = this.ranges.find(part => part.start <= start && start < part.end);
      if (!range) return;
      this.select(range.index);
      this.list.children[range.index].querySelector('.block-title').focus({ preventScroll: true });
    }

    row({ block, index, path, muted }) {
      const row = document.createElement('div');
      row.className = 'block-row';
      row.classList.toggle('notice-row', block.type === 'notice');
      row.classList.toggle('notice-child', path.length > 1);
      row.style.setProperty('--depth', path.length - 1);
      row.classList.toggle('selected', index === this.index);
      row.classList.toggle('muted', muted);
      const select = () => this.select(index);
      const grip = action('grip', () => (l10n.t("blocks.drag-to-reorder-or-use-alt")), select);
      grip.classList.add('block-handle');
      const name = action(ICONS[block.type], () => (l10n.t("blocks.edit-item-value-value", [index + 1, l10n.caption(block.name)])), select);
      name.classList.add('block-title');
      const caption = document.createElement('span');
      l10n.text(caption, () => (l10n.caption(block.name)));
      const excerpt = document.createElement('small');
      l10n.text(excerpt, () => (summary(block)));
      caption.append(excerpt);
      name.append(caption);
      row.ondblclick = event => {
        if (!event.target.closest('.block-title')) return;
        if (block.type === 'raw') this.expandRaw(true);
        this.focusField(block.type);
      };
      row.append(grip, name,
        action(block.hidden ? 'eye-off' : 'eye', () => (block.hidden ? l10n.t("blocks.show-block") : l10n.t("blocks.hide-block")), () => this.show(this.replaceAt(index, [{ ...block, hidden: !block.hidden }]), index)),
        action('copy', () => (l10n.t("blocks.duplicate-block")), () => this.show(this.replaceAt(index, [block, { ...block }]), index + tree.outline([block]).rows.length)),
        action('delete', () => (block.type === 'notice' ? l10n.t("blocks.remove-the-frame-and-keep-its") : l10n.t("blocks.remove-block")), () => this.remove(index)),
      );
      return row;
    }

    remove(index) {
      const previous = this.blocks;
      const row = this.rows[index];
      const remaining = row.block.type === 'notice' ? tree.unwrap(previous, row) : this.replaceAt(index, []);
      this.show(remaining, index);
      const undo = this.get('undoBlock');
      undo.hidden = false;
      undo.onclick = () => this.show(previous, index);
    }

    show(blocks, index, changed = true) {
      this.blocks = blocks;
      this.rows = tree.outline(blocks).rows;
      this.index = Math.min(index, Math.max(0, this.rows.length - 1));
      this.list.replaceChildren(...this.rows.map(row => this.row(row)));
      l10n.text(this.get('blockCount'), () => (this.rows.length));
      this.get('blockParent').hidden = this.get('noticeFields').hidden = true;
      this.get('blockEmpty').hidden = Boolean(blocks.length);
      this.fields.hidden = this.panelFields.hidden = this.get('rawHelp').hidden = true;
      this.preview(changed);
      if (blocks.length) this.select(this.index);
    }

    edit(block) {
      const isUrl = ['image', 'link'].includes(block.type);
      this.get('blockResources').hidden = block.type !== 'resources';
      this.get('badgeSlot').after(this.get('blockBadges'));
      this.get('blockReplaceCollage').hidden = block.type !== 'image';
      this.get('blockPickImage').hidden = !['image', 'raw'].includes(block.type);
      l10n.text(this.get('blockPickImage'), () => (block.type === 'raw' ? l10n.t("blocks.insert-image-at-cursor") : l10n.t("blocks.choose-an-image-or-beatmap-cover")));
      this.editColors(block);
      this.get('blockTitle').closest('label').hidden = block.type !== 'link';
      this.editImageRegions(block);
      this.get('blockDivider').closest('label').hidden = block.type !== 'divider';
      this.get('blockDividerAfter').hidden = block.type !== 'text';
      this.get('blockBold').closest('label').hidden = block.type !== 'text';
      this.get('blockValue').closest('label').hidden = ['divider', 'difficulty', 'resources'].includes(block.type);
      const credits = ['bn', 'mods'].includes(block.type);
      this.get('blockLinks').closest('label').hidden = !credits;
      this.get('blockPlayers').hidden = !credits;
      this.get('blockBadges').hidden = block.type !== 'difficulty';
      if (block.type === 'difficulty') this.badges.open(block, difficultyItems(block, this.templates));
      l10n.text(this.get('blockLabel'), () => (isUrl ? l10n.t("blocks.value-url", [l10n.caption(block.name)]) : l10n.caption(block.name)));
      l10n.attr(this.get('blockValue'), "placeholder", () => (isUrl ? 'https://…' : l10n.t("blocks.enter-content")));
      this.fillFields(block);
      if (block.type === 'divider') this.selectDivider(block);
    }

    setColor(color) {
      this.update({ color, gradient: null });
      this.editColors(this.rows[this.index].block);
    }

    editColors(block) {
      const supportsGradient = ['text', 'divider'].includes(block.type);
      this.get('blockStyle').hidden = ['image', 'resources'].includes(block.type);
      this.get('blockSolid').hidden = supportsGradient;
      this.get('blockColors').hidden = !supportsGradient;
      this.get('clearBlockColor').hidden = supportsGradient;
      const [, start, end] = designs.palettes[0];
      this.get('blockColor').value = block.color || start;
      if (!supportsGradient) return;
      const mode = block.color ? 'solid' : 'none';
      this.colors.restore(block.gradient ? { mode: 'gradient', ...block.gradient } : { mode, start: block.color || start, end });
    }

    fillFields(block) {
      for (const field of this.fields.querySelectorAll('[name]')) {
        if (field.type === 'checkbox') field.checked = block[field.name];
        else if (field.type === 'color') continue;
        else field.value = block[field.name] ?? '';
      }
    }

    editImageRegions(block) {
      const regions = block.type === 'image' ? block.regions ?? [] : [];
      const whole = this.get('blockImageHref').closest('label');
      whole.hidden = block.type !== 'image' || imagemap.hasRegions(regions);
      imagemap.editList(this.get('blockImageRegions'), regions, (index, patch) => {
        const current = this.rows[this.index].block.regions;
        const updated = current.with(index, { ...current[index], ...patch });
        whole.hidden = imagemap.hasRegions(updated);
        this.update({ regions: updated });
      });
    }

    invalid(error) {
      this.compiled = null;
      this.ranges = [];
      const hint = this.get('blockHint');
      l10n.text(hint, () => (l10n.t("blocks.value-preview-and-saving-are-paused", [error.message])));
      hint.hidden = false;
      this.sync(null);
    }

    preview(changed = true) {
      const hint = this.get('blockHint');
      this.get('undoBlock').hidden = true;
      this.get('undoBlock').onclick = null;
      this.compiled = null;
      try {
        this.compiled = compose(this.blocks, this.templates);
      } catch (error) {
        return this.invalid(error);
      }
      hint.hidden = true;
      this.ranges = this.compiled.ranges;
      if (changed) this.sync({ text: this.compiled.text, blocks: this.blocks });
    }
  }

  Object.assign(Blocks, { editBlocks, join, make, ungroupPanel, panelBlock, materialBlocks, quickBlocks, webAddress });
  if (typeof module !== 'undefined') module.exports = {
    make, join, parseBlock, panelBlocks, ungroupPanel, panelBlock, materialBlocks, documentBlocks, separateCover, moveBlocks, editBlocks, difficultyItems, compose, placement, quickBlocks, matchesPreviousSpacing,
  };
  else global.OsuBlocks = Blocks;
})(globalThis,
  typeof module !== 'undefined' ? require('./block-tree') : globalThis.OsuBlockTree,
  typeof module !== 'undefined' ? require('./imagemap') : globalThis.OsuImagemap,
  typeof module !== 'undefined' ? require('./designs') : globalThis.OsuDesigns);
