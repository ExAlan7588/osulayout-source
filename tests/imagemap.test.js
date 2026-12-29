'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const maps = require('../js/imagemap');
const { layout } = require('../js/collage');
const blocks = require('../js/blocks');
const templates = require('../js/templates');
const bbcode = require('../js/bbcode');
const { move } = require('../js/reorder');

const url = 'https://example.org/collab.png';
const image = { width: 1600, height: 560 };
const grid = (count, columns, gutter = 0) => layout(count, { columns, gutter, height: image.height });
const members = [
  { profile: '12', title: '左邊的朋友' },
  { profile: 'https://osu.ppy.sh/users/34#mania', title: '中間的朋友' },
  { profile: '56', title: '右邊的朋友' },
];

function cover(items) {
  return maps.fromCells(grid(items.length, items.length), items, image);
}

test('three avatars use true cell boundaries and links move with the images', () => {
  const regions = cover(move(members, 0, 2));
  assert.deepEqual(regions.map(region => [region.left, region.width]), [[0, 33.3125], [33.3125, 33.375], [66.6875, 33.3125]]);
  const code = maps.build(url, regions);
  assert.match(code, /0 0 33.3125 100 https:\/\/osu.ppy.sh\/users\/34 中間的朋友/);
  assert.match(code, /66.6875 0 33.3125 100 https:\/\/osu.ppy.sh\/users\/12 左邊的朋友/);
  const rendered = bbcode.render(code);
  assert.deepEqual(rendered.warnings, []);
  assert.equal((rendered.html.match(/<a class="imagemap__link"/g) ?? []).length, 3);
});

test('one existing illustration can be split into two independently clickable halves', () => {
  const code = maps.build(url, cover(members.slice(0, 2)));
  assert.ok(code.includes('\n0 0 50 100 https://osu.ppy.sh/users/12'));
  assert.ok(code.includes('\n50 0 50 100 https://osu.ppy.sh/users/34'));
});

test('blank cards stay unlinked, and a tooltip without a profile still displays', () => {
  const code = maps.build(url, cover([{}, { title: '[guest] "A"' }, members[2]]));
  const { html } = bbcode.render(code);
  assert.equal(maps.parse(code).regions.length, 2);
  assert.match(html, /<span class="imagemap__link"[^>]+title="［guest］ &quot;A&quot;"/);
  assert.equal(maps.build(url, cover([{}])), '');
  for (const invalid of ['https://osu.ppy.sh.example.org/users/23', 'http://example.org/users/23', 'https://osu.ppy.sh/beatmapsets/42']) {
    assert.throws(() => maps.build(url, cover([members[0], { profile: invalid }])), /第 2 格/);
  }
});

test('multi-row coordinates leave the gutters unlinked and survive BBCode parsing', () => {
  const regions = maps.fromCells(grid(3, 2, 12), members, image);
  assert.ok(regions[2].top > regions[0].height);
  assert.ok(regions[1].left > regions[0].width);
  assert.equal(regions[2].top + regions[2].height, 100);
  const code = '[centre]' + maps.build(url, regions) + '[/centre]';
  const parsed = blocks.parseBlock({ value: code, gap: '\n' });
  assert.equal(parsed.type, 'image');
  assert.equal(parsed.regions.length, 3);
  assert.equal(blocks.join([parsed], templates), code);
});

test('linked covers retain editable regions in panel and block exports and touch the Notice', () => {
  const regions = cover(members);
  const main = blocks.make('image', { value: url, regions });
  const notice = blocks.make('notice', { children: [blocks.make('text', { value: '內容' })] });
  const code = blocks.join([main, notice], templates);
  assert.match(code, /\[\/imagemap\]\[\/centre\]\n\[notice\]/);
  assert.doesNotMatch(bbcode.render(code).html, /<br>/);
  const settings = { coverUrl: url, coverRegions: regions, difficulties: ['Easy'] };
  assert.ok(templates.buildPanel(settings).startsWith('[centre][imagemap]\n'));
  assert.deepEqual(blocks.panelBlocks(settings, templates)[0].regions, regions);
});