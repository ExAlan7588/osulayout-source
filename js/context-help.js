(function (global) {
  'use strict';

  const MENU_EDGE = 8;
  const TEXT_FIELDS = 'input, textarea, [contenteditable]:not([contenteditable="false"])';

  class ContextHelp {
    constructor({ document, localization, viewport }) {
      Object.assign(this, { document, l10n: localization, viewport });
      this.source = this.get('helpContent');
      this.sections = new Map([...this.source.children].map(section => [section.dataset.helpContent, section]));
      this.menu = this.get('contextHelpMenu');
      this.dialog = this.get('contextHelpDialog');
      this.body = this.get('contextHelpBody');
      this.renderTopics();
      this.bind();
    }

    get(id) { return this.document.getElementById(id); }

    section(topic) {
      const section = this.sections.get(topic);
      if (!section) throw new Error('Unknown help topic: ' + topic);
      return section;
    }

    renderTopics() {
      const buttons = [...this.sections].filter(([, section]) => !section.hasAttribute('data-help-unlisted'))
        .map(([topic, section]) => {
          const button = this.document.createElement('button');
          button.type = 'button';
          button.className = 'help-topic';
          button.dataset.openHelp = topic;
          button.setAttribute('aria-haspopup', 'dialog');
          button.setAttribute('aria-controls', this.dialog.id);
          this.l10n.text(button, () => this.l10n.t(section.dataset.helpTitle));
          return button;
        });
      this.get('helpTopics').replaceChildren(...buttons);
    }

    bind() {
      this.document.addEventListener('contextmenu', event => this.contextMenu(event));
      this.document.addEventListener('keydown', event => this.keyboardMenu(event));
      this.document.addEventListener('click', event => {
        const button = event.target.closest('[data-open-help]');
        if (button) this.open(button.dataset.openHelp);
      });
      this.get('contextHelpAction').addEventListener('click', () => {
        const topic = this.menu.dataset.topic;
        this.menu.close();
        this.open(topic);
      });
      this.get('contextHelpClose').addEventListener('click', () => this.dialog.close());
      this.dialog.addEventListener('close', () => this.restore());
      for (const dialog of [this.menu, this.dialog]) dialog.addEventListener('click', event => {
        if (event.target === dialog) dialog.close();
      });
      this.viewport.addEventListener('resize', () => this.menu.close());
      this.document.addEventListener('scroll', () => this.menu.close(), true);
    }

    target(event) {
      if (event.defaultPrevented || event.target.closest(TEXT_FIELDS)) return null;
      return event.target.closest('[data-help-topic]');
    }

    contextMenu(event) {
      const target = this.target(event);
      if (!target) return;
      event.preventDefault();
      this.showMenu(target, { x: event.clientX, y: event.clientY });
    }

    keyboardMenu(event) {
      const requested = event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
      if (!requested) return;
      const target = this.target(event);
      if (!target) return;
      event.preventDefault();
      const { left, bottom } = target.getBoundingClientRect();
      this.showMenu(target, { x: left, y: bottom });
    }

    showMenu(target, point) {
      const section = this.section(target.dataset.helpTopic);
      this.menu.dataset.topic = target.dataset.helpTopic;
      this.l10n.text(this.get('contextHelpMenuTitle'), () => this.l10n.t(section.dataset.helpTitle));
      target.focus({ preventScroll: true });
      this.menu.showModal();
      const { width, height } = this.menu.getBoundingClientRect();
      const { innerWidth, innerHeight } = this.viewport;
      this.menu.style.left = Math.max(MENU_EDGE, Math.min(point.x, innerWidth - width - MENU_EDGE)) + 'px';
      this.menu.style.top = Math.max(MENU_EDGE, Math.min(point.y, innerHeight - height - MENU_EDGE)) + 'px';
    }

    restore() { this.source.append(...this.body.children); }

    open(topic) {
      const section = this.section(topic);
      this.restore();
      this.body.replaceChildren(section);
      this.l10n.text(this.get('contextHelpTitle'), () => this.l10n.t(section.dataset.helpTitle));
      this.body.scrollTop = 0;
      this.dialog.showModal();
      this.get('contextHelpTitle').focus({ preventScroll: true });
    }
  }

  global.OsuContextHelp = ContextHelp;
})(globalThis);
