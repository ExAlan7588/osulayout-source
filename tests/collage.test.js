'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { get } = require('node:http');
const { crop, layout, pan, draggedLevel, place, stagger, sourceRequest } = require('../js/collage');
const { move } = require('../js/reorder');
const maps = require('../js/imagemap');
const { editorServer } = require('../server');
const { LOCAL_ORIGIN } = require('../js/description');
const blocks = require('../js/blocks');
const templates = require('../js/templates');
const bbcode = require('../js/bbcode');

const CARD = { height: 560, gutter: 0 };
const imageUrl = 'https://example.org/collab.png';
const imageCode = '[centre][img]' + imageUrl + '[/img][/centre]';
const noticeCode = '[notice]\n內容\n[/notice]';

for (const count of [2, 4, 5, 9]) {
  test(count + ' pictures can fill a single row without border pixels or distortion', () => {
    const cells = layout(count, { ...CARD, columns: count });
    assert.equal(cells.length, count);
    assert.equal(cells.at(-1).x + cells.at(-1).width, 1600);
    for (const [index, cell] of cells.entries()) {
      assert.equal(cell.y, 0);
      assert.equal(cell.height, CARD.height);
      const previous = cells[index - 1];
      assert.equal(cell.x, previous ? previous.x + previous.width : 0);
    }
  });
}

test('the last row stays centered and spacing is applied in both directions', () => {
  const cells = layout(5, { height: 900, gutter: 10, columns: 3 });
  const [first, second, third, fourth, fifth] = cells;
  assert.equal(second.x - first.x - first.width, 10);
  assert.equal(fourth.y - third.height, 10);
  assert.equal(fifth.y + fifth.height, 900);
  assert.ok(Math.abs(fourth.x - (1600 - fifth.x - fifth.width)) <= 1);
});

test('invalid layout inputs give actionable errors', () => {
  assert.throws(() => layout(5, { ...CARD, columns: 0 }), /每列張數/);
  assert.throws(() => layout(5, { ...CARD, columns: 2, gutter: -1 }), /間距/);
  assert.throws(() => layout(5, { ...CARD, columns: 1, gutter: 700 }), /格子/);
});

test('panning reveals the image edge and preserves the source aspect ratio', () => {
  const cell = { width: 400, height: 400 };
  const item = { bitmap: { width: 2000, height: 1000 }, horizontal: 0.5, vertical: 0.5 };
  assert.deepEqual(crop(item, cell), { x: 500, y: 0, w: 1000, h: 1000, travelX: 400, travelY: 0 });
  const moved = pan({ item, cell, start: { x: 10, y: 15 } }, { x: 400, y: 90 });
  assert.equal(moved.horizontal, 0);
  assert.equal(moved.vertical, 0.5);
  assert.equal(item.horizontal, 0.5);
});

const SPACE = 20;
const avatars = ['11', '22', '33', '44', '55'].map(profile => ({
  profile, title: '玩家' + profile, level: 0.5, horizontal: 0.5, vertical: 0.5,
  bitmap: { width: 500, height: 500 },
}));
const row = layout(avatars.length, { ...CARD, columns: avatars.length });

test('staggering five portraits keeps equal heights and alignment restores the original grid', () => {
  const items = stagger(avatars);
  const cells = place(row, items, SPACE);
  assert.deepEqual(cells.map(cell => cell.y), [0, 112, 0, 112, 0]);
  assert.ok(cells.every(cell => cell.width === 320 && cell.height === 448));
  assert.ok(avatars.every(item => item.level === 0.5));
  assert.deepEqual(place(row, items, 0), row);
});

test('vertical dragging moves the entire tile even if its photo has no vertical crop travel', () => {
  const item = avatars[0];
  const [cell] = place(row, avatars, SPACE);
  assert.equal(crop(item, cell).travelY, 0);
  const drag = { item, travel: row[0].height - cell.height, start: { x: 80, y: 90 } };
  const level = draggedLevel(drag, { x: 400, y: 118 });
  assert.equal(level, 0.75);
  const moved = place(row, avatars.with(0, { ...item, level }), SPACE);
  assert.equal(moved[0].y, cell.y + 28);
  assert.equal(moved[1].y, cell.y);
  assert.equal(draggedLevel(drag, { y: -100 }), 0);
  assert.equal(draggedLevel(drag, { y: 800 }), 1);
});

test('reordering and resizing keep profile hitboxes on visible pixels only', () => {
  const items = move(stagger(avatars), 0, 3);
  const cells = place(row, items, SPACE);
  const regions = maps.fromCells(cells, items, { width: 1600, height: CARD.height });
  const parsed = maps.parse(maps.build(imageUrl, regions));
  assert.deepEqual(parsed.regions[0], {
    left: 0, top: 20, width: 20, height: 80, profile: 'https://osu.ppy.sh/users/22', title: '玩家22',
  });
  assert.deepEqual(parsed.regions[3], {
    left: 60, top: 0, width: 20, height: 80, profile: 'https://osu.ppy.sh/users/11', title: '玩家11',
  });
  const square = layout(items.length, { height: 1600, gutter: 0, columns: items.length });
  assert.deepEqual(maps.fromCells(place(square, items, SPACE), items, { width: 1600, height: 1600 }), regions);
});

test('staggering stays inside each row, including an incomplete final row with gutters', () => {
  const grid = layout(avatars.length, { ...CARD, columns: 2, gutter: 13 });
  const cells = place(grid, stagger(avatars), 37);
  for (const [index, cell] of cells.entries()) {
    const slot = grid[index];
    assert.equal(cell.x, slot.x);
    assert.ok(cell.y >= slot.y && cell.y + cell.height <= slot.y + slot.height);
    assert.ok(cell.height > 0);
  }
  assert.equal(cells[2].y - (cells[1].y + cells[1].height), 13);
});

test('unusable row heights report the spacing problem instead of emitting empty hitboxes', () => {
  const strip = layout(avatars.length, { height: avatars.length, columns: 1, gutter: 0 });
  assert.throws(() => place(strip, avatars, SPACE), /增加上下留白/);
  assert.throws(() => place(strip, avatars, 99), /減少上下留白/);
});

test('generated images have no blank line before the next visible Notice and offsets still match', () => {
  const cover = blocks.make('image', { value: imageUrl });
  const hidden = blocks.make('text', { value: '隱藏', hidden: true });
  const empty = blocks.make('notice');
  const notice = blocks.make('notice', { children: [blocks.make('text', { value: '內容' })] });
  const compiled = blocks.compose([cover, hidden, empty, notice], templates);
  assert.equal(compiled.text, imageCode + '\n' + noticeCode);
  assert.equal(compiled.text.slice(compiled.ranges[1].start, compiled.ranges[1].end), '內容');
  assert.doesNotMatch(bbcode.render(compiled.text).html, /<br>/);
  assert.equal(blocks.join([{ ...cover, center: false }, notice], templates), imageCode.slice(8, -9) + noticeCode);
});

test('handwritten image spacing survives opening and exporting the same description', () => {
  const text = imageCode + '\n\n' + noticeCode;
  const items = blocks.documentBlocks({ text }, { paragraphs: bbcode.paragraphs, templates });
  assert.equal(blocks.join(items, templates), text);
  assert.match(bbcode.render(text).html, /<br>/);
});

test('stacked covers and Notices remove only automatic blank lines in existing block drafts', () => {
  const mapped = blocks.make('image', { value: imageUrl, regions: [{
    left: 0, top: 0, width: 50, height: 100, profile: '11', title: 'Guest',
  }] });
  const image = blocks.make('image', { value: imageUrl });
  const notice = blocks.make('notice', { children: [blocks.make('text', { value: '內容' })] });
  const items = [mapped, blocks.make('text'), image, notice, { ...image, hidden: true }, notice];
  const mapCode = blocks.join([mapped], templates);
  const old = [mapCode, imageCode + '\n' + noticeCode, noticeCode].join('\n\n');
  assert.ok(blocks.matchesPreviousSpacing({ text: old }, items, templates));
  assert.ok(blocks.matchesPreviousSpacing({ text: [mapCode, imageCode, noticeCode, noticeCode].join('\n\n') }, items, templates));
  assert.equal(blocks.matchesPreviousSpacing({ text: old + '\n' }, items, templates), false);
  const { text, ranges } = blocks.compose(items, templates);
  assert.equal(text, [mapCode, imageCode, noticeCode, noticeCode].join('\n'));
  assert.doesNotMatch(bbcode.render(text).html, /<br>/);
  assert.deepEqual(ranges.map(({ start, end }) => text.slice(start, end)), [mapCode, imageCode, '內容', '內容']);
});

test('stacking retains manual source spacing and normal text paragraph breaks', () => {
  for (const part of [noticeCode, imageCode]) {
    const text = [part, part, '文字段落'].join('\n\n');
    const items = blocks.documentBlocks({ text }, { paragraphs: bbcode.paragraphs, templates });
    assert.equal(blocks.join(items, templates), text);
  }
  const body = blocks.make('text', { value: '文字' });
  const notice = blocks.make('notice', { children: [body, body] });
  assert.equal(blocks.join([notice, body], templates), '[notice]\n文字\n\n文字\n[/notice]\n\n文字');
});

test('queued cover and Notice pairs stack with the correct placeholder offset', () => {
  const cover = { id: 'cover', ...templates.buildQuick('cover', { url: imageUrl }) };
  const notice = { id: 'notice', ...templates.buildQuick('notice') };
  const batch = templates.joinBlocks([cover, cover, notice, notice]);
  assert.equal(batch.text, [imageCode, imageCode, notice.text, notice.text].join('\n'));
  assert.equal(batch.text.slice(...batch.sel), '提示標題');
});

test('the published collage URL overrides the beatmap artwork in panels and split blocks', () => {
  const options = { beatmapsetId: '2645330', coverUrl: imageUrl, difficulties: ['Easy'] };
  assert.ok(templates.buildPanel(options).startsWith(imageCode + '\n[notice]'));
  const [cover] = blocks.panelBlocks(options, templates);
  assert.equal(cover.value, imageUrl);
  assert.throws(() => templates.buildPanel({ ...options, coverUrl: 'https://example.org/[b]' }), /封面圖片網址/);
});

test('a queued cover before a Notice uses one newline and selects the intended placeholder', () => {
  const cover = { id: 'cover', ...templates.buildQuick('cover', { url: imageUrl }) };
  const notice = templates.buildQuick('notice');
  const entry = templates.joinBlocks([cover, notice]);
  assert.equal(entry.text, imageCode + '\n' + notice.text);
  assert.equal(entry.text.slice(...entry.sel), '提示標題');
  assert.equal(blocks.quickBlocks('cover', { url: imageUrl }, cover.text)[0].value, imageUrl);
});

test('official IDs, links and artwork resolve to known local cover routes', () => {
  const validate = url => new URL(url).href;
  const request = value => sourceRequest(value, validate, LOCAL_ORIGIN);
  const expected = { url: LOCAL_ORIGIN + '/api/cover/42/card', name: 'osu! #42', official: true };
  for (const value of ['42', 'https://osu.ppy.sh/beatmapsets/42#mania/123', 'osu.ppy.sh/s/42', 'https://assets.ppy.sh/beatmaps/42/covers/card@2x.jpg']) {
    assert.deepEqual(request(value), expected);
  }
  assert.equal(request('https://assets.ppy.sh/beatmaps/42/covers/fullsize.jpg').url, LOCAL_ORIGIN + '/api/cover/42/fullsize');
  assert.deepEqual(request(imageUrl), { url: imageUrl, name: imageUrl, official: false });
});

function getLocal(url, headers) {
  return new Promise((resolve, reject) => {
    get(url, { headers }, async response => {
      try {
        const chunks = [];
        for await (const chunk of response) chunks.push(chunk);
        resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) });
      } catch (error) { reject(error); }
    }).on('error', reject);
  });
}

test('the local cover route forwards only osu! artwork and preserves image bytes', async t => {
  const payload = Buffer.from('ffd8ffd9', 'hex');
  const fetched = [];
  const server = editorServer(async (url, { redirect }) => {
    fetched.push({ url, redirect });
    return new Response(payload, { headers: { 'Content-Type': 'image/jpeg' } });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const local = 'http://127.0.0.1:' + server.address().port;
  const headers = { Host: new URL(LOCAL_ORIGIN).host, Origin: 'null' };
  const response = await getLocal(local + '/api/cover/42/card', headers);
  assert.equal(response.status, 200);
  assert.equal(response.headers['access-control-allow-origin'], 'null');
  assert.equal(response.headers['content-type'], 'image/jpeg');
  assert.deepEqual(response.body, payload);
  const invalid = await getLocal(local + '/api/cover/42/unknown', headers);
  assert.equal(invalid.status, 404);
  assert.deepEqual(fetched, [{ url: 'https://assets.ppy.sh/beatmaps/42/covers/card@2x.jpg', redirect: 'error' }]);
});
