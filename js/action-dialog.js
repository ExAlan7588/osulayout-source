(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  class ActionDialog {
    constructor(dialog) {
      this.dialog = dialog;
      this.get = id => dialog.querySelector('#' + id);
      this.input = this.get('actionName');
      this.close = dialog.querySelector('.dialog__close');
      this.cancel = this.get('actionCancel');
      this.accept = this.get('actionAccept');
      this.cancel.onclick = this.close.onclick = () => dialog.close('');
      this.input.oninput = () => this.showError(false);
      dialog.querySelector('form').onsubmit = event => {
        event.preventDefault();
        if (this.input.disabled || this.input.value.trim()) return dialog.close('accept');
        this.showError(true);
        this.input.focus();
      };
      this.queue = Promise.resolve();
    }

    showError(invalid) {
      this.get('actionError').hidden = !invalid;
      this.input.setAttribute('aria-invalid', String(invalid));
    }

    ask(options) {
      return this.open({ ...options, mode: 'question' });
    }

    requestName(options) {
      return this.open({ ...options, mode: 'name' });
    }

    notice(title, message) {
      return this.open({ title, message, action: () => (l10n.t("action-dialog.got-it")), mode: 'notice' });
    }

    open(options) {
      // A file read can finish while a different question is still on screen.
      this.queue = this.queue.then(() => this.present(options));
      return this.queue;
    }

    present({ title, message = '', action, mode, danger = false, label = '', value = '', fixedLabels }) {
      const naming = mode === 'name';
      const notice = mode === 'notice';
      this.dialog.returnValue = '';
      this.dialog.classList.toggle('is-danger', danger);
      this.dialog.translate = !fixedLabels;
      if (fixedLabels) this.dialog.lang = fixedLabels.lang;
      else this.dialog.removeAttribute('lang');
      l10n.attr(this.close, 'aria-label', () => fixedLabels?.close ?? l10n.t('interface.close'));
      l10n.text(this.cancel, () => fixedLabels?.cancel ?? l10n.t('interface.cancel'));
      l10n.text(this.get('actionTitle'), () => (title));
      l10n.text(this.get('actionMessage'), () => (message));
      this.get('actionMessage').hidden = !message;
      this.get('actionField').hidden = !naming;
      l10n.text(this.get('actionLabel'), () => (label));
      this.input.disabled = !naming;
      this.input.value = value;
      this.showError(false);
      this.cancel.hidden = notice;
      l10n.text(this.accept, () => (action));
      this.input.autofocus = naming;
      this.cancel.autofocus = !notice && !naming;
      this.accept.autofocus = notice;
      this.dialog.showModal();
      if (naming) this.input.select();
      return new Promise(resolve => {
        this.dialog.addEventListener('close', () => {
          const accepted = this.dialog.returnValue === 'accept';
          if (!naming) return resolve(accepted);
          resolve(accepted ? this.input.value.trim() : null);
        }, { once: true });
      });
    }
  }

  global.OsuActionDialog = ActionDialog;
})(window);
