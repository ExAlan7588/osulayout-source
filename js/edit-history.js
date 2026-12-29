(function (global) {
  'use strict';

  const INPUT_GROUP_MS = 1000;
  const STEPS = Object.freeze({ undo: -1, redo: 1 });
  const TEXT_INPUTS = new Set(['text', 'url', 'email', 'tel', 'search', 'number', 'color', 'range']);
  const CARET_KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown']);
  const signature = value => JSON.stringify(value);

  class EditHistory {
    constructor({ clone, clock, changed }) {
      Object.assign(this, { clone, clock, changed });
      this.timelines = new Map();
      this.active = null;
      this.replaying = false;
    }

    get timeline() { return this.timelines.get(this.active); }

    notify() {
      const current = this.timeline;
      this.changed({
        undo: Boolean(current && current.cursor > 0),
        redo: Boolean(current && current.cursor < current.entries.length - 1),
      });
    }

    record({ id, value, context, group = null }) {
      if (this.replaying) return;
      const key = signature(value);
      if (this.active === id && this.timeline.entries[this.timeline.cursor].key === key) return;
      const entry = { value: this.clone(value), context: this.clone(context), key };
      if (this.active !== id) return this.select(id, entry);
      const current = this.timeline;
      const now = this.clock();
      const merge = group !== null && group === current.group && now - current.at <= INPUT_GROUP_MS && current.cursor > 0;
      const end = current.cursor + (merge ? 0 : 1);
      const entries = [...current.entries.slice(0, end), entry];
      this.timelines.set(id, { entries, cursor: entries.length - 1, group, at: now });
      this.notify();
    }

    select(id, entry) {
      const existing = this.timelines.get(id);
      this.active = id;
      if (!existing || existing.entries[existing.cursor].key !== entry.key) {
        this.timelines.set(id, { entries: [entry], cursor: 0, group: null, at: 0 });
      }
      this.separate();
      this.notify();
    }

    remember(context) {
      if (!this.timeline || this.replaying) return;
      const current = this.timeline;
      const entry = { ...current.entries[current.cursor], context: this.clone(context) };
      this.timelines.set(this.active, { ...current, entries: current.entries.with(current.cursor, entry) });
    }

    separate() {
      if (this.timeline) this.timelines.set(this.active, { ...this.timeline, group: null });
    }

    move(direction, restore) {
      const current = this.timeline;
      if (!current) return false;
      const cursor = current.cursor + STEPS[direction];
      if (cursor < 0 || cursor >= current.entries.length) return false;
      this.replaying = true;
      try {
        if (!restore(this.clone(current.entries[cursor]))) return false;
      } finally {
        this.replaying = false;
      }
      this.timelines.set(this.active, { ...current, cursor, group: null });
      this.notify();
      return true;
    }
  }

  function fieldPath(root, target) {
    if (!root.contains(target)) return null;
    const path = [];
    let node = target;
    while (node !== root) {
      const parent = node.parentElement;
      path.unshift([...parent.children].indexOf(node));
      node = parent;
    }
    return path;
  }

  function historyDirection(event) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
    const key = event.key.toLowerCase();
    if (key === 'y') return 'redo';
    if (key !== 'z') return null;
    return event.shiftKey ? 'redo' : 'undo';
  }

  class HistoryControls {
    constructor({ document, root, history, context, capture, restore, enabled }) {
      Object.assign(this, { document, root, history, readContext: context, capture, restore, enabled });
      this.group = null;
      this.composing = false;
      this.bind();
    }

    context() {
      const field = this.document.activeElement;
      return {
        ...this.readContext(), path: fieldPath(this.root, field),
        start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection,
        scrollTop: field.scrollTop, scrollLeft: field.scrollLeft,
      };
    }

    record(entry) {
      if (!this.composing) this.history.record({ ...entry, context: this.context(), group: this.group });
    }

    separate() {
      this.group = null;
      this.history.separate();
    }

    remember() {
      if (!this.composing && this.root.contains(this.document.activeElement)) this.history.remember(this.context());
    }

    bind() {
      for (const direction of Object.keys(STEPS)) this.bindButton(direction);
      this.document.addEventListener('keydown', event => this.keydown(event), true);
      this.root.addEventListener('beforeinput', event => this.beforeInput(event), true);
      this.root.addEventListener('input', event => this.input(event), true);
      this.document.addEventListener('pointerdown', () => { this.remember(); this.separate(); }, true);
      this.document.addEventListener('click', () => this.separate(), true);
      this.root.addEventListener('focusout', () => this.separate());
      this.root.addEventListener('change', () => this.separate());
      this.root.addEventListener('compositionstart', () => { this.remember(); this.composing = true; });
      this.root.addEventListener('compositionend', () => queueMicrotask(() => {
        this.composing = false;
        this.capture();
        this.separate();
      }));
    }

    bindButton(direction) {
      const button = this.document.getElementById(direction + 'Edit');
      button.addEventListener('mousedown', event => event.preventDefault());
      button.addEventListener('click', () => this.move(direction));
    }

    move(direction) {
      if (this.composing || !this.enabled()) return;
      this.separate();
      this.history.move(direction, this.restore);
    }

    keydown(event) {
      if (event.defaultPrevented || event.isComposing || !this.shortcutEnabled(event)) return;
      const direction = historyDirection(event);
      if (direction) {
        event.preventDefault();
        this.move(direction);
        return;
      }
      if (event.ctrlKey || event.metaKey || CARET_KEYS.has(event.key)) this.separate();
    }

    beforeInput(event) {
      if (event.isComposing || !this.shortcutEnabled(event)) return;
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        this.move(event.inputType === 'historyUndo' ? 'undo' : 'redo');
        return;
      }
      this.remember();
    }

    shortcutEnabled(event) {
      return this.enabled() && !event.target.closest('[data-native-undo]');
    }

    input(event) {
      const target = event.target;
      const continuous = target.localName === 'textarea' || TEXT_INPUTS.has(target.type);
      const discrete = /Paste|Drop|Cut/.test(event.inputType);
      if (!continuous || discrete) return this.separate();
      const kind = event.inputType?.startsWith('delete') ? event.inputType : 'input';
      if (this.group?.target !== target || this.group.kind !== kind) this.group = { target, kind };
    }

    focus(context, view) {
      if (context.view !== view || context.path === null) return;
      const field = context.path.reduce((node, index) => node?.children[index], this.root);
      if (!field || field.closest('[hidden]')) return;
      field.focus({ preventScroll: true });
      if (typeof context.start === 'number') field.setSelectionRange(context.start, context.end, context.direction);
      field.scrollTop = context.scrollTop;
      field.scrollLeft = context.scrollLeft;
    }
  }

  const api = { EditHistory, HistoryControls };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuEditHistory = api;
})(globalThis);
