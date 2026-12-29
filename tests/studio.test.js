'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bbcode = require('../js/bbcode');
const templates = require('../js/templates');
const reorder = require('../js/reorder');
const players = require('../js/players');
const designs = require('../js/designs');
const blocks = require('../js/blocks');
const library = require('../js/library');
const checks = require('../js/checks');

test('dragging under a mode filter preserves other slots, row identity and selection', () => {
  const entries = ['Easy', 'Expert', 'Hard', 'Insane'].map((name, key) => ({ name, key }));
  const visible = [entries[0], entries[2], entries[3]];
  const order = reorder.moveVisible(entries, visible, { from: 0, to: 2 });
  assert.deepEqual(order.map(row => row.key), [2, 1, 3, 0]);
  assert.equal(order[3], entries[0]);
  assert.deepEqual(reorder.moveVisible(order, [order[0], order[2], order[3]], { from: 2, to: 0 }), entries);
});

test('players.json is editable with numbers or strings and cannot duplicate a name or profile', () => {
  const example = players.validate(require('../players.example.json'));
  const [player] = players.validate([{ name: ' Guest ', id: 123 }]);
  assert.deepEqual(player, { name: 'Guest', id: '123', role: '' });
  assert.deepEqual(players.validate(JSON.parse(JSON.stringify(example))), example);
  assert.equal(players.append('Host\n', player), 'Host\nGuest | 123');
  assert.equal(players.append('Host | 123', player), 'Host | 123');
  assert.equal(players.append('guest', player), 'guest');
  for (const invalid of [{ name: 'Guest' }, { name: 'x', id: '123' }, { name: 'Guest\nx' }, { name: 'x', id: 'NaN' }, null]) {
    assert.throws(() => players.validate([player, invalid]), /第 2 位/);
  }
});

test('osu! HTML and JSON import attributes multiple owners but not host, deleted users or conversions', () => {
  const owners = [{ username: 'Host', id: 1 }, { username: 'Guest', id: 2 }, { username: 'Other', id: 3 }, { username: '[deleted user]', id: 4 }];
  const data = JSON.stringify({ id: 55, user_id: 1, beatmaps: [
    { version: 'Hard', owners, mode: 'mania', cs: 4, difficulty_rating: 3.2, id: 88, accuracy: 7, drain: 6 },
    { version: 'Easy', convert: true },
  ] });
  const set = templates.importBeatmapset(`<script id="json-beatmapset" type="application/json">${data}</script>`);
  assert.deepEqual(set, templates.importBeatmapset(data));
  assert.equal(set.beatmaps.length, 1);
  assert.equal(set.beatmaps[0].guestMappers, 'Guest | 2\nOther | 3');
  const display = { badges: false, keys: true, guests: true };
  const [row] = templates.difficultyRows(set.beatmaps, 'mania', display);
  assert.match(row, /^\[b\]Hard\[\/b\]  ·  4K mapped by .*users\/2.*users\/3/);
  assert.deepEqual(bbcode.render(row).warnings, []);
  assert.throws(() => templates.importBeatmapset('<html>error</html>'));
});

test('compact data does not repeat key count or add keys to other modes', () => {
  const payload = { beatmapset_id: 77, data: { beatmaps: [
    { version: '[4K] Hard', mode_int: 3, cs: 4 },
    { version: 'Normal', mode: 'osu', cs: 4 },
  ] } };
  const [item, standard] = templates.normalizeBeatmapset(payload).beatmaps;
  assert.equal(item.guestMappers, null);
  const display = { keys: true, guests: false };
  const custom = { ...item, badgeTier: 'easy', guestMappers: 'test' };
  const [row, other] = templates.difficultyRows([custom, standard], 'all', display);
  assert.match(row, /easy-m\.png\[\/img\]\[b\]\[4K\] Hard\[\/b\]$/);
  assert.doesNotMatch(other, /4K/);
});

test('old display settings cannot add removed difficulty details back to generated panels', () => {
  const item = {
    name: 'Hard', mode: 'mania', rating: 3.2, keys: 4, guestMappers: 'Guest | 2',
    stars: 4.2, link: 'https://osu.ppy.sh/beatmaps/88', stats: { AR: 9, OD: 7, HP: 6, BPM: 180 },
  };
  const display = { badges: true, keys: true, guests: true };
  const old = { ...display, links: true, stars: true, AR: true, OD: true, HP: true, BPM: true, download: true };
  const opts = { beatmapsetId: '55', difficulties: [item], display };
  const text = templates.buildPanel({ ...opts, display: old });
  assert.equal(text, templates.buildPanel(opts));
  assert.match(text, /\[\/img\]\[b\]Hard\[\/b\]  ·  4K mapped by .*users\/2/);
  assert.doesNotMatch(text, /★|\/download|\/beatmaps\/88|AR |OD |HP |BPM /);
});

test('separated blocks retain guest credits after reordering and only include requested resources', () => {
  const difficulties = [{ name: 'Normal', guestMappers: 'Lizyuu | 15980728' }, { name: 'Hard', guestMappers: 'Other' }];
  const opts = { beatmapsetId: '1953436', difficulties, display: { download: true }, mv: 'example.org', bg: 'https://example.org/bg' };
  const parts = blocks.panelBlocks(opts, templates);
  assert.deepEqual(parts.filter(part => part.type === 'link').map(part => part.title), ['Music Video', 'Background']);
  const edited = parts.map(part => part.type === 'difficulty' ? { ...part, value: 'Hard\nNormal' } : part);
  const text = blocks.join(edited, templates);
  assert.match(text, /Hard.*Other\[\/url\]\n.*Normal.*15980728/);
  assert.doesNotMatch(text, /\/download/);
  assert.deepEqual(bbcode.render(text).warnings, []);
});

test('gradients keep grapheme clusters intact and preserve both endpoints', () => {
  const output = designs.gradient('👨‍👩‍👧‍👧 e\u0301', '#ff0000', '#00ffff');
  assert.equal(output, '[color=#ff0000]👨‍👩‍👧‍👧[/color] [color=#00ffff]e\u0301[/color]');
  assert.equal(designs.gradient('單', '#000000', '#ffffff'), '[color=#000000]單[/color]');
  assert.throws(() => designs.gradient('a', 'invalid', '#ffffff'));
  const pureGradient = designs.materials.find(({ name }) => name === '純漸層');
  const preview = designs.buildMaterial(pureGradient, { title: 'Title', start: '#ffffff', end: '#8994b0' });
  assert.match(preview, /^\[centre\]\[size=150\]/);
  assert.match(bbcode.render(preview).html, /bbcode__align-centre/);
});

test('all decoration, palette and layout combinations render valid BBCode', () => {
  assert.equal(designs.layouts.some(({ id }) => id === 'Collab'), false);
  for (const [, start, end] of designs.palettes) {
    for (const entry of designs.materials) {
      const text = designs.buildMaterial(entry, { title: 'Hello! [img]', body: '留言[/notice]', start, end });
      assert.deepEqual(bbcode.render(text).warnings, [], entry.name);
      assert.doesNotMatch(text, /\[img\]/);
    }
  }
  for (const { id } of designs.layouts) {
    const opts = { layout: id, title: 'Title', message: '作者留言', bnText: 'Nominator', modsText: 'Modder', mv: 'example.com' };
    const text = designs.styledSections(templates, opts);
    assert.match(text, /作者留言/);
    assert.match(text, /Nominator/);
    assert.match(text, /Modder/);
    assert.match(text, /Music Video/);
    assert.match(text, /Expert/);
    const rowIndex = text.indexOf('[img]');
    const centerOpen = text.lastIndexOf('[centre]', rowIndex);
    const centerClose = text.lastIndexOf('[/centre]', rowIndex);
    assert.ok(rowIndex >= 0 && (centerOpen < 0 || centerClose > centerOpen), id);
    assert.deepEqual(bbcode.render(text).warnings, [], id);
  }
});

test('panel blocks match the generator in every layout with only visible checked difficulties', () => {
  const guest = { name: 'Hard', mode: 'mania', keys: 4, rating: 3.6, guestMappers: 'Guest | 123' };
  const entries = [
    { checked: true, item: guest },
    { checked: false, item: { name: 'Easy', mode: 'mania' } },
    { checked: true, item: { name: 'Other', mode: 'osu' } },
  ];
  const render = options => designs.styledSections(templates, options);
  for (const { id } of designs.layouts) {
    const options = { layout: id, title: 'Igaku', message: '一起玩', mode: 'mania', display: { keys: true },
      beatmapsetId: '2147831', modsText: 'Modder', bnText: 'Nominator', mv: 'example.org' };
    const panel = { ...options, badges: { entries } };
    const expected = render({ ...options, difficulties: [guest] });
    const block = blocks.panelBlock(panel, render);
    assert.equal(blocks.join([block], templates), expected);
    assert.deepEqual(JSON.parse(JSON.stringify(block)).panel, panel);
    assert.equal(blocks.join([{ ...block, hidden: true }], templates), '');
  }
});

test('only restore previous panel settings when they generate the exact saved source', () => {
  const panel = { title: 'Title', message: 'Hello', layout: 'Classic', badges: { entries: [] } };
  const renderPanel = options => designs.styledSections(templates, options);
  const options = { renderPanel, paragraphs: bbcode.paragraphs };
  const text = renderPanel({ ...panel, difficulties: [] });
  const restored = blocks.documentBlocks({ text, panel }, options);
  assert.deepEqual(restored, [blocks.panelBlock(panel, renderPanel)]);
  const changed = text + '\n\n[notice]A[/notice]';
  const edited = blocks.documentBlocks({ text: changed, panel }, options);
  assert.equal(blocks.join(edited, templates), changed);
  assert.ok(edited.every(item => item.type !== 'panel'));
  const hidden = blocks.make('text', { value: 'Hidden', hidden: true });
  const existing = [hidden, ...restored];
  assert.deepEqual(blocks.documentBlocks({ text, panel, blocks: existing }, options), existing);
});

test('editing existing paragraphs does not split nested blocks, code or malformed markup', () => {
  const sample = '[notice]\n[b]A[/b]\n[box=info]\ntext\n[/box]\n[/notice]\n\nB\n[code]a\n\nb[/code]';
  assert.equal(bbcode.paragraphs(sample).length, 3);
  const raw = ['plain', 'one\n\n\ntwo', sample, '[notice]\n\nbroken', '\n\n', '\n  \n[4K] Easy\n'];
  for (const source of raw) assert.equal(blocks.join(bbcode.paragraphs(source).map(blocks.parseBlock), templates), source);
});

test('moving the final notice above the first keeps the cover and the original spacing', () => {
  const cover = '[centre][img]https://example.org/banner.jpg[/img][/centre]';
  const details = '[notice]Easy\n[box=Mod]Names[/box][/notice]';
  const bn = '[notice][centre]BN\n\nPlayers[/centre][/notice]';
  for (const gap of ['\n', '\n\n', '\n\n\n']) {
    const source = cover + details + gap + bn;
    const original = bbcode.paragraphs(source).map(blocks.parseBlock).flatMap(blocks.separateCover);
    const moved = blocks.moveBlocks(original, { from: 2, to: 1 }, reorder.move);
    assert.equal(blocks.join(moved, templates), cover + bn + gap + details);
    assert.equal(blocks.join(original, templates), source);
    const restored = blocks.moveBlocks(moved, { from: 1, to: 2 }, reorder.move);
    assert.deepEqual(restored, original);
  }
});

test('moving an attached cover does not give its empty join to the notices', () => {
  const cover = '[centre][img]https://example.org/cover.jpg[/img][/centre]';
  const notices = '[notice]A[/notice]\n[notice]B[/notice]';
  const original = bbcode.paragraphs(cover + notices).map(blocks.parseBlock).flatMap(blocks.separateCover);
  const moved = blocks.moveBlocks(original, { from: 0, to: 2 }, reorder.move);
  assert.ok(blocks.join(moved, templates).startsWith(notices));
  assert.deepEqual(blocks.moveBlocks(moved, { from: 2, to: 0 }, reorder.move), original);
});

test('hidden and empty rows do not consume a visible separator when sorting', () => {
  const first = blocks.make('raw', { value: '[notice]A[/notice]', gap: '\n' });
  const last = blocks.make('raw', { value: '[notice]B[/notice]', gap: '' });
  const hidden = blocks.make('text', { value: 'Hidden', hidden: true });
  const empty = blocks.make('text');
  const moved = blocks.moveBlocks([first, hidden, empty, last], { from: 3, to: 0 }, reorder.move);
  assert.equal(blocks.join(moved, templates), last.value + '\n' + first.value);
  assert.equal(moved[2], hidden);
  assert.equal(moved[3], empty);
});

test('hidden blocks keep data outside the exported description and URLs must be safe', () => {
  const items = [blocks.make('text', { value: 'Hello', center: true }), blocks.make('mods', { value: 'Name', hidden: true })];
  assert.equal(blocks.join(items, templates), '[centre]Hello[/centre]');
  assert.equal(items[1].value, 'Name');
  assert.throws(() => blocks.join([blocks.make('image', { value: 'javascript:bad' })], templates));
  const panel = blocks.panelBlocks({ beatmapsetId: '123', bnText: 'BN', modsText: 'Mod' }, templates);
  assert.deepEqual(bbcode.render(blocks.join(panel, templates)).warnings, []);
});

test('legacy draft, manual versions, templates and independent drafts survive active item changes', () => {
  const storage = new Map([['old', 'first']]);
  const first = library.load({ getItem: key => storage.get(key) ?? null }, 'old');
  const initial = library.record(first, 'save');
  const next = library.updateActive(initial, { text: 'updated' });
  assert.equal(first.drafts[0].text, 'first');
  assert.equal(next.drafts[0].history[0].text, 'first');
  const state = { drafts: [...next.drafts, ...first.drafts], active: 1, templates: initial.drafts[0].history };
  const rest = library.remove(state, 'drafts', 0);
  assert.equal(rest.drafts[rest.active].text, 'first');
  assert.equal(rest.templates[0].text, 'first');
  assert.equal(library.remove(rest, 'drafts', 0).drafts[0].text, '');
});

test('a template text file preserves BBCode and blank lines without including private editor state', () => {
  const text = '[notice]譜面 🎵\n\n[b]Hello[/b][/notice]\n';
  const filename = library.templateFilename('譜面：A/B | C');
  assert.equal(filename, '譜面：A_B _ C.txt');
  const result = library.readTemplate(filename, '\uFEFF' + text.replaceAll('\n', '\r\n'));
  assert.deepEqual(result, { name: '譜面：A_B _ C', text, panel: null, blocks: null });
  assert.equal(library.readTemplate('Notes.TXT', text).text, text);
});

test('invalid template files are reported instead of creating unusable entries', () => {
  assert.throws(() => library.readTemplate('list.json', '[]'), /\.txt/);
  assert.throws(() => library.readTemplate('.txt', 'Text'), /命名/);
  assert.throws(() => library.readTemplate('blank.txt', ' \n\t'), /沒有內容/);
  assert.throws(() => library.readTemplate('binary.txt', 'a\0b'), /UTF-8/);
});

test('preview source locations distinguish repeated text and link errors to original positions', () => {
  const source = '[notice]\nHello here\n[b]Hello here[/b]\n[/notice]';
  const html = bbcode.render(source, { locate: true }).html;
  assert.match(html, /data-offset="9" data-length="10"/);
  assert.match(html, /data-offset="23" data-length="10"/);
  const text = templates.buildQuick('links').text;
  const issues = checks.placeholders(text);
  assert.deepEqual(issues.map(({ start, length }) => text.slice(start, start + length)), ['影片ID', 'example.com']);
});
