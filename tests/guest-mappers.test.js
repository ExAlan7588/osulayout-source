'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGuestMappers, difficultyRows, buildPanel, buildQuick } = require('../js/templates.js');
const { render } = require('../js/bbcode.js');

const easy = { name: '[4K] Easy', mode: 'mania', rating: 1.66 };
const hard = { name: 'Hard', tier: 'hard' };
const guestMappers = '  Guest One  \r\n\r\n  Guest Two | 1234  ';

test('guest mapper input preserves names and optional profile IDs in line order', () => {
  assert.deepEqual(parseGuestMappers(guestMappers), {
    entries: [{ name: 'Guest One', id: '' }, { name: 'Guest Two', id: '1234' }],
    error: '',
  });
  assert.deepEqual(parseGuestMappers(' \n\t'), { entries: [], error: '' });
});

test('credits attach to the chosen difficulty only, with one profile link per mapper', () => {
  const names = [{ ...easy, guestMappers }, hard];
  const [easyRow, hardRow] = difficultyRows([easy, hard]);
  const credit = ' mapped by [url=https://osu.ppy.sh/users/Guest%20One]Guest One[/url], ' +
    '[url=https://osu.ppy.sh/users/1234]Guest Two[/url]';
  const rows = [easyRow + credit, hardRow];
  assert.deepEqual(difficultyRows(names), rows);
  assert.equal(buildQuick('difficulty', { names }).text, rows.join('\n'));
  const panel = buildPanel({ difficulties: names });
  assert.equal(panel, '[notice]\n' + rows.join('\n') + '\n[/notice]');
  assert.deepEqual(render(panel).warnings, []);
  assert.equal(buildPanel({ difficulties: names, mode: 'osu' }), buildPanel({ difficulties: [hard], mode: 'osu' }));
});

test('clearing mapper names restores the original badge and BBCode', () => {
  assert.deepEqual(difficultyRows([{ ...hard, guestMappers: '  \n ' }]), difficultyRows([hard]));
  assert.deepEqual(difficultyRows([{ ...easy, guestMappers: '' }]), difficultyRows([easy]));
});

test('malformed guest entries report the source line and prevent partial output', () => {
  for (const invalid of [' | 123', 'Alex | ', 'Alex | 2.4', 'Alex | 123 | 456', 'Alex | [123]']) {
    const text = 'Valid\n\n' + invalid;
    const { entries, error } = parseGuestMappers(text);
    assert.deepEqual(entries, []);
    assert.match(error, /第 3 行/);
    const difficulties = [{ ...hard, guestMappers: text }];
    assert.throws(() => buildPanel({ difficulties }), { name: 'TypeError', message: error });
  }
});

test('mapper names cannot add BBCode tags or change the profile link target', () => {
  const player = '[/url][img]abc[/img]';
  const [row] = difficultyRows([{ ...hard, guestMappers: player }]);
  const link = '[url=https://osu.ppy.sh/users/' + encodeURIComponent(player) + ']';
  assert.ok(row.endsWith(link + '［/url］［img］abc［/img］[/url]'));
  assert.deepEqual(render(row).warnings, []);
});
