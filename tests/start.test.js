'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { panelRequest } = require('../js/start');
const { parseId } = require('../js/description');
const { layouts, styledSections } = require('../js/designs');
const templates = require('../js/templates');

const SET_ID = '2147831';
const URL_WITH_DIFFICULTY = 'https://osu.ppy.sh/beatmapsets/' + SET_ID + '#osu/1234567';

test('reading a map starts with its difficulties, keeping the set ID when opening layout options', () => {
  for (const value of [SET_ID, URL_WITH_DIFFICULTY]) {
    assert.deepEqual(panelRequest({ value }, parseId), { id: SET_ID, page: 'mapFields' });
    assert.deepEqual(panelRequest({ value, fromTemplate: true }, parseId), { id: SET_ID, page: 'layoutFields' });
  }
});

test('the lookup rejects missing IDs, and a malformed URL is never replaced by an example map', () => {
  assert.throws(() => panelRequest({ value: '  ' }, parseId), /從空白開始/);
  const value = 'https://example.org/beatmapsets/' + SET_ID;
  for (const fromTemplate of [true, false]) {
    assert.throws(() => panelRequest({ value, fromTemplate }, parseId), /譜面/);
  }
});

test('all layout choices start without a cover when no map was supplied', () => {
  const request = panelRequest({ value: '  ', fromTemplate: true }, parseId);
  assert.deepEqual(request, { id: '', page: 'layoutFields' });
  for (const { id: layout } of layouts) {
    const options = { layout, title: 'Title', message: 'Intro', beatmapsetId: request.id };
    const text = styledSections(templates, options);
    assert.match(text, /\[notice\]/);
    assert.doesNotMatch(text, /\/covers\//);
  }
});
