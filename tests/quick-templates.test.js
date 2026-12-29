'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildQuick, joinBlocks, buildPanel } = require('../js/templates.js');
const { render } = require('../js/bbcode.js');

test('an empty queue produces no insertion and a single item retains its selection', () => {
  assert.equal(joinBlocks([]), null);
  const item = buildQuick('notice');
  assert.deepEqual(joinBlocks([item]), item);
  assert.equal(buildQuick('cover'), null);
});

test('a panel, cover, and templates insert in order and select the first editable text', () => {
  const url = 'https://assets.ppy.sh/beatmaps/1953436/covers/card@2x.jpg';
  const cover = buildQuick('cover', { url });
  const text = buildPanel({ bnText: 'Murumoo', difficulties: [] });
  const panel = { text, sel: [text.length, text.length] };
  const mods = buildQuick('mods');
  const quote = buildQuick('quote');
  const batch = joinBlocks([cover, panel, mods, quote]);
  assert.equal(batch.text, ['[centre][img]' + url + '[/img][/centre]', text, mods.text, quote.text].join('\n\n'));
  assert.equal(batch.text.slice(...batch.sel), '使用者一');
  assert.deepEqual(render(batch.text).warnings, []);
});

test('repeated templates keep each set of badges and put the caret after the final block', () => {
  const easy = buildQuick('difficulty', { names: ['Easy'], mode: 'osu' });
  const hard = buildQuick('difficulty', { names: ['Hard'], mode: 'mania' });
  const batch = joinBlocks([easy, hard, easy]);
  assert.equal(batch.text, easy.text + '\n\n' + hard.text + '\n\n' + easy.text);
  assert.match(batch.text, /easy-o\.png/);
  assert.match(batch.text, /hard-m\.png/);
  assert.deepEqual(batch.sel, [batch.text.length, batch.text.length]);
  assert.deepEqual(render(batch.text).warnings, []);
});
