'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const bbcode = require('../js/bbcode');
const templates = require('../js/templates');
const designs = require('../js/designs');
const blocks = require('../js/blocks');

const sample = { title: '1234', message: '作者留言', display: { badges: false } };
const render = options => designs.styledSections(templates, options);
const clean = text => text.replace(/\[\/?color[^\]]*\]/g, '');
const align = (text, enabled) => enabled ? '[centre]' + text + '[/centre]' : text;
const heading = '[size=150][b]1234[/b][/size]';

const decorations = { top: '黑膠唱片', divider: '細線', bottom: '群星軌跡' };
const material = name => designs.materials.find(option => option.name === name);

test('upper and lower frames can be picked independently with a divider immediately after the message', () => {
  for (const { id: layout } of designs.layouts) {
    const options = { ...sample, layout, decorations, mv: 'example.org', difficulties: ['Hard'], modsText: 'Host' };
    const text = render(options);
    const output = clean(text);
    const line = material(decorations.divider).top;
    assert.ok(output.includes(heading + '\n\n' + align(material(decorations.top).top, true)), layout);
    assert.ok(output.includes('作者留言\n\n[centre][b]' + line + '[/b][/centre]'), layout);
    assert.ok(output.endsWith(align(material(decorations.bottom).bottom, true) + '\n[/notice]'), layout);
    assert.equal(output.split(line).length, 2, layout);
    assert.doesNotMatch(output, /DIFFICULTIES|Line-up/);
    assert.deepEqual(bbcode.render(text).warnings, [], layout);
  }
});

test('hiding one edge preserves the opposite default through panel edits, storage and reset', () => {
  const panel = { ...sample, layout: 'Pastel', badges: { entries: [] }, decorations: { top: '', divider: '星塵' } };
  const saved = JSON.parse(JSON.stringify(blocks.panelBlock(panel, render)));
  const edited = blocks.panelBlock({ ...saved.panel, message: '新留言' }, render);
  const output = clean(edited.value);
  const frame = material('天使羽翼');
  assert.ok(!output.includes(frame.top) && output.includes(frame.bottom));
  assert.ok(output.includes('新留言\n\n[centre][b]' + material('星塵').top));
  const original = render({ ...sample, layout: 'Pastel' });
  assert.equal(render({ ...sample, layout: 'Pastel', decorations: {} }), original);
  assert.ok(clean(original).includes(frame.top));
  assert.throws(() => render({ ...panel, decorations: { bottom: '[img]' } }), /找不到裝飾素材/);
});

test('library frames insert as independently editable sections while preserving gradients and exact preview', () => {
  const options = { title: 'Hi [name]', body: '作者留言', start: '#ff99bb', end: '#bb99ff' };
  for (const entry of designs.materials) {
    const items = blocks.materialBlocks(entry, options);
    assert.equal(blocks.join(items, templates), designs.buildMaterial(entry, options), entry.name);
    if (entry.kind !== '邊框') continue;
    const [frame] = items;
    assert.equal(frame.type, 'notice');
    assert.deepEqual(frame.children.map(row => row.type), ['divider', 'text', 'text', 'divider']);
    const replacement = { ...frame.children[0], value: material('天使羽翼').top };
    const changed = { ...frame, children: frame.children.with(0, replacement) };
    const output = clean(blocks.join([changed], templates));
    assert.ok(output.includes(replacement.value) && output.includes(entry.bottom));
  }
});

for (const { id: layout } of designs.layouts) {
  test(layout + ' places the title before any divider, inside the main notice', () => {
    const options = { ...sample, layout, beatmapsetId: '2147831', bnText: 'Nominator', modsText: 'Modder' };
    const text = render(options);
    const { cover, bn } = templates.panelSections(options);
    assert.ok(clean(text).startsWith(cover + '\n[notice]\n' + heading + '\n'));
    assert.ok(text.endsWith('[/notice]\n' + bn));
    assert.equal(text.match(/\[notice\]/g).length, 2);
    const main = text.slice(text.indexOf('[notice]'), text.indexOf('[/notice]'));
    assert.match(main, /作者留言[\s\S]+Easy[\s\S]+Modder/);
    assert.deepEqual(bbcode.render(text).warnings, []);
  });

  test(layout + ' allows title and multiline message to be centred independently', () => {
    const message = '第一行\n第二行';
    const combinations = [[false, false], [true, false], [false, true], [true, true]];
    for (const [centerTitle, centerMessage] of combinations) {
      const options = { ...sample, layout, message, centerTitle, centerMessage };
      const text = clean(render(options));
      assert.ok(text.startsWith('[notice]\n' + align(heading, centerTitle) + '\n'));
      assert.ok(text.includes('\n' + align(message, centerMessage) + '\n'));
      const prefix = text.slice(0, text.indexOf('[b]Easy[/b]'));
      assert.equal(prefix.split('[centre]').length, prefix.split('[/centre]').length);
      assert.deepEqual(bbcode.render(text).warnings, []);
    }
  });

  test(layout + ' keeps a text-only notice and omits empty or duplicate wrappers', () => {
    const empty = { layout, difficulties: [], title: '', message: '', centerTitle: true, centerMessage: true };
    for (const field of ['title', 'message']) {
      const text = render({ ...empty, [field]: 'Test' });
      assert.match(text, /^\[notice\]\n[\s\S]+\n\[\/notice\]$/);
      assert.doesNotMatch(text, /\[centre\]\s*\[\/centre\]|DIFFICULTIES|Line-up/);
      assert.deepEqual(bbcode.render(text).warnings, []);
    }
    assert.equal(render(empty), '');
    const onlyExtras = { ...empty, beatmapsetId: '2147831', bnText: 'Nominator' };
    assert.equal(render(onlyExtras), templates.buildPanel(onlyExtras));
  });
}

test('alignment survives panel storage, re-editing and splitting into editable blocks', () => {
  const options = { ...sample, layout: 'Memoria', centerTitle: true, centerMessage: true, difficulties: [] };
  const panel = { ...options, badges: { entries: [] } };
  const saved = JSON.parse(JSON.stringify(blocks.panelBlock(panel, render)));
  const edited = blocks.panelBlock({ ...saved.panel, layout: 'Classic', centerMessage: false }, render);
  assert.ok(clean(saved.value).includes(align(sample.message, true)));
  assert.equal(clean(edited.value), '[notice]\n' + align(heading, true) + '\n\n作者留言\n[/notice]');
  const parts = blocks.panelBlocks(options, templates);
  assert.deepEqual(parts.map(item => item.center), [true, true]);
  assert.equal(blocks.join(parts, templates), '[centre][size=150]1234[/size][/centre]\n\n[centre]作者留言[/centre]');
});
