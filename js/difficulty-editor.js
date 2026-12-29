/* Actions for one panel badge. Native dialogs keep focus and Escape inside the current step. */
(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const MENU_GAP = 8;
  const mapperAction = item => item.guestMappers ? l10n.t("difficulty-editor.edit-guest-mappers") : l10n.t("difficulty-editor.add-guest-mappers");
  const titles = { name: l10n.t("difficulty-editor.change-difficulty-name"), get badgeTier() { return l10n.t("difficulty-editor.badge-color"); } };

  function menuPosition(origin, length, available) {
    return Math.max(MENU_GAP, Math.min(origin, available - length - MENU_GAP)) + 'px';
  }

  class DifficultyEditor {
    constructor({ menu, dialog }) {
      this.menu = menu;
      this.dialog = dialog;
      this.error = dialog.querySelector('#difficultyError');
      this.inputs = [...dialog.querySelectorAll('[name]')];
      menu.addEventListener('click', event => this.choose(event));
      menu.addEventListener('keydown', event => this.navigate(event));
      global.addEventListener('resize', () => menu.close());
      dialog.addEventListener('click', event => {
        if (event.target === dialog || event.target.closest('button[type=button]:not([data-players])')) dialog.close();
      });
      dialog.addEventListener('submit', event => this.save(event));
      dialog.addEventListener('input', () => this.showError(''));
    }

    dismiss() {
      this.menu.close();
      this.dialog.close();
    }

    bind(label, target) {
      const input = label.querySelector('input');
      input.setAttribute('aria-keyshortcuts', 'F2 Shift+F10 Alt+ArrowLeft Alt+ArrowRight');
      label.addEventListener('dblclick', () => this.edit(target, 'name'));
      label.addEventListener('contextmenu', event => {
        event.preventDefault();
        input.focus({ preventScroll: true });
        this.showMenu(target, { x: event.clientX, y: event.clientY });
      });
      const fromBadge = () => {
        const { left, bottom } = label.getBoundingClientRect();
        this.showMenu(target, { x: left, y: bottom });
      };
      input.addEventListener('keydown', event => {
        const openMenu = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
        if (!openMenu && event.key !== 'F2') return;
        event.preventDefault();
        if (openMenu) fromBadge();
        else this.edit(target, 'name');
      });
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'diff-touch diff-chip__more';
      l10n.text(more, () => ('⋯'));
      l10n.attr(more, 'aria-label', () => (l10n.t("difficulty-editor.options-for-value", [target.item.name])));
      more.setAttribute('aria-haspopup', 'dialog');
      more.addEventListener('click', fromBadge);
      return more;
    }

    showMenu(target, { x, y }) {
      this.target = target;
      const menu = this.menu;
      l10n.text(menu.querySelector('.diff-menu__name'), () => (target.item.name));
      l10n.text(menu.querySelector('[data-action=guestMappers] span'), () => (mapperAction(target.item)));
      menu.showModal();
      const { width, height } = menu.getBoundingClientRect();
      menu.style.left = menuPosition(x, width, global.innerWidth);
      menu.style.top = menuPosition(y, height, global.innerHeight);
    }

    navigate(event) {
      if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const buttons = [...this.menu.querySelectorAll('button')];
      const offset = event.key === 'ArrowDown' ? 1 : -1;
      const next = (buttons.indexOf(event.target) + offset + buttons.length) % buttons.length;
      buttons[next].focus();
    }

    choose(event) {
      const action = event.target.closest('button')?.dataset.action;
      this.menu.close();
      if (!action) return;
      if (action === 'delete') this.target.remove();
      else if (action === 'duplicate') this.target.duplicate();
      else if (action === 'reset') this.target.reset();
      else this.edit(this.target, action);
    }

    edit(target, field) {
      this.target = target;
      const { item } = target;
      const title = titles[field] || mapperAction(item);
      this.dialog.querySelector('[data-players]').hidden = field !== 'guestMappers';
      l10n.text(this.dialog.querySelector('#difficultyEditTitle'), () => (title));
      l10n.text(this.dialog.querySelector('#difficultyGuestLabel'), () => (l10n.t("difficulty-editor.guest-mappers-for-value", [item.name])));
      for (const input of this.inputs) input.closest('label').hidden = input.name !== field;
      this.input = this.inputs.find(input => input.name === field);
      const customStars = field === 'badgeTier' && item.badgeRating != null;
      this.input.value = customStars ? 'stars' : item[field] ?? '';
      this.showError('');
      this.dialog.showModal();
      this.input.focus();
      if (field === 'name') this.input.select();
    }

    showError(message) {
      l10n.text(this.error, () => (message));
      this.error.hidden = !message;
      this.input.setAttribute('aria-invalid', String(Boolean(message)));
    }

    save(event) {
      event.preventDefault();
      if (this.input.name === 'badgeTier' && this.input.value === 'stars') return this.dismiss();
      const error = this.target.update(this.input.name, this.input.value);
      if (!error) return;
      this.showError(error);
      this.input.focus();
    }
  }

  global.OsuDifficultyEditor = DifficultyEditor;
})(window);
