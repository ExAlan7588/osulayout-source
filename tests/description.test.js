'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseId, descriptionOf } = require('../js/description');
const { readBeatmapset } = require('../js/templates');
const { render } = require('../js/bbcode');

const SET_ID = '2654549';
const LINK = 'https://osu.ppy.sh/beatmapsets/' + SET_ID;

test('empty and bracketed box titles retain their labels without changing anonymous spoilers', () => {
  const source = '[box=]A[/box][box=[4K] Credits]B[/box][spoilerbox]C[/spoilerbox]';
  const { html, warnings } = render(source);
  assert.deepEqual(warnings, []);
  const labels = Array.from(html.matchAll(/class="bbcode-spoilerbox__link-text">([^<]*)</g), match => match[1]);
  assert.deepEqual(labels, ['', '[4K] Credits', 'SPOILER']);
  assert.match(html, /aria-label="切換收合內容"/);
});

test('description lookup takes the set ID, not the difficulty or query string', () => {
  for (const value of [LINK, LINK + '#osu/6005294', LINK + '/?x=5#mania/8', 'osu.ppy.sh/s/' + SET_ID, '  ' + SET_ID]) {
    assert.equal(parseId(value), SET_ID);
  }
});

test('rejects unrelated hosts, difficulty-only URLs and incomplete IDs', () => {
  for (const input of ['', '0', '-1', '123abc', LINK + '/file', 'https://osu.ppy.sh/beatmaps/6005294',
    'https://example.org/beatmapsets/2654549', 'https://osu.ppy.sh.example.org/s/1', 'https://osu.ppy.sh@other.example/s/1']) {
    assert.throws(() => parseId(input), /譜面/);
  }
});

test('public page extraction isolates the requested description from unrelated HTML and fields', () => {
  const html = '<div class="bbcode"><strong>Test</strong></div>';
  const data = { id: Number(SET_ID), artist: 'Artist', title: 'Title', creator: 'Mapper', description: { description: html }, beatmaps: [] };
  const page = '<script>unrelated()</script><script type="application/json" id="json-beatmapset">' + JSON.stringify(data) + '</script>';
  assert.deepEqual(descriptionOf(readBeatmapset(page), SET_ID), { id: SET_ID, artist: 'Artist', title: 'Title', creator: 'Mapper', html });
  assert.throws(() => descriptionOf(data, '42'), /不符/);
  assert.throws(() => descriptionOf({ ...data, description: null }, SET_ID), /沒有公開說明/);
  assert.throws(() => descriptionOf({ ...data, description: {} }, SET_ID), /Description/);
  assert.throws(() => readBeatmapset('<html>not a map</html>'), /找不到/);
  assert.throws(() => readBeatmapset('{'), SyntaxError);
});
