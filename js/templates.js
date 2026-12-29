/*
 * Preset/template builders for the osu! description editor.
 *
 * Pure functions (no DOM access) so the generated BBCode can be unit-tested
 * in Node. Used by the "面板產生器" and "快速範本" tabs in the templates dialog.
 */
(function (global, imageMap) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const DIFFICULTY_TIERS = {
    easy: { color: '#4fc3ff', icon: 'easy' },
    intermediate: { color: '#31eeee', icon: 'normal' },
    normal: { color: '#66ff99', icon: 'normal' },
    hard: { color: '#f6e966', icon: 'hard' },
    insane: { color: '#ff8066', icon: 'insane' },
    expert: { color: '#ff3977', icon: 'expert' },
    ultra: { color: '#6666dd', icon: 'expertplus' },
  };

  // A name's tier depends on the game. Each column follows the reference chart.
  const LADDER_TIERS = ['easy', 'normal', 'hard', 'insane', 'expert', 'ultra'];
  const STANDARD_NAMES = ['Easy', 'Normal', 'Hard', 'Insane'];
  const SEGA_NAMES = ['EASY', 'BASIC', 'ADVANCED', 'EXPERT', 'MASTER'];
  const DIFFICULTY_PRESETS = {
    'standard-six': [...STANDARD_NAMES, ['Extra', 'Expert']],
    osu: [...STANDARD_NAMES, 'Expert'],
    taiko: ['Kantan', 'Futsuu', 'Muzukashii', 'Oni', 'Inner Oni'],
    catch: ['Cup', 'Salad', 'Platter', 'Rain', 'Overdose'],
    mania: [...STANDARD_NAMES, 'Expert'],
    iidx: ['Beginner', 'Normal', 'Hyper', 'Another', 'Black Another', 'Leggendaria'],
    ddr: ['Beginner', 'Basic', 'Difficult', 'Expert', 'Challenge'],
    djmax: ['EZ', 'NM', 'HD', 'MX', 'SC'],
    ez2: ['EZ', 'NM', 'HD', 'SHD', 'EX'],
    itg: [['Novice', 'Easy'], 'Medium', 'Hard', 'Expert'],
    popn: ['Easy', 'Normal', 'Hyper', 'EX'],
    sdvx: ['BASIC', 'NOVICE', 'ADVANCED', 'EXHAUST', 'MAXIMUM', ['INFINITE', 'GRAVITY', 'HEAVENLY', 'VIVID']],
    arcaea: ['Past', 'Present', 'Future', 'Beyond'],
    lanota: [[], 'Whisper', 'Acoustic', 'Ultra', 'Master'],
    maimai: [...SEGA_NAMES, 'Re:MASTER'],
    chunithm: [...SEGA_NAMES, "WORLD'S END"],
    ongeki: [...SEGA_NAMES, 'LUNATIC'],
    cytus: [...STANDARD_NAMES, 'Chaos'],
    deemo: [...STANDARD_NAMES, 'Extra'],
    voez: [...STANDARD_NAMES, 'Special'],
    touhou: ['Easy', 'Normal', 'Hard', 'Lunatic', 'Extra'],
  };

  function tierEntries(tier, names) {
    return names.map(name => ({ name, tier }));
  }

  const CUSTOM_TIER = 'ultra';
  const ADVANCED_DIFFICULTIES = [
    ...tierEntries('easy', ['Beginner', 'Easy']),
    ...tierEntries('intermediate', ['Intermediate']),
    ...tierEntries('normal', ['Normal', 'Advanced']),
    ...tierEntries('hard', ['Hard', 'Hyper']),
    ...tierEntries('insane', ['Insane', 'Another']),
    ...tierEntries('expert', ['Expert', 'Extra']),
    ...tierEntries(CUSTOM_TIER, ['Ultra', 'Extreme', 'Custom']),
    ...tierEntries('easy', ['Shokyuu', 'BSC']),
    ...tierEntries('normal', ['NOV']),
    ...tierEntries('hard', ['ADV']),
    ...tierEntries('insane', ['EXH', 'Lunatic']),
    ...tierEntries('expert', ['Inner Oni', 'Ura Oni', 'INF', 'GRV', 'MXM', 'ULTIMATE', 'ULT', 'Eternal', 'Extra Stage', 'Phantasm']),
    ...tierEntries('ultra', ['Hell Oni', 'Deluge', 'HVN', 'VVD', 'EXCEED', 'XCD', 'ULTIMA', 'Glitch', 'Crash']),
  ];

  // hiderikzki/osu-difficulty-icons (GPL-3.0) supplies one PNG per tenth of a star.
  const STAR_DECIMALS = 1;
  const STEPS_PER_STAR = 10 ** STAR_DECIMALS;
  const BLACK_RATING = 9;
  const LAST_COLOR_STEP = BLACK_RATING * STEPS_PER_STAR - 1;
  const HZ_ICON_BASE = 'https://raw.githubusercontent.com/hiderikzki/osu-difficulty-icons/main/rendered/';
  const WIKI_ICON_BASE = 'https://osu.ppy.sh/wiki/images/shared/diff/';
  const MODE_ICONS = {
    osu: { hz: 'std', suffix: 'o' },
    taiko: { hz: 'taiko', suffix: 't' },
    fruits: { hz: 'ctb', suffix: 'c' },
    mania: { hz: 'mania', suffix: 'm' },
  };

  // Turn bare hosts / youtube links into full https URLs; never emit foreign schemes.
  function normalizeUrl(value) {
    var v = String(value == null ? '' : value).trim().replace(/[\r\n]+/g, '');
    if (!v) return '';
    if (/^(?:https?:\/\/|osu:\/\/|mailto:)/i.test(v)) return v;
    if (/^\/\//.test(v)) return 'https:' + v;
    v = v.replace(/^[a-z][a-z0-9+.-]*:/i, '');
    return 'https://' + v;
  }

  /*
   * Beatmapset id as used by https://osu.ppy.sh/beatmapsets/{id}#mode/{diff}.
   * Returns '' for empty input, the numeric id string, or null when the input
   * is neither numeric nor a pastable beatmapsets URL.
   */
  function parseBeatmapsetId(value) {
    var v = String(value == null ? '' : value).trim();
    if (!v) return '';
    var m = /beatmapsets\/(\d+)/i.exec(v);
    if (m) return m[1];
    if (/^\d+$/.test(v)) return v;
    return null;
  }

  function coverUrlFromBeatmapsetId(value) {
    var id = parseBeatmapsetId(value);
    return id ? 'https://assets.ppy.sh/beatmaps/' + id + '/covers/card@2x.jpg' : '';
  }

  // Cover artwork variants used by the image insert dialog. Returns null when
  // the input is not a beatmapset id / beatmapsets URL.
  function coverUrlsFromBeatmapsetId(value) {
    var id = parseBeatmapsetId(value);
    if (!id) return null;
    var base = 'https://assets.ppy.sh/beatmaps/' + id + '/covers/';
    return { id: id, fullsize: base + 'fullsize.jpg', card: base + 'card@2x.jpg' };
  }

  function beatmapModeKey(beatmap) {
    var mode = typeof beatmap.mode === 'string' ? beatmap.mode.toLowerCase() : '';
    if (mode === 'osu' || mode === 'std' || mode === 'standard') return 'osu';
    if (mode === 'taiko') return 'taiko';
    if (mode === 'fruits' || mode === 'catch' || mode === 'ctb') return 'fruits';
    if (mode === 'mania') return 'mania';
    var modeInt = Number(beatmap.mode_int);
    if (modeInt === 1) return 'taiko';
    if (modeInt === 2) return 'fruits';
    if (modeInt === 3) return 'mania';
    return 'osu';
  }

  const numericId = value => ['number', 'string'].includes(typeof value) && /^[1-9]\d*$/.test(String(value)) ? String(value) : '';

  function ownersOf(map, set) {
    if (!Array.isArray(map.owners) || !map.owners.length || !numericId(set.user_id)) return null;
    return map.owners.filter(owner => numericId(owner?.id) && String(owner.id) !== String(set.user_id))
      .filter(owner => typeof owner.username === 'string' && owner.username.trim() && !/[|\r\n]/.test(owner.username))
      .filter(owner => owner.username !== '[deleted user]')
      .map(owner => cleanDiffName(owner.username) + ' | ' + owner.id).join('\n');
  }

  function readBeatmapset(content) {
    const script = /<script\b[^>]*\bid=["']json-beatmapset["'][^>]*>([\s\S]*?)<\/script>/i.exec(content);
    if (!script && content.trimStart().startsWith('<')) throw l10n.error(() => (l10n.t("templates.no-osu-beatmap-data-was-found")));
    return JSON.parse(script ? script[1] : content);
  }

  function importBeatmapset(content) {
    const set = normalizeBeatmapset(readBeatmapset(content));
    if (!set?.beatmaps.length || !numericId(set.id)) throw l10n.error(() => (l10n.t("templates.no-beatmap-id-or-difficulty-data")));
    return set;
  }

  /*
   * Normalizes either the hinai compact envelope ({ data: { beatmaps } }) or an
   * osu! API v2 beatmapset into { id, title, artist, status, beatmaps } with
   * beatmaps sorted by star rating (ascending). Returns null when the payload
   * is not a beatmapset (e.g. an error response).
   */
  function normalizeBeatmapset(raw) {
    if (!raw || typeof raw !== 'object' || raw.success === false) return null;
    var data = raw.data && typeof raw.data === 'object' && Array.isArray(raw.data.beatmaps) ? raw.data : raw;
    if (!Array.isArray(data.beatmaps)) return null;
    var beatmaps = [];
    data.beatmaps.forEach(function (b, index) {
      if (!b || typeof b !== 'object' || b.convert === true) return;
      if (typeof b.version !== 'string') return;
      var name = cleanDiffName(b.version);
      if (!name) return;
      const rating = typeof b.difficulty_rating === 'number' && Number.isFinite(b.difficulty_rating) && b.difficulty_rating >= 0 ? b.difficulty_rating : null;
      const mode = beatmapModeKey(b);
      beatmaps.push({
        mode,
        guestMappers: ownersOf(b, data),
        keys: mode === 'mania' && Number.isFinite(b.cs) ? b.cs : null,
        name: name,
        rating: rating,
        _index: index,
      });
    });
    beatmaps.sort(function (a, b) { return a.rating - b.rating || a._index - b._index; });
    beatmaps.forEach(function (d) { delete d._index; });
    var id = raw.beatmapset_id != null ? raw.beatmapset_id : (data.id != null ? data.id : (raw.id != null ? raw.id : ''));
    return {
      id: id === '' ? '' : String(id),
      title: String(data.title == null ? '' : data.title).trim(),
      artist: String(data.artist == null ? '' : data.artist).trim(),
      status: String(data.status == null ? '' : data.status).trim(),
      beatmaps: beatmaps,
    };
  }

  // Neutralise only markup handled by OsuBBCode, keeping labels like [4K] intact.
  const DIFF_TAG = /\[(\/?(?:b|i|u|s|strike|spoiler|c|heading|centre|center|left|right|color|size|notice|quote|box|spoilerbox|list|url|email|profile|img|audio|youtube|code|imagemap|\*)(?==|\])(?:=[^\[\]]*)?)(\])?/gi;

  function cleanDiffName(value) {
    return String(value == null ? '' : value)
      .replace(/\s+/g, ' ').trim()
      .replace(DIFF_TAG, (_, tag, closing) => '［' + tag + (closing ? '］' : ''));
  }

  function iconMode(mode) {
    let key = String(mode ?? '').toLowerCase();
    if (key === 'std' || key === 'standard') key = 'osu';
    if (key === 'catch' || key === 'ctb') key = 'fruits';
    return MODE_ICONS[key] || MODE_ICONS.osu;
  }

  function difficultyIconUrl(rating, mode, at2x) {
    if (!Number.isFinite(rating) || rating < 0) throw l10n.error(() => (l10n.t("templates.the-badge-star-rating-must-be")));
    const info = iconMode(mode);
    if (rating === 0) return WIKI_ICON_BASE + 'na-' + info.suffix + '.png';
    // Decide the colour range before rounding so 0.01 and 8.99 both stay in colour.
    const step = Math.min(LAST_COLOR_STEP, Math.max(1, Math.round(rating * STEPS_PER_STAR)));
    const iconRating = rating >= BLACK_RATING ? BLACK_RATING : step / STEPS_PER_STAR;
    return HZ_ICON_BASE + info.hz + '/stars_' + iconRating.toFixed(STAR_DECIMALS) + (at2x ? '@2x' : '') + '.png';
  }

  // Text placed inside BBCode tags: strip characters that would break the tag.
  function cleanText(value) {
    return String(value == null ? '' : value)
      .replace(/[[\]\r\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function getDifficultyPreset(id) {
    return DIFFICULTY_PRESETS[id].flatMap((names, index) =>
      tierEntries(LADDER_TIERS[index], Array.isArray(names) ? names : [names]));
  }

  function getAdvancedDifficulties() {
    return ADVANCED_DIFFICULTIES.map(entry => ({ ...entry }));
  }

  function difficultyTierColor(tier) {
    return DIFFICULTY_TIERS[tier].color;
  }

  function difficultyTierIconUrl(tier, mode) {
    const modeInfo = mode && mode !== 'all' ? MODE_ICONS[mode] : MODE_ICONS.mania;
    return WIKI_ICON_BASE + DIFFICULTY_TIERS[tier].icon + '-' + modeInfo.suffix + '.png';
  }

  const DEFAULT_DIFFICULTIES = getDifficultyPreset('standard-six');
  const BADGE_ORDER = DEFAULT_DIFFICULTIES.map(entry => entry.name);
  const BADGES = Object.fromEntries(DEFAULT_DIFFICULTIES.map(({ name, tier }) => [name, difficultyTierIconUrl(tier)]));
  const DIFF_COLORS = Object.fromEntries(DEFAULT_DIFFICULTIES.map(({ name, tier }) => [name, difficultyTierColor(tier)]));

  // Plain names use the general chart. Preset objects carry their game-specific tier.
  const NAME_TIERS = new Map(Object.keys(DIFFICULTY_PRESETS).flatMap(getDifficultyPreset)
    .concat(ADVANCED_DIFFICULTIES).map(({ name, tier }) => [name, tier]));

  function parseNameEntry(parts) {
    const name = cleanText(parts[0]) || cleanText(parts.slice(1).join('|'));
    if (!name) return null;
    const id = cleanText(parts[1]);
    return { name, id: /^\d+$/.test(id) ? id : '' };
  }

  function parseNameEntries(text, parseEntry = parseNameEntry) {
    return String(text ?? '').split(/\r\n?|\n/).map((line, index) => {
      const trimmed = line.trim();
      return trimmed ? parseEntry(trimmed.split('|'), index + 1) : null;
    }).filter(Boolean);
  }

  function parseGuestEntry([rawName, rawId, ...extra], line) {
    const name = rawName.trim();
    const prefix = l10n.t("templates.line-value", [line]);
    if (!name) return { get error() { return l10n.t("templates.valueenter-a-player-name", [(l10n.t("templates.line-value", [line]))]); } };
    if (extra.length) return { get error() { return l10n.t("templates.valueuse-only-one-put-each-player", [(l10n.t("templates.line-value", [line]))]); } };
    const id = rawId?.trim();
    if (id !== undefined && !/^\d+$/.test(id)) return { get error() { return l10n.t("templates.valueenter-a-numeric-id-after", [(l10n.t("templates.line-value", [line]))]); } };
    return { name, id: id ?? '' };
  }

  function parseGuestMappers(text) {
    const entries = parseNameEntries(text, parseGuestEntry);
    const invalid = entries.find(entry => entry.error);
    return invalid ? { entries: [], error: invalid.error } : { entries, error: '' };
  }

  function profileUrl(entry) {
    return 'https://osu.ppy.sh/users/' + (entry.id || encodeURIComponent(entry.name));
  }

  function linkedProfile(entry) {
    return '[url=' + profileUrl(entry) + ']' + cleanDiffName(entry.name) + '[/url]';
  }

  function guestCredit(text) {
    if (!text) return '';
    const { entries, error } = parseGuestMappers(text);
    if (error) throw new TypeError(error);
    return entries.length ? ' mapped by ' + entries.map(linkedProfile).join(', ') : '';
  }

  function buildBnBody(text, linkProfiles, color) {
    var entries = parseNameEntries(text);
    if (!entries.length) return '';
    const paint = '[color=' + (color || '#bb99ff') + ']';
    var names = entries.map(function (entry) {
      var name = paint + '[b]' + entry.name + '[/b][/color]';
      return linkProfiles ? '[url=' + profileUrl(entry) + ']' + name + '[/url]' : name;
    });
    return '[centre][b]' + paint + 'BN[/color][/b]\n\n' + names.join(' | ') + '[/centre]';
  }

  function buildBnBlock(text, linkProfiles, color) {
    const body = buildBnBody(text, linkProfiles, color);
    return body && '[notice]' + body + '[/notice]';
  }

  /*
   * One name per line, emitted as plain text (never linked to profiles). A
   * legacy "Name | ID" line keeps only the name part; blank lines are ignored.
   */
  function parseMods(text) {
    return parseNameEntries(text).map(function (entry) { return entry.name; });
  }

  function buildModsBlock(text, linkProfiles, color) {
    var entries = parseNameEntries(text);
    if (!entries.length) return '';
    var names = entries.map(function (entry) {
      if (!color) return linkProfiles ? linkedProfile(entry) : entry.name;
      const name = `[color=${color}]${entry.name}[/color]`;
      return linkProfiles ? `[url=${profileUrl(entry)}]${name}[/url]` : name;
    });
    return '[box=Mods]' + names.join('\n') + '[/box]';
  }

  function resolveBadge(item, name, mode) {
    const selectedMode = item.mode || (mode && mode !== 'all' ? mode : 'mania');
    if (item.badgeRating != null) return { mode: selectedMode, rating: item.badgeRating };
    if (item.badgeTier) return { mode: selectedMode, tier: item.badgeTier };
    if (item.rating != null) return { mode: selectedMode, rating: item.rating };
    return { mode: selectedMode, tier: item.tier || NAME_TIERS.get(name) || CUSTOM_TIER };
  }

  function badgeUrl(item, name, mode) {
    const badge = resolveBadge(item, name, mode);
    return badge.tier ? difficultyTierIconUrl(badge.tier, badge.mode) : difficultyIconUrl(badge.rating, badge.mode);
  }

  function difficultyRows(items, mode, display = {}) {
    const list = items == null ? DEFAULT_DIFFICULTIES : items;
    return list.flatMap(item => {
      if (!item) return [];
      const name = cleanDiffName(typeof item === 'string' ? item : item.name);
      if (!name) return [];
      const badge = display.badges === false ? '' : '[img]' + badgeUrl(item, name, mode) + '[/img]';
      const label = '[b]' + name + '[/b]';
      const keys = display.keys && item.keys != null && !/\[\d+K\]/i.test(name) ? '  ·  ' + item.keys + 'K' : '';
      const credit = display.guests === false ? '' : guestCredit(item.guestMappers);
      return [badge + label + keys + credit];
    });
  }

  function difficultyBlock(names, mode, display) {
    var rows = difficultyRows(names, mode, display);
    if (!rows.length) return '';
    return rows.join('\n');
  }

  /*
   * Builds the full description panel in the same layout as the osu! beatmap
   * page: cover image, notice well with difficulty badges, centred link row,
   * and a collapsible Mods box.
   */
  function panelSections(opts) {
    const cover = opts.coverUrl || coverUrlFromBeatmapsetId(opts.beatmapsetId);
    if (cover && (!/^https?:\/\/[^\s\[\]<>"']+$/i.test(cover) || !URL.canParse(cover))) throw l10n.error(() => (l10n.t("templates.enter-a-complete-cover-image-url")));
    var difficulties = opts.difficulties;
    if (opts.mode && opts.mode !== 'all' && Array.isArray(difficulties)) {
      difficulties = difficulties.filter(function (item) {
        return !item || typeof item !== 'object' || item.rating == null || item.mode === opts.mode;
      });
    }
    const difficultyText = difficultyBlock(difficulties, opts.mode, opts.display);
    const rows = difficultyText && opts.centerDifficulties ? '[centre]' + difficultyText + '[/centre]' : difficultyText;
    var mods = buildModsBlock(opts.modsText, opts.modsLinks);
    var bn = buildBnBlock(opts.bnText, opts.bnLinks);

    const links = resourceLinks(opts);
    return { cover: panelCover(cover, opts), rows, links, mods, bn };
  }

  function resourceLinks({ mv, hitsounds, bg }) {
    return [['Music Video', mv], ['Hitsounds', hitsounds], ['Background', bg]]
      .map(([title, value]) => [title, normalizeUrl(value)])
      .filter(([, url]) => url)
      .map(([title, url]) => '[b][url=' + url + '][color=#FFFFFF]' + title + '[/color][/url][/b]')
      .join(' | ');
  }

  function panelCover(url, { coverUrl, coverRegions }) {
    if (!url) return '';
    const map = coverUrl && imageMap.hasRegions(coverRegions);
    const body = map ? imageMap.build(url, coverRegions) : '[img]' + url + '[/img]';
    return '[centre]' + body + '[/centre]';
  }

  function assemblePanel({ cover, bn }, parts, notice = true) {
    const body = parts.filter(Boolean).join('\n\n');
    const panel = body && notice ? `[notice]\n${body}\n[/notice]` : body;
    return [cover, panel, bn].filter(Boolean).join('\n');
  }

  function buildPanel(opts = {}) {
    const sections = panelSections(opts);
    const { rows, links, mods } = sections;
    const linkRow = links && '[centre]' + links + '[/centre]';
    return assemblePanel(sections, [rows, linkRow, mods], opts.notice);
  }

  function withSel(text, needle) {
    var i = needle ? text.indexOf(needle) : -1;
    if (i === -1) return { text: text, sel: [text.length, text.length] };
    return { text: text, sel: [i, i + needle.length] };
  }

  var QUICK_LINKS =
    l10n.t("templates.centre-b-url-https-www-youtube");

  var QUICK_MODS = '[box=Mods]使用者一\n使用者二[/box]';
  var QUICK_NOTICE = '[notice]\n[centre][b]提示標題[/b][/centre]\n\n提示內容\n[/notice]';
  var QUICK_LIST = '[list]\n清單標題\n[*]項目一\n[*]項目二\n[/list]';
  var QUICK_QUOTE = '[quote="作者"]\n引用內容\n[/quote]';
  const BLOCK_SEPARATOR = '\n\n';

  function quickSpacing(previous, next) {
    const stacked = ['cover', 'notice', 'panel'];
    if (stacked.includes(previous.id) && stacked.includes(next.id)) return '\n';
    if (previous.id === 'cover' && next.text.startsWith('[notice]')) return '\n';
    if (previous.text.endsWith('[/notice]') && next.text.startsWith('[notice]')) return '\n';
    if (previous.text.endsWith('[/img][/centre]') && next.text.startsWith('[centre][img]')) return '\n';
    return BLOCK_SEPARATOR;
  }

  // Select the first editable placeholder even if the batch starts with a finished block.
  function joinBlocks(blocks) {
    if (!blocks.length) return null;
    let text = '';
    let sel;
    let previous;
    for (const block of blocks) {
      if (previous) text += quickSpacing(previous, block);
      const [start, end] = block.sel;
      if (!sel && start !== end) sel = [text.length + start, text.length + end];
      text += block.text;
      previous = block;
    }
    return sel ? { text, sel } : withSel(text);
  }

  /*
   * Quick templates inserted at the cursor. Returns { text, sel: [from, to] }
   * where sel selects the first placeholder to type/paste over.
   */
  function buildQuick(id, opts) {
    opts = opts || {};
    switch (id) {
      case 'difficulty': {
        var block = difficultyBlock(opts.names, opts.mode);
        if (!block) return null;
        return { text: block, sel: [block.length, block.length] };
      }
      case 'links':
        return withSel(QUICK_LINKS, 'https://www.youtube.com/watch?v=影片ID');
      case 'mods':
        return withSel(QUICK_MODS, '使用者一');
      case 'cover':
        if (!opts.url) return null;
        return withSel('[centre][img]' + opts.url + '[/img][/centre]');
      case 'notice':
        return withSel(QUICK_NOTICE, '提示標題');
      case 'list':
        return withSel(QUICK_LIST, '清單標題');
      case 'quote':
        return withSel(QUICK_QUOTE, '作者');
      default:
        return null;
    }
  }

  var QUICK = [
    {
      id: 'difficulty',
      icon: 'i-award',
      get title() { return l10n.t("templates.difficulty-badge-rows"); },
      get desc() { return l10n.t("templates.select-the-beatmap-s-difficulties-each"); },
      example: '[img]…easy-m.png[/img][b]Easy[/b]\n[img]…normal-m.png[/img][b]Normal[/b]',
      control: 'difficulty',
    },
    {
      id: 'links',
      icon: 'i-link',
      get title() { return l10n.t("templates.link-row"); },
      get desc() { return l10n.t("templates.a-centered-music-video-hitsounds-background"); },
      example: '[centre][b][url=…][color=#FFFFFF]Music Video[/color][/url][/b] | [b]Hitsounds[/b] | …[/centre]',
    },
    {
      id: 'mods',
      icon: 'i-user',
      title: 'Mods 名單',
      get desc() { return l10n.t("templates.a-collapsible-mods-block-enter-one"); },
      example: '[box=Mods]使用者一\n使用者二[/box]',
    },
    {
      id: 'cover',
      icon: 'i-image',
      get title() { return l10n.t("templates.centered-cover-image"); },
      get desc() { return l10n.t("templates.choose-a-beatmap-cover-or-paste"); },
      example: '[centre][img]圖片網址[/img][/centre]',
    },
    {
      id: 'notice',
      icon: 'i-notice',
      get title() { return l10n.t("templates.notice-with-a-centered-heading"); },
      get desc() { return l10n.t("templates.an-osu-style-notice-with-a"); },
      example: '[notice]\n[centre][b]提示標題[/b][/centre]\n\n提示內容\n[/notice]',
    },
    {
      id: 'list',
      icon: 'i-list',
      get title() { return l10n.t("templates.bulleted-list-with-a-title"); },
      desc: '附清單標題的項目清單，適合放規則、說明或製作名單。',
      example: '[list]\n清單標題\n[*]項目一\n[*]項目二\n[/list]',
    },
    {
      id: 'quote',
      icon: 'i-quote',
      get title() { return l10n.t("templates.quote-with-an-author"); },
      get desc() { return l10n.t("templates.quote-someone-s-words-or-lyrics"); },
      example: '[quote="作者"]\n引用內容\n[/quote]',
    },
  ];

  var api = {
    badges: BADGES,
    badgeOrder: BADGE_ORDER,
    diffColors: DIFF_COLORS,
    quick: QUICK,
    normalizeUrl: normalizeUrl,
    parseBeatmapsetId: parseBeatmapsetId,
    coverUrlFromBeatmapsetId: coverUrlFromBeatmapsetId,
    coverUrlsFromBeatmapsetId: coverUrlsFromBeatmapsetId,
    normalizeBeatmapset: normalizeBeatmapset,
    readBeatmapset, importBeatmapset, panelSections, assemblePanel, resourceLinks, buildBnBody, buildBnBlock, buildModsBlock,
    cleanDiffName: cleanDiffName,
    difficultyIconUrl, resolveBadge, badgeUrl, starStep: 1 / STEPS_PER_STAR,
    difficultyRows: difficultyRows,
    getDifficultyPreset: getDifficultyPreset,
    getAdvancedDifficulties: getAdvancedDifficulties,
    difficultyTierColor: difficultyTierColor,
    difficultyTierIconUrl: difficultyTierIconUrl,
    parseMods: parseMods,
    parseGuestMappers,
    buildPanel: buildPanel,
    buildQuick: buildQuick,
    joinBlocks: joinBlocks,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (global) global.OsuTemplates = api;
})(typeof window !== 'undefined' ? window : globalThis,
  typeof module !== 'undefined' ? require('./imagemap') : globalThis.OsuImagemap);
