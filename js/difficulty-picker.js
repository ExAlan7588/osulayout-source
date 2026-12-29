/* Difficulty controls for the template dialog. Loaded maps and manual rows have separate selections. */
(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const MODE_PRESETS = { all: 'standard-six', osu: 'osu', taiko: 'taiko', fruits: 'catch', mania: 'mania' };
  const LOADED = 'beatmap';
  const RATING_DECIMALS = 2;
  const nameKey = entry => entry.name.toLowerCase();

  function initialList(items) {
    // A row keeps its key across edits, even if two modes share a name.
    const entries = items.map((item, key) => ({ item, key, original: item }));
    return { entries, excluded: new Set(), edited: false };
  }

  function additions(candidates, existing) {
    const names = new Set(existing.map(nameKey));
    return candidates.filter(item => {
      const key = nameKey(item);
      if (names.has(key)) return false;
      names.add(key);
      return true;
    });
  }

  function controls(root) {
    const get = id => root.querySelector('#gen' + id);
    return {
      mode: get('Mode'), preset: get('DifficultyPreset'), loaded: get('LoadedPreset'),
      list: get('DifficultyChecks'), count: get('DifficultyCount'), hint: get('ModeStatus'),
      all: get('SelectAll'), none: get('SelectNone'), toggle: get('AdvancedToggle'),
      advanced: get('AdvancedOptions'), suggestions: get('AdvancedDifficultyNames'),
      input: get('CustomDifficulty'), tier: get('CustomDifficultyTier'), add: get('AddDifficulty'),
      status: get('DifficultyStatus'),
      removed: get('Removed'), removedName: get('RemovedName'), restore: get('Restore'),
      badgeHelp: get('BadgeHelp'),
    };
  }

  class DifficultyPicker {
    constructor({ root, templates, editor, onChange, reorder }) {
      this.ui = controls(root);
      this.templates = templates;
      this.editor = editor;
      this.onChange = onChange;
      this.reorder = reorder;
      reorder.bind(this.ui.list, {
        item: '.diff-chip', handle: '.check-chip, .sort-grip', onMove: (from, to) => this.move(from, to),
      });
      this.presets = new Map();
      this.manualPreset = this.ui.preset.value;
      this.suggestions = templates.getAdvancedDifficulties();
      this.bind();
      this.display();
    }

    get loaded() {
      return this.ui.preset.value === LOADED;
    }

    get current() {
      const id = this.ui.preset.value;
      if (!this.presets.has(id)) {
        const items = this.loaded ? this.beatmaps : this.templates.getDifficultyPreset(id);
        this.presets.set(id, initialList(items));
      }
      return this.presets.get(id);
    }

    set current(value) {
      this.presets.set(this.ui.preset.value, value);
    }

    snapshot() {
      const { entries, excluded, edited } = this.current;
      return {
        mode: this.ui.mode.value, preset: this.ui.preset.value, edited,
        entries: entries.map(({ item, key, original, extra }) => ({ item, original, extra, checked: !excluded.has(key) })),
      };
    }

    resume(saved, setId) {
      this.presets.clear();
      const { mode, preset, loaded } = this.ui;
      mode.value = saved.mode;
      this.manualPreset = saved.preset === LOADED ? MODE_PRESETS.all : saved.preset;
      this.manualMode = mode.value;
      this.loadedMode = mode.value;
      loaded.disabled = loaded.hidden = saved.preset !== LOADED;
      l10n.text(loaded, () => (l10n.t("difficulty-picker.difficulties-for-beatmapset-value", [setId])));
      preset.value = saved.preset;
      const entries = saved.entries.map((row, key) => ({ ...row, key }));
      const excluded = new Set(entries.filter(row => !row.checked).map(row => row.key));
      this.beatmaps = this.loaded ? entries.map(row => row.original) : [];
      this.modes = [...new Set(this.beatmaps.map(item => item.mode))];
      this.current = { entries, excluded, edited: saved.edited };
      this.ui.input.value = '';
      this.display();
    }

    load(set) {
      if (!this.loaded) this.manualMode = this.ui.mode.value;
      this.loadedMode = this.ui.mode.value;
      this.beatmaps = set.beatmaps;
      this.modes = [...new Set(this.beatmaps.map(item => item.mode))];
      this.presets.delete(LOADED);
      const { loaded, preset } = this.ui;
      loaded.hidden = false;
      loaded.disabled = false;
      l10n.text(loaded, () => (l10n.t("difficulty-picker.difficulties-for-beatmapset-value", [set.id])));
      preset.value = LOADED;
      this.display();
    }

    unload() {
      if (this.loaded) {
        this.ui.preset.value = this.manualPreset;
        this.ui.mode.value = this.manualMode;
      }
      this.ui.loaded.disabled = true;
      this.ui.loaded.hidden = true;
      this.beatmaps = [];
      this.presets.delete(LOADED);
      this.display();
    }

    changeMode() {
      const { mode, preset } = this.ui;
      const customised = this.current.edited || this.current.excluded.size;
      if (this.loaded) this.loadedMode = mode.value;
      if (!customised && Object.values(MODE_PRESETS).includes(preset.value)) {
        preset.value = MODE_PRESETS[mode.value];
        this.manualPreset = preset.value;
      }
      this.display();
      this.onChange();
    }

    changePreset() {
      const { mode, preset } = this.ui;
      const matching = Object.keys(MODE_PRESETS).find(key => MODE_PRESETS[key] === preset.value);
      if (this.loaded) {
        this.manualMode = mode.value;
        mode.value = this.loadedMode;
      } else {
        this.manualPreset = preset.value;
      }
      if (matching && matching !== 'all') mode.value = matching;
      this.display();
      this.onChange();
    }

    display() {
      this.editor.dismiss();
      const { mode, list, hint, tier, removed, removedName, badgeHelp } = this.ui;
      const { entries, deletion } = this.current;
      this.rows = entries.filter(({ item }) => !item.mode || mode.value === 'all' || item.mode === mode.value);
      list.replaceChildren(...this.rows.map(row => this.chip(row)));
      removed.hidden = !deletion || deletion.mode !== mode.value;
      if (!removed.hidden) l10n.text(removedName, () => (l10n.t("difficulty-picker.deleted-value", [deletion.row.item.name])));
      badgeHelp.hidden = !this.rows.length;
      l10n.text(hint, () => (this.hint()));
      tier.style.setProperty('--dot', this.templates.difficultyTierColor(tier.value));
      this.refreshSuggestions();
      this.message('');
      this.updateCount();
    }

    hint() {
      if (!this.current.entries.length) return l10n.t("difficulty-picker.this-difficulty-group-is-empty-add");
      if (!this.rows.length) return l10n.t("difficulty-picker.this-beatmap-has-no-difficulties-in");
      if (this.loaded && this.ui.mode.value === 'all' && this.modes.length > 1) {
        return l10n.t("difficulty-picker.mixed-mode-beatmaps-use-osu-mania");
      }
      if (this.loaded) return l10n.t("difficulty-picker.difficulties-start-in-star-rating-order");
      if (this.ui.mode.value === 'all') return l10n.t("difficulty-picker.click-to-toggle-selection-osu-mania");
      return l10n.t("difficulty-picker.click-to-toggle-selection-each-naming");
    }

    get selected() {
      const { excluded } = this.current;
      return this.rows.filter(row => !excluded.has(row.key)).map(row => row.item);
    }

    updateCount() {
      const count = this.selected.length;
      const total = this.rows.length;
      l10n.text(this.ui.count, () => (l10n.t("difficulty-picker.selected-value-value", [count, total])));
      this.ui.all.disabled = count === total;
      this.ui.none.disabled = count === 0;
    }

    select(rows, checked) {
      const excluded = new Set(this.current.excluded);
      for (const row of rows) {
        if (checked) excluded.delete(row.key);
        else excluded.add(row.key);
      }
      this.current = { ...this.current, excluded };
      this.updateCount();
      this.onChange();
    }

    selectAll(checked) {
      for (const input of this.ui.list.querySelectorAll('input')) input.checked = checked;
      this.select(this.rows, checked);
    }

    chip(row) {
      const { item, key } = row;
      const label = document.createElement('label');
      label.className = 'check-chip';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !this.current.excluded.has(key);
      input.name = item.rating == null ? 'genDifficulty' : 'genDifficultyPick';
      input.value = item.rating == null ? item.name : String(key);
      input.addEventListener('change', () => this.select([row], input.checked));
      const badge = this.templates.resolveBadge(item, item.name, this.ui.mode.value);
      if (badge.tier) label.style.setProperty('--dot', this.templates.difficultyTierColor(badge.tier));
      else label.classList.add('check-chip--diff');
      label.append(input, this.chipBody(item, badge));
      const actions = {
        item, remove: () => this.remove(row),
        update: (field, value) => this.update(row, field, value),
        duplicate: () => this.duplicate(row), reset: () => this.replace(row, row.original),
      };
      const wrap = document.createElement('span');
      wrap.className = 'diff-chip';
      const grip = document.createElement('span');
      grip.className = 'sort-grip';
      l10n.text(grip, () => ('⠿'));
      l10n.attr(grip, "title", () => (l10n.t("difficulty-picker.drag-to-reorder-or-focus-a")));
      wrap.append(grip, label, this.editor.bind(label, actions));
      if (row.extra) wrap.append(this.removeButton(actions));
      return wrap;
    }

    removeButton(actions) {
      const wrap = document.createElement('span');
      wrap.className = 'gen__added';
      const remove = document.createElement('button');
      remove.type = 'button';
      l10n.text(remove, () => ('×'));
      l10n.attr(remove, 'aria-label', () => (l10n.t("difficulty-picker.remove-value", [actions.item.name])));
      remove.addEventListener('click', actions.remove);
      wrap.append(remove);
      return wrap;
    }

    chipBody(item, badge) {
      const body = document.createElement('span');
      const name = document.createElement('span');
      name.className = 'diff-chip__name';
      l10n.text(name, () => (item.name));
      l10n.attr(body, "title", () => (item.name));
      body.append(name);
      if (!badge.tier) {
        const icon = document.createElement('img');
        icon.draggable = false;
        icon.className = 'diff-chip__icon';
        icon.alt = '';
        icon.referrerPolicy = 'no-referrer';
        icon.src = this.templates.difficultyIconUrl(badge.rating, badge.mode, true);
        body.prepend(icon);
      }
      const rating = item.badgeRating ?? item.rating;
      if (rating != null) {
        const star = document.createElement('span');
        star.className = 'diff-chip__star';
        l10n.text(star, () => (rating.toFixed(RATING_DECIMALS) + '★'));
        if (item.badgeRating != null) l10n.attr(star, "title", () => (l10n.t("difficulty-picker.custom-badge-star-rating")));
        body.append(star);
      }
      if (item.guestMappers) {
        const { entries } = this.templates.parseGuestMappers(item.guestMappers);
        const [first, ...others] = entries;
        const guest = document.createElement('span');
        guest.className = 'diff-chip__guest';
        l10n.text(guest, () => ('by ' + first.name + (others.length ? ' +' + others.length : '')));
        l10n.appendText(body, () => (' · by ' + entries.map(entry => entry.name).join(', ')));
        body.append(guest);
      }
      return body;
    }

    refreshSuggestions() {
      const active = new Set(this.current.entries.map(row => nameKey(row.item)));
      const buttons = this.suggestions.map(item => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'gen__suggestion';
        button.style.setProperty('--dot', this.templates.difficultyTierColor(item.tier));
        l10n.text(button, () => (item.name));
        button.disabled = active.has(nameKey(item));
        button.addEventListener('click', () => this.add([item]));
        return button;
      });
      this.ui.suggestions.replaceChildren(...buttons);
    }

    message(text, error = false) {
      const { status } = this.ui;
      l10n.text(status, () => (text));
      status.hidden = !text;
      status.className = 'gen__help gen__fetch gen__fetch--' + (error ? 'error' : 'ok');
    }

    withMode(items) {
      if (!this.loaded) return items;
      const mode = this.ui.mode.value;
      const sourceMode = this.modes.length === 1 ? this.modes[0] : 'mania';
      return items.map(item => ({ ...item, mode: mode === 'all' ? sourceMode : mode }));
    }

    add(candidates) {
      const next = additions(candidates, this.current.entries.map(row => row.item));
      if (!next.length) {
        this.message(() => (candidates.length ? l10n.t("difficulty-picker.this-name-already-exists-select-it") : l10n.t("difficulty-picker.enter-a-difficulty-name-first")), true);
        return false;
      }
      const duplicates = candidates.length - next.length;
      const extra = this.withMode(next).map(item => ({ item, original: item, key: Symbol(), extra: true }));
      this.commit({ entries: this.current.entries.concat(extra) });
      const added = next.length === 1 ? '「' + next[0].name + '」' : l10n.t("difficulty-picker.value-difficulties", [next.length]);
      this.message(() => (l10n.t("difficulty-picker.added-and-selected-value-value", [(next.length === 1 ? '「' + next[0].name + '」' : l10n.t("difficulty-picker.value-difficulties", [next.length])), duplicates ? l10n.t("difficulty-picker.skipped-value-duplicate-names", [duplicates]) : ''])));
      this.ui.list.scrollTop = this.ui.list.scrollHeight;
      return true;
    }

    addCustom() {
      const { input, tier } = this.ui;
      const names = input.value.split(/\r?\n/).map(this.templates.cleanDiffName).filter(Boolean);
      if (this.add(names.map(name => ({ name, tier: tier.value })))) input.value = '';
      input.focus();
    }

    commit(changes, focusKey) {
      this.current = { ...this.current, edited: true, deletion: null, ...changes };
      this.display();
      this.onChange();
      if (focusKey === undefined) return;
      const index = this.rows.findIndex(row => row.key === focusKey);
      this.ui.list.querySelectorAll('input')[index].focus();
    }

    nameError(row, name) {
      if (!name) return l10n.t("difficulty-picker.enter-a-difficulty-name");
      const duplicate = this.current.entries.some(other => other.key !== row.key &&
        other.item.mode === row.item.mode && nameKey(other.item) === name.toLowerCase());
      return duplicate ? l10n.t("difficulty-picker.a-difficulty-with-this-name-already") : '';
    }

    move(from, to) {
      const entries = this.reorder.moveVisible(this.current.entries, this.rows, { from, to });
      this.commit({ entries }, this.rows[from].key);
    }

    duplicate(row) {
      const { entries } = this.current;
      let suffix = 1;
      const taken = new Set(entries.map(entry => nameKey(entry.item)));
      let name = row.item.name;
      while (taken.has(name.toLowerCase())) name = row.item.name + ' (' + (++suffix) + ')';
      const item = { ...row.item, name };
      const copy = { item, original: item, key: Symbol(), extra: true };
      const index = entries.indexOf(row) + 1;
      this.commit({ entries: [...entries.slice(0, index), copy, ...entries.slice(index)] }, copy.key);
    }

    replace(row, item) {
      const error = this.nameError(row, item.name);
      if (error) return this.message(error, true);
      const entries = this.current.entries.map(entry => entry.key === row.key ? { ...row, item } : entry);
      this.commit({ entries }, row.key);
    }

    validate(row, field, text) {
      if (field === 'name') return this.nameError(row, text);
      if (field === 'guestMappers') return this.templates.parseGuestMappers(text).error;
      return '';
    }

    update(row, field, value) {
      const text = field === 'name' ? this.templates.cleanDiffName(value) : value.trim();
      if (field === 'badgeTier' && row.item.badgeRating != null) {
        const { badgeRating, ...item } = row.item;
        this.replace(row, { ...item, badgeTier: text });
        return '';
      }
      if (text === (row.item[field] ?? '')) {
        this.editor.dismiss();
        return '';
      }
      const error = this.validate(row, field, text);
      if (error) return error;
      this.replace(row, { ...row.item, [field]: text });
      return '';
    }

    remove(row) {
      const { entries, excluded } = this.current;
      const index = entries.indexOf(row);
      const deletion = { row, index, mode: this.ui.mode.value, unchecked: excluded.has(row.key) };
      const remaining = new Set(excluded);
      remaining.delete(row.key);
      this.commit({ entries: entries.filter(entry => entry !== row), excluded: remaining, deletion });
      this.ui.restore.focus({ preventScroll: true });
    }

    restore() {
      const { entries, deletion } = this.current;
      const { row, index, unchecked } = deletion;
      const excluded = new Set(this.current.excluded);
      if (unchecked) excluded.add(row.key);
      const restored = [...entries.slice(0, index), row, ...entries.slice(index)];
      this.commit({ entries: restored, excluded }, row.key);
    }

    bind() {
      const { mode, preset, toggle, advanced, all, none, add, input, tier } = this.ui;
      mode.addEventListener('change', () => this.changeMode());
      preset.addEventListener('change', () => this.changePreset());
      all.addEventListener('click', () => this.selectAll(true));
      none.addEventListener('click', () => this.selectAll(false));
      this.ui.restore.addEventListener('click', () => this.restore());
      toggle.addEventListener('click', () => {
        advanced.hidden = !advanced.hidden;
        toggle.setAttribute('aria-expanded', String(!advanced.hidden));
        if (!advanced.hidden) toggle.scrollIntoView({ block: 'start' });
      });
      add.addEventListener('click', () => this.addCustom());
      tier.addEventListener('change', () => tier.style.setProperty('--dot', this.templates.difficultyTierColor(tier.value)));
      input.addEventListener('input', () => this.message(''));
      input.addEventListener('keydown', event => {
        if (event.isComposing || event.key !== 'Enter' || !(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        this.addCustom();
      });
    }
  }

  global.OsuDifficultyPicker = DifficultyPicker;
})(window);
