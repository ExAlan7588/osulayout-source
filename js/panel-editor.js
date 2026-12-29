(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const LABELS = {
    title: '譜面標題', top: '上邊框', get message() { return l10n.t("panel-editor.introduction-or-mapper-s-message"); }, divider: '分隔線',
    difficulty: '難度徽章', links: '作品連結', mods: 'Mods 名單', bottom: '下邊框',
  };

  function section(field, action) {
    const key = field.dataset.part;
    const row = document.createElement('div');
    row.className = 'panel-part';
    row.dataset.section = key;
    const label = () => l10n.t("panel-editor.drag-to-reorder-value-or-use", [l10n.caption(LABELS[key])]);
    const grip = action('grip', label, () => grip.focus());
    grip.classList.add('panel-grip');
    row.append(grip, field);
    return [key, row];
  }

  class PanelEditor {
    constructor({ get, designs, studio, reorder, action, change }) {
      this.get = get;
      this.designs = designs;
      this.change = change;
      this.list = get('inlineDecorations');
      this.decorations = studio.decorationControls(this.list, designs);
      this.parts = Object.fromEntries([...this.list.children].map(field => section(field, action)));
      const layouts = designs.layouts.map(item => l10n.option(() => (l10n.caption(item.name) + ' · ' + item.id), item.id));
      get('inlineLayout').replaceChildren(...layouts);
      get('panelFields').oninput = event => {
        if (get('blockBadges').contains(event.target)) return;
        if (event.target === get('inlineLayout')) this.decorations.style(event.target.value);
        change(this.read());
      };
      get('resetPanelOrder').onclick = () => this.arrange(designs.PANEL_ORDER);
      this.bindOrder(reorder);
    }

    bindOrder(reorder) {
      const move = (from, to) => {
        const visible = this.order.filter(key => !this.parts[key].hidden);
        const positions = { from: visible.indexOf(from), to: visible.indexOf(to) };
        this.arrange(reorder.moveVisible(this.order, visible, positions), from);
      };
      reorder.bind(this.list, {
        item: '.panel-part', handle: '.panel-grip', scroller: this.get('blockBody'),
        onMove: (from, to) => move(this.order[from], this.order[to]),
        onArrow: (index, key) => {
          const visible = this.order.filter(part => !this.parts[part].hidden);
          const from = this.order[index];
          const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
          const target = visible[visible.indexOf(from) + step];
          if (target) move(from, target);
        },
      });
    }

    arrange(order, focus) {
      this.showOrder(order);
      this.change({ order });
      if (focus) this.parts[focus].querySelector('.panel-grip').focus();
    }

    showOrder(order) {
      this.order = order;
      this.list.replaceChildren(...order.map(key => this.parts[key]));
      this.get('resetPanelOrder').disabled = order.every((key, i) => key === this.designs.PANEL_ORDER[i]);
    }

    read() {
      const get = this.get;
      return {
        order: this.order, notice: get('inlineNotice').checked, layout: get('inlineLayout').value,
        decorations: this.decorations.read(),
        title: get('inlineTitle').value, centerTitle: get('inlineTitleCenter').checked,
        message: get('inlineMessage').value, centerMessage: get('inlineMessageCenter').checked,
      };
    }

    open(panel) {
      const get = this.get;
      this.showOrder(this.designs.panelOrder(panel));
      get('inlineLayout').value = panel.layout;
      this.decorations.restore(panel.layout, panel.decorations);
      get('inlineNotice').checked = panel.notice !== false;
      get('inlineTitle').value = panel.title;
      get('inlineMessage').value = panel.message;
      get('inlineTitleCenter').checked = Boolean(panel.centerTitle);
      get('inlineMessageCenter').checked = Boolean(panel.centerMessage);
      const links = [panel.mv && 'Music Video', panel.hitsounds && 'Hitsounds', panel.bg && 'Background'];
      this.extra('links', links.filter(Boolean).join(' · '));
      this.extra('mods', panel.modsText?.trim());
    }

    extra(key, text) {
      const part = this.parts[key];
      part.hidden = !text;
      l10n.text(part.querySelector('.panel-extra span'), () => (text));
    }
  }

  global.OsuPanelEditor = PanelEditor;
})(window);
