'use strict';

// Run from the project directory with node --test tests/difficulties.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const templates = require('../js/templates.js');
const bbcode = require('../js/bbcode.js');

const six = ['Easy', 'Normal', 'Hard', 'Insane', 'Extra', 'Expert'];
const names = items => items.map(item => item.name);
const preset = templates.getDifficultyPreset;

function checkRows(text, expected) {
  const rendered = bbcode.render(text);
  assert.deepEqual(rendered.warnings, []);
  const labels = [...text.matchAll(/\[\/img\]\[b\](.*?)\[\/b\]/g)].map(match => match[1]);
  assert.deepEqual(labels, expected);
}

test('panel and quick templates start from the same six difficulties', () => {
  assert.deepEqual(names(preset('standard-six')), six);
  checkRows(templates.buildPanel({}), six);
  checkRows(templates.buildQuick('difficulty').text, six);
  assert.equal(templates.buildPanel({ difficulties: [] }), '');
  assert.equal(templates.buildQuick('difficulty', { names: [] }), null);
});

test('editor badges match the exported icons for ratings, manual tiers and overrides', () => {
  const mode = 'mania';
  const rated = { name: '[4K] Special', mode, rating: 3.94 };
  const custom = { name: 'Finale', tier: 'ultra' };
  const overrides = { ...rated, badgeTier: 'hard' };
  const cases = [
    [rated, templates.difficultyIconUrl(rated.rating, mode)],
    [custom, templates.difficultyTierIconUrl(custom.tier, mode)],
    [overrides, templates.difficultyTierIconUrl(overrides.badgeTier, mode)],
  ];
  for (const [item, url] of cases) {
    assert.equal(templates.badgeUrl(item, item.name, mode), url);
    const [row] = templates.difficultyRows([item], mode);
    assert.ok(row.startsWith('[img]' + url + '[/img]'));
  }
});

test('game ladders preserve labels, order and game-specific tiers', () => {
  const games = {
    osu: ['Easy', 'Normal', 'Hard', 'Insane', 'Expert'],
    taiko: ['Kantan', 'Futsuu', 'Muzukashii', 'Oni', 'Inner Oni'],
    catch: ['Cup', 'Salad', 'Platter', 'Rain', 'Overdose'],
    mania: ['Easy', 'Normal', 'Hard', 'Insane', 'Expert'],
    iidx: ['Beginner', 'Normal', 'Hyper', 'Another', 'Black Another', 'Leggendaria'],
    djmax: ['EZ', 'NM', 'HD', 'MX', 'SC'],
    ez2: ['EZ', 'NM', 'HD', 'SHD', 'EX'],
    popn: ['Easy', 'Normal', 'Hyper', 'EX'],
    ddr: ['Beginner', 'Basic', 'Difficult', 'Expert', 'Challenge'],
    sdvx: ['BASIC', 'NOVICE', 'ADVANCED', 'EXHAUST', 'MAXIMUM', 'INFINITE', 'GRAVITY', 'HEAVENLY', 'VIVID'],
    arcaea: ['Past', 'Present', 'Future', 'Beyond'],
    maimai: ['EASY', 'BASIC', 'ADVANCED', 'EXPERT', 'MASTER', 'Re:MASTER'],
    chunithm: ['EASY', 'BASIC', 'ADVANCED', 'EXPERT', 'MASTER', "WORLD'S END"],
    ongeki: ['EASY', 'BASIC', 'ADVANCED', 'EXPERT', 'MASTER', 'LUNATIC'],
    cytus: ['Easy', 'Normal', 'Hard', 'Insane', 'Chaos'],
    deemo: ['Easy', 'Normal', 'Hard', 'Insane', 'Extra'],
    voez: ['Easy', 'Normal', 'Hard', 'Insane', 'Special'],
    touhou: ['Easy', 'Normal', 'Hard', 'Lunatic', 'Extra'],
    itg: ['Novice', 'Easy', 'Medium', 'Hard', 'Expert'],
    lanota: ['Whisper', 'Acoustic', 'Ultra', 'Master'],
  };
  for (const [id, expected] of Object.entries(games)) {
    checkRows(templates.buildPanel({ difficulties: preset(id) }), expected);
  }
  assert.equal(preset('ddr').find(row => row.name === 'Expert').tier, 'insane');
  assert.equal(preset('osu').find(row => row.name === 'Expert').tier, 'expert');
});

test('advanced choices contain the complete reference set and valid icons', () => {
  const advanced = templates.getAdvancedDifficulties();
  const requested = ['Beginner', 'Easy', 'Intermediate', 'Normal', 'Advanced', 'Hard', 'Hyper',
    'Insane', 'Another', 'Expert', 'Extra', 'Ultra', 'Extreme', 'Custom'];
  assert.deepEqual(names(advanced).slice(0, requested.length), requested);
  assert.equal(new Set(names(advanced)).size, advanced.length);
  const modes = { osu: 'o', taiko: 't', fruits: 'c', mania: 'm' };
  for (const [mode, suffix] of Object.entries(modes)) {
    const text = templates.buildPanel({ difficulties: advanced, mode });
    checkRows(text, names(advanced));
    assert.ok(text.includes('/expert-' + suffix + '.png[/img][b]Extra'));
    assert.ok(text.includes('/expertplus-' + suffix + '.png[/img][b]Ultra'));
  }
});

test('large panels preserve every custom label and neutralise embedded markup', () => {
  const batchSize = 60;
  const difficulties = Array.from({ length: batchSize }, (_, i) => ({ name: '[4K] Guest ' + i, tier: 'ultra' }));
  checkRows(templates.buildPanel({ difficulties }), names(difficulties));
  const safe = templates.cleanDiffName(' [4K]  [/b][img]https://example.com/x[/img] ');
  assert.ok(safe.startsWith('[4K] '));
  assert.ok(!safe.includes('[/b]') && !safe.includes('[img]'));
  assert.equal(templates.cleanDiffName(safe), safe);
});

test('automatic rows sort by rating and support same-name maps from different modes', () => {
  const beatmaps = [
    { version: 'Expert', mode: 'mania', difficulty_rating: 5.8 },
    { version: 'Expert', mode: 'osu', difficulty_rating: 4.7 },
    { version: 'Hard', mode: 'osu', difficulty_rating: 2.4 },
  ];
  const set = templates.normalizeBeatmapset({ beatmaps });
  const difficulties = [...set.beatmaps, { name: 'Guest', tier: 'ultra', mode: 'osu' }];
  checkRows(templates.buildPanel({ difficulties, mode: 'all' }), ['Hard', 'Expert', 'Expert', 'Guest']);
  const output = templates.buildPanel({ difficulties, mode: 'osu' });
  checkRows(output, ['Hard', 'Expert', 'Guest']);
  assert.ok(output.includes('std/stars_4.7.png'));
  assert.ok(output.includes('expertplus-o.png'));
});
