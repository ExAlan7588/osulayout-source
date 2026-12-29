'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bbcode = require('../js/bbcode');
const templates = require('../js/templates');
const blocks = require('../js/blocks');
const { replacement, PRESETS } = require('../js/preview-editor');

function pair(source, tag) {
  const html = bbcode.render(source, { locate: true }).html;
  const matches = [...html.matchAll(/data-bb="(\w+)" data-range="([\d:]+)"/g)];
  const entry = matches.filter(match => match[1] === tag).at(-1);
  if (!entry) return null;
  const [start, inner, outer, end] = entry[2].split(':').map(Number);
  return { start, inner, outer, end };
}

function target(source, label) {
  const start = source.lastIndexOf(label);
  const colorRange = pair(source, 'color');
  const imageRange = pair(source, 'img');
  const link = pair(source, 'url');
  return {
    source, start, end: start + label.length, label, link, colorRange, imageRange, image: Boolean(imageRange),
    href: link ? source.slice(link.start + '[url='.length, link.inner - 1) : '',
    color: colorRange ? source.slice(colorRange.start + '[color='.length, colorRange.inner - 1) : '',
  };
}

function apply(change) {
  return change.source.slice(0, change.start) + change.text + change.source.slice(change.end);
}

test('editing the second BN preserves the first, styling, hidden blocks and source gaps', () => {
  const original = templates.buildBnBlock('ぴ | 123\nぴ | 456', true);
  const hidden = blocks.make('mods', { value: 'Hidden', hidden: true });
  const raw = blocks.make('raw', { value: original });
  const items = [blocks.make('text', { value: 'Intro', gap: '\n\n\n' }), hidden, raw];
  const source = blocks.join(items, templates);
  const change = replacement(target(source, 'ぴ'), { label: 'Name', href: 'https://osu.ppy.sh/users/789', color: PRESETS.NAT });
  const edited = blocks.editBlocks(items, change, templates);
  assert.equal(edited.blocks[1], hidden);
  assert.equal(blocks.join(edited.blocks, templates), apply(change));
  assert.ok(apply(change).startsWith('Intro\n\n\n[notice]'));
  assert.ok(apply(change).includes('/123][color=#bb99ff][b]ぴ[/b][/color][/url] | [url=https://osu.ppy.sh/users/789][color=#FA371A][b]Name[/b][/color][/url]'));
  assert.equal(raw.value, original);
});

test('changing a preview role color in the block editor replaces it and preserves the selected size', () => {
  for (const size of ['', '50', '85', '100', '125', '150', '200']) {
    const original = blocks.make('text', { value: 'Player', size, color: PRESETS.NAT });
    const source = blocks.join([original], templates);
    const [parsed] = bbcode.paragraphs(source).map(blocks.parseBlock);
    assert.equal(parsed.color, PRESETS.NAT);
    assert.equal(parsed.size, size);
    assert.equal(blocks.join([parsed], templates), source);
    const recolored = blocks.join([{ ...parsed, color: PRESETS.BN }], templates);
    assert.equal(recolored, source.replace(PRESETS.NAT, PRESETS.BN));
  }
});

test('mixed colors and incomplete formatting remain unchanged in the raw block editor', () => {
  const mixed = `[color=${PRESETS.NAT}]A[/color][color=${PRESETS.BN}]B[/color]`;
  for (const source of [mixed, `[size=150]${mixed}[/size]`, '[color=#bb99ff]Player', '[size=150]Player[/color]']) {
    const parsed = blocks.parseBlock({ value: source, gap: '' });
    assert.equal(parsed.type, 'raw');
    assert.equal(blocks.join([parsed], templates), source);
  }
});

test('remove nested color and link without losing surrounding styles', () => {
  const source = '[notice][url=https://example.org][color=#abc][b]Name[/b][/color][/url][/notice]';
  const change = replacement(target(source, 'Name'), { label: 'Player', href: '', color: '' });
  assert.equal(apply(change), '[notice][b]Player[/b][/notice]');
});

test('cover next to notice can be relinked, reloaded, or hidden independently', () => {
  const url = 'https://img.example.org/banner.jpg';
  const source = `[centre][img]${url}[/img][/centre][notice]Body[/notice]`;
  const items = bbcode.paragraphs(source).map(blocks.parseBlock).flatMap(blocks.separateCover);
  assert.deepEqual(items.map(item => item.type), ['image', 'raw']);
  assert.equal(blocks.join(items, templates), source);
  const fields = { label: 'https://img.example.org/new.jpg', href: 'https://example.org', color: '' };
  const change = replacement(target(source, url), fields);
  const edited = blocks.editBlocks(items, change, templates).blocks;
  assert.equal(edited[0].type, 'image');
  assert.equal(edited[0].href, fields.href);
  assert.equal(blocks.join(edited, templates), apply(change));
  const parsed = bbcode.paragraphs(apply(change)).map(blocks.parseBlock).flatMap(blocks.separateCover);
  assert.equal(parsed[0].value, fields.label);
  assert.equal(blocks.join([{ ...parsed[0], hidden: true }, parsed[1]], templates), '[notice]Body[/notice]');
});

test('new links put role colors inside anchors and retain structured block fields', () => {
  const items = [blocks.make('text', { value: 'Player', color: PRESETS.BN, center: true })];
  const source = blocks.join(items, templates);
  const fields = { label: 'Player', color: PRESETS.NAT, href: 'https://example.org' };
  const change = replacement(target(source, 'Player'), fields);
  assert.equal(apply(change), '[centre][url=https://example.org][color=#FA371A]Player[/color][/url][/centre]');
  assert.equal(blocks.editBlocks(items, change, templates).blocks[0].type, 'link');
  assert.match(templates.buildBnBlock('Player', true, PRESETS.NAT), /\[color=#FA371A\]\[b\]Player/);
  assert.match(templates.buildModsBlock('Player', true, PRESETS.BN), /\[color=#bb99ff\]Player/);
});

test('autolink positions distinguish surrounding plain text, invalid links and markup are rejected', () => {
  const source = '前 https://example.org 後';
  const html = bbcode.render(source, { locate: true }).html;
  assert.match(html, /data-offset="2" data-length="19" data-bb="auto"/);
  const item = target('Player', 'Player');
  const fields = { label: 'Player', href: '', color: '' };
  for (const href of ['javascript:bad', 'https://example.org]x[/url]', 'https://']) {
    assert.throws(() => replacement(item, { ...fields, href }), /網址/);
  }
  assert.throws(() => replacement(item, { ...fields, color: '#abc]bad' }), /色碼/);
  assert.throws(() => replacement(item, { ...fields, label: '[/url]' }), /純文字/);
});
