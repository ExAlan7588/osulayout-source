(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const palettes = [
    ['月銀', '#ffffff', '#8994b0'], ['星潮', '#72f9ee', '#ac8aff'], ['蜜桃', '#ff8ac2', '#ffe2a6'],
    ['極光', '#6cafff', '#7dffc1'], ['電音', '#fb6edd', '#719eff'], ['曙光', '#ff737e', '#ffdc70'],
  ];
  const designs = [
    ['月夜迴廊', '╔══════  ◇ ☾ ◇  ══════╗', '╚══════  ◇ ☽ ◇  ══════╝', '༺ ', ' ༻'],
    ['群星軌跡', '┌──── ⋆ ˚ ✦ ˚ ⋆ ────┐', '└──── ⋆ ˚ ✧ ˚ ⋆ ────┘', '✧  ', '  ✧'],
    ['黑膠唱片', '╭─────── ◉ ───────╮', '╰─────── ◉ ───────╯', '♪  ', '  ♪'],
    ['天使羽翼', '╭ ──── ʚ ♡ ɞ ──── ╮', '╰ ──── ʚ ♡ ɞ ──── ╯', '୨  ', '  ୧'],
    ['終端機', '┏━  +  ━━━━━━━━━  +  ━┓', '┗━  +  ━━━━━━━━━  +  ━┛', '⟨ ', ' ⟩'],
    ['交錯光束', '◢ ━━━━━ ╱╲ ━━━━━ ◣', '◥ ━━━━━ ╲╱ ━━━━━ ◤', '◆  ', '  ◆'],
  ].map(([name, top, bottom, left, right]) => ({ kind: '邊框', name, top, bottom, left, right }));
  const lines = [
    ['星塵', '⋆｡°✩ ──── ✦ ──── ✩°｡⋆'], ['音浪', '╶─ ▂▃▅▂▆▇▃ ▏▃▇▆▂▅▃▂ ─╴'],
    ['月蝕', '────── ☽ ◈ ☾ ──────'], ['心電圖', '───╱╲╱╲── ♡ ──╱╲╱╲───'],
    ['菱鏡', '◇ ━━━ ◆ ━━━ ◇ ━━━ ◆ ━━━ ◇'], ['雪花', '·  ˚  ·   ✧   ❄   ✧   ·  ˚  ·'],
    ['光速', '┄┄┄  ▸▸▸  ━━━  ◂◂◂  ┄┄┄'], ['小節線', '║  ───────  ♫  ───────  ║'],
    ['心願', '─ ･ ｡ﾟ☆: *. ♡ .* :☆ﾟ｡ ･ ─'], ['細線', '────────── • ──────────'],
    ['軌道', '≪ ────  ⊹  ◉  ⊹  ──── ≫'], ['碎光', '✦ ┈┈┈┈ ◇ ┈┈┈┈ ✦'],
  ].map(([name, top]) => ({ kind: '分隔線', name, top }));
  const headings = [
    ['純漸層', '', ''], ['花窗', '༺ ', ' ༻'], ['星芒', '✧･ﾟ ', ' ﾟ･✧'], ['迴聲', '≋  ', '  ≋'],
    ['像素', '▌▌ ', ' ▐▐'], ['和風', '「 ', ' 」'], ['唱片', '◉ ── ', ' ── ◉'], ['倒帶', '◂◂  ', '  ▸▸'],
  ].map(([name, left, right]) => ({ kind: '漸層文字', name, left, right }));
  const materials = [...designs, ...lines, ...headings];
  const TITLE_STYLE = { size: '150', bold: true };
  const DECORATION_NAMES = { top: '上邊框', divider: '分隔線', bottom: '下邊框' };
  const segmenter = new Intl.Segmenter('zh-Hant', { granularity: 'grapheme' });
  const HEX_BASE = 16;
  const HEX_WIDTH = 2;

  function hex(color) {
    if (typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) throw l10n.error(() => (l10n.t("designs.use-a-six-digit-hexadecimal-color")));
    return color;
  }

  function channels(color) {
    return hex(color).slice(1).match(/../g).map(channel => Number.parseInt(channel, HEX_BASE));
  }

  function gradient(text, start, end) {
    const first = channels(start);
    const last = channels(end);
    const units = Array.from(segmenter.segment(text), unit => unit.segment);
    return units.map((unit, index) => {
      if (!unit.trim()) return unit;
      const ratio = index / Math.max(1, units.length - 1);
      const color = first.map((value, channel) => Math.round(value + ratio * (last[channel] - value))
        .toString(HEX_BASE).padStart(HEX_WIDTH, '0')).join('');
      return `[color=#${color}]${unit}[/color]`;
    }).join('');
  }

  const plain = text => text.replaceAll('[', '［').replaceAll(']', '］').trim();
  const centre = text => `[centre]${text}[/centre]`;
  const notice = text => `[notice]\n${text}\n[/notice]`;

  function colorStyle({ mode, start, end }) {
    if (mode === 'none') return { color: '', gradient: null };
    if (mode === 'solid') return { color: hex(start), gradient: null };
    if (mode === 'gradient') return { color: '', gradient: { start: hex(start), end: hex(end) } };
    throw l10n.error(() => (l10n.t("designs.unknown-color-mode")));
  }

  function materialPalette({ mode = 'gradient', layout, start, end }) {
    if (mode === 'auto') return panelPalette(layout);
    const value = { mode, start, end };
    return { title: value, top: value, bottom: value, divider: value };
  }

  function materialRows(design, options) {
    const { title, body } = options;
    const palette = materialPalette(options);
    const edge = (value, side) => ({ type: 'divider', name: DECORATION_NAMES[side], value, ...colorStyle(palette[side]) });
    if (design.kind === '分隔線') return [{ ...edge(design.top, 'divider'), bold: true }];
    const heading = title.trim() && {
      type: 'text', name: '素材標題', value: design.left + plain(title) + design.right,
      ...TITLE_STYLE, ...colorStyle(palette.title),
    };
    if (design.kind === '漸層文字') return heading ? [heading] : [];
    const message = plain(body);
    return [edge(design.top, 'top'), heading, message && { type: 'text', value: message },
      edge(design.bottom, 'bottom')].filter(Boolean);
  }

  function paintMaterial(text, { gradient: colors, bold, color }) {
    const painted = colors ? gradient(text, colors.start, colors.end) : text;
    const content = bold ? '[b]' + painted + '[/b]' : painted;
    return color ? '[color=' + hex(color) + ']' + content + '[/color]' : content;
  }

  function formatMaterial(row) {
    const text = paintMaterial(row.value, row);
    return row.size ? '[size=' + row.size + ']' + text + '[/size]' : text;
  }

  function buildMaterial(design, options) {
    const rows = materialRows(design, options).map(formatMaterial);
    if (!rows.length) return '';
    return centre(design.kind === '邊框' ? notice(rows.join('\n\n')) : rows[0]);
  }

  const layouts = [
    ['經典', 'Classic', '', ''], ['月夜', 'Memoria', '╔══ ◇ ══╗', '#c0cce8'], ['極簡', 'Minimal', '──── • ────', '#c7d5db'],
    ['粉彩', 'Pastel', '୨  ♡  ୧', '#ffafe1'], ['深海', 'Dark', '☽ ── ☾', '#92b4ea'], ['霓虹', 'Neon', '◢  ╱╲  ◣', '#6cf9e6'],
    ['長曲', 'Marathon', '║  ─ ♫ ─  ║', '#c5adff'], ['鍵盤', 'Mania', '▌▌▐▐', '#8aecff'],
  ].map(([name, id, icon, color]) => ({ name, id, icon, color }));

  const frames = {
    Memoria: '月夜迴廊', Pastel: '天使羽翼', Neon: '交錯光束',
  };

  const defaultLines = {
    Minimal: '──── • ────', Dark: '☽ ── ☾', Marathon: '║  ♫  Line-up  ♫  ║', Mania: '▌▌ DIFFICULTIES ▐▐',
  };
  const CLASSIC_COLOR = '#8edaff';
  const WHITE = '#ffffff';

  function panelPalette(id) {
    const layout = layouts.find(entry => entry.id === id);
    if (!layout) throw l10n.error(() => (l10n.t("designs.layout-not-found-value", [id])));
    const accent = layout.color || CLASSIC_COLOR;
    const light = { mode: 'gradient', start: WHITE, end: accent };
    return {
      title: light, top: light,
      bottom: { mode: 'gradient', start: accent, end: WHITE },
      divider: { mode: 'solid', start: accent, end: WHITE },
    };
  }

  const PANEL_ORDER = ['title', 'top', 'message', 'divider', 'difficulty', 'links', 'mods', 'bottom'];

  function panelOrder({ order, layout, decorations }) {
    if (!order && layout === 'Marathon' && decorations?.divider == null) {
      return ['title', 'top', 'message', 'links', 'divider', 'difficulty', 'mods', 'bottom'];
    }
    if (!order) return PANEL_ORDER;
    const keys = new Set(order);
    if (order.length !== PANEL_ORDER.length || !PANEL_ORDER.every(key => keys.has(key))) {
      throw l10n.error(() => (l10n.t("designs.the-panel-order-has-missing-or")));
    }
    return order;
  }

  function decorationDefaults(layout) {
    const frame = frames[layout] ?? '';
    return { top: frame, bottom: frame, divider: defaultLines[layout] ?? '' };
  }

  function materialText(name, side) {
    if (!name) return '';
    const collection = side === 'divider' ? lines : designs;
    const material = collection.find(entry => entry.name === name);
    if (!material) throw l10n.error(() => (l10n.t("designs.decoration-material-not-found-value", [name])));
    return side === 'bottom' ? material.bottom : material.top;
  }

  function decorationText(layout, choices, side) {
    const defaults = decorationDefaults(layout);
    const choice = choices[side];
    if (typeof choice === 'object' && choice) return plain(choice.text);
    if (side === 'divider' && choice == null) return defaults.divider;
    return materialText(choice ?? defaults[side], side);
  }

  function panelFields(opts, sections) {
    const { layout, decorations: choices = {} } = opts;
    const palette = panelPalette(layout);
    const paint = side => colorStyle(choices.colors?.[side] ?? palette[side]);
    const edge = side => ({
      type: 'divider', name: DECORATION_NAMES[side], value: decorationText(layout, choices, side), center: true,
      bold: side === 'divider', ...paint(side),
    });
    const message = plain(opts.message ?? '');
    const { rows, links, mods } = sections;
    const content = Boolean(message || rows || links || mods);
    const divider = choices.divider != null || rows || layout === 'Dark';
    return {
      title: { type: 'text', name: '譜面標題', value: plain(opts.title ?? ''), ...TITLE_STYLE,
        center: Boolean(opts.centerTitle), ...paint('title') },
      top: content && edge('top'),
      message: { type: 'text', value: message, center: Boolean(opts.centerMessage) },
      divider: content && divider && edge('divider'),
      bottom: content && edge('bottom'),
    };
  }

  function styledSections(templates, opts) {
    const sections = templates.panelSections(opts);
    const fields = panelFields(opts, sections);
    const { links, mods, rows } = sections;
    const content = { difficulty: rows, mods, links: links && opts.layout === 'Classic' ? centre(links) : links };
    const parts = panelOrder(opts).map(key => {
      if (Object.hasOwn(content, key)) return content[key];
      const item = fields[key];
      if (!item?.value) return '';
      const text = formatMaterial(item);
      return item.center ? centre(text) : text;
    });
    return templates.assemblePanel(sections, parts, opts.notice);
  }

  const api = {
    materials, palettes, layouts, TITLE_STYLE, DECORATION_NAMES, buildMaterial, materialRows, paintMaterial, gradient, colorStyle,
    styledSections, decorationDefaults, materialText, panelPalette, materialPalette, panelFields, panelOrder, PANEL_ORDER,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuDesigns = api;
})(globalThis);
