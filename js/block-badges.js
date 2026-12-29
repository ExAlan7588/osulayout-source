(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const empty = () => ({ name: '' });
  const STAR_OPTION = 'stars';

  function badgeFields(item, { tier, stars }) {
    const { badgeRating, badgeTier, ...original } = item;
    if (stars !== '') return { ...original, badgeRating: Number(stars) };
    return tier && tier !== STAR_OPTION ? { ...original, badgeTier: tier } : original;
  }

  function addNames(items, value) {
    const names = value.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
    const last = items.at(-1);
    const fill = last && !last.name.trim();
    if (!names.length) return items;
    const next = fill ? items.with(-1, { ...last, name: names[0] }) : items;
    return [...next, ...names.slice(Number(Boolean(fill))).map(name => ({ name }))];
  }

  function field(type, label) {
    const control = document.createElement('input');
    control.className = 'gen__input';
    control.type = type;
    l10n.attr(control, 'aria-label', () => (label));
    control.spellcheck = false;
    return control;
  }

  class BlockBadges {
    constructor({ get, templates, reorder, action, change, colors }) {
      this.colors = colors;
      this.get = get;
      this.templates = templates;
      this.action = action;
      this.change = change;
      this.list = get('blockBadgeList');
      this.mode = get('blockMode');
      this.icons = get('blockIcons');
      this.center = get('blockDifficultiesCenter');
      this.center.onchange = () => this.change({ centerDifficulties: this.center.checked });
      this.paste = get('blockBadgeNames');
      this.mode.onchange = () => {
        this.change({ mode: this.mode.value });
        this.draw();
      };
      this.icons.onchange = () => {
        this.display = { ...this.display, badges: this.icons.checked };
        this.change({ display: this.display });
        this.draw();
      };
      get('blockBadgeAdd').onclick = () => this.replace([...this.items, empty()], this.items.length);
      get('blockBadgeBatch').onclick = () => this.batch(get('blockBadgePaste').hidden);
      this.paste.oninput = () => { get('blockBadgeAppend').disabled = !this.paste.value.trim(); };
      get('blockBadgeAppend').onclick = () => {
        const items = addNames(this.items, this.paste.value);
        this.batch(false);
        this.replace(items, items.length - 1);
      };
      reorder.bind(this.list, {
        item: '.badge-row', handle: '.badge-grip',
        onMove: (from, to) => this.replace(reorder.move(this.items, from, to), to),
      });
    }

    batch(show) {
      this.get('blockBadgeBatch').setAttribute('aria-expanded', String(show));
      this.get('blockBadgePaste').hidden = !show;
      this.get('blockBadgeAppend').disabled = true;
      this.paste.value = '';
      if (show) this.paste.focus();
    }

    open(block, items) {
      this.isPanel = Boolean(block.badges);
      this.get('blockDifficultyAlignment').hidden = !this.isPanel;
      this.center.checked = Boolean(block.centerDifficulties);
      this.items = items.length ? items : [empty()];
      this.display = block.display;
      this.icons.checked = this.display?.badges !== false;
      this.mode.value = block.mode && block.mode !== 'all' ? block.mode : 'mania';
      this.refreshMode();
      this.batch(false);
      this.draw();
    }

    refreshMode() {
      this.mode.hidden = this.items.every(item => item.mode) || (this.isPanel && this.items.some(item => item.mode));
    }

    draw() {
      this.list.replaceChildren(...this.items.map((item, index) => this.row(item, index)));
    }

    save(items) {
      this.items = items;
      this.change({ difficulties: items, value: items.map(item => item.name).join('\n') });
    }

    replace(items, index) {
      this.save(items.length ? items : [empty()]);
      this.refreshMode();
      this.draw();
      this.list.children[Math.min(index, this.items.length - 1)].querySelector('input').focus();
    }

    controls(item, number) {
      const stars = field('number', l10n.t("block-badges.star-rating-for-badge-row-value", [number]));
      stars.min = '0';
      stars.step = String(this.templates.starStep);
      stars.setAttribute('aria-describedby', 'badgeScale');
      l10n.attr(stars, "placeholder", () => (item.rating == null ? l10n.t("block-badges.star-rating") : String(item.rating)));
      stars.value = item.badgeRating ?? '';
      const tier = this.colors.cloneNode(true);
      tier.removeAttribute('id');
      tier.removeAttribute('name');
      l10n.attr(tier, 'aria-label', () => (l10n.t("block-badges.badge-color-for-row-value", [number])));
      l10n.text(tier.options[0], () => (item.rating != null || item.tier ? l10n.t("block-badges.original-badge") : l10n.t("block-badges.automatic")));
      tier.value = item.badgeRating == null ? item.badgeTier ?? '' : STAR_OPTION;
      return { stars, tier };
    }

    row(item, index) {
      const number = index + 1;
      const row = document.createElement('div');
      row.className = 'badge-row';
      const name = field('text', l10n.t("block-badges.difficulty-name-for-row-value", [number]));
      l10n.attr(name, "placeholder", () => (l10n.t("block-badges.difficulty-name")));
      name.value = item.name;
      const grip = this.action('grip', () => (l10n.t("block-badges.drag-to-reorder-difficulties-or-use")), () => name.focus());
      grip.classList.add('badge-grip');
      const remove = this.action('delete', () => (l10n.t("block-badges.delete-difficulty-row-value", [number])), () => this.replace(this.items.toSpliced(index, 1), index));
      const icon = document.createElement('img');
      icon.alt = '';
      icon.referrerPolicy = 'no-referrer';
      icon.draggable = false;
      const { stars, tier } = this.controls(item, number);
      const starField = document.createElement('span');
      starField.className = 'badge-stars';
      starField.append(stars);
      starField.hidden = tier.hidden = !this.icons.checked;
      row.append(grip, icon, name, starField, tier, remove);
      const update = patch => {
        const next = { ...this.items[index], ...patch };
        const changed = badgeFields(next, { tier: tier.value, stars: stars.value });
        this.save(this.items.with(index, changed));
        this.icon(icon, changed);
      };
      name.oninput = () => update({ name: name.value });
      stars.oninput = () => {
        tier.value = stars.value ? STAR_OPTION : '';
        update({});
      };
      tier.onchange = () => {
        stars.value = '';
        update({});
      };
      this.icon(icon, item);
      return row;
    }

    icon(icon, item) {
      const name = this.templates.cleanDiffName(item.name);
      icon.hidden = !this.icons.checked || !name || item.badgeRating < 0;
      if (icon.hidden) return;
      const url = this.templates.badgeUrl(item, name, this.mode.value);
      if (icon.src !== url) icon.src = url;
    }
  }

  if (typeof module !== 'undefined') module.exports = { badgeFields, addNames };
  else global.OsuBlockBadges = BlockBadges;
})(globalThis);
