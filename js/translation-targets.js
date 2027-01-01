(function (global) {
  'use strict';

  const MENU_EDGE = 8;
  const IGNORE = '[translate="no"], [data-translation-ignore], input, textarea, [contenteditable]:not([contenteditable="false"]), .bbcode';

  class TranslationTargets {
    constructor({ document, localization, viewport, active, edit }) {
      Object.assign(this, { document, localization, viewport, active, edit });
      this.get = id => document.getElementById(id);
      this.menu = this.get('translationContextMenu');
      this.get('translationContextEdit').onclick = () => { this.menu.close(); this.edit(this.selection); };
      this.get('translationContextHelp').onclick = () => this.menu.close();
      document.addEventListener('contextmenu', event => this.context(event), true);
      document.addEventListener('keydown', event => this.keyboard(event), true);
      document.addEventListener('pointerover', event => this.highlight(event.target));
      this.menu.addEventListener('click', event => { if (event.target === this.menu) this.menu.close(); });
      viewport.addEventListener('resize', () => this.menu.close());
    }

    find(target) {
      if (!target?.closest || target.closest(IGNORE)) return null;
      let node = target;
      while (node && node !== this.document.body) {
        const references = this.localization.references(node);
        if (references.length) return { node, references };
        node = node.parentElement;
      }
      return null;
    }

    selectionOf(target) {
      const found = this.find(target);
      if (!found) return null;
      const help = target.closest('[data-help-topic], [data-open-help]');
      const context = found.node.textContent.trim() || found.node.getAttribute('aria-label') || found.node.getAttribute('title') || '';
      return { ...found, context, topic: help?.dataset.helpTopic ?? help?.dataset.openHelp ?? null };
    }

    context(event) {
      if (!this.active() || event.defaultPrevented) return;
      const selection = this.selectionOf(event.target);
      if (!selection) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.target.closest('#contextHelpMenu, #translationContextMenu')) { this.edit(selection); return; }
      this.show(selection, { x: event.clientX, y: event.clientY });
    }

    keyboard(event) {
      if (!this.active() || !(event.key === 'ContextMenu' || event.shiftKey && event.key === 'F10')) return;
      const selection = this.selectionOf(event.target);
      if (!selection) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const { left, bottom } = selection.node.getBoundingClientRect();
      this.show(selection, { x: left, y: bottom });
    }

    show(selection, point) {
      this.selection = selection;
      const button = this.get('translationContextHelp');
      button.hidden = !selection.topic;
      if (selection.topic) button.dataset.openHelp = selection.topic;
      else button.removeAttribute('data-open-help');
      this.menu.showModal();
      const { width, height } = this.menu.getBoundingClientRect();
      this.menu.style.left = Math.max(MENU_EDGE, Math.min(point.x, this.viewport.innerWidth - width - MENU_EDGE)) + 'px';
      this.menu.style.top = Math.max(MENU_EDGE, Math.min(point.y, this.viewport.innerHeight - height - MENU_EDGE)) + 'px';
    }

    highlight(target) {
      const node = this.active() ? this.find(target)?.node : null;
      if (node === this.highlighted) return;
      this.highlighted?.classList.remove('translation-target');
      this.highlighted = node;
      node?.classList.add('translation-target');
    }
  }

  global.OsuTranslationTargets = TranslationTargets;
})(globalThis);
