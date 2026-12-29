(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const RESULT = l10n.t("description-dialog.reconstructed-from-the-public-layout-not");

  class DescriptionDialog {
    constructor({ dialog, description, render, load, apply, importFile, authorize }) {
      this.dialog = dialog;
      this.description = description;
      this.render = render;
      this.load = load;
      this.apply = apply;
      this.authorize = authorize;
      this.get = selector => dialog.querySelector(selector);
      this.input = this.get('#descriptionUrl');
      this.hint = this.get('#descriptionHint');
      this.ready = this.hint.textContent;
      this.submit = this.get('[type=submit]');
      this.preview = this.get('#descriptionPreview');
      this.save = this.get('#descriptionApply');
      this.bind(importFile);
    }

    bind(importFile) {
      this.get('form').onsubmit = event => {
        event.preventDefault();
        this.search();
      };
      this.get('#descriptionFile').onclick = () => {
        this.dialog.close();
        importFile();
      };
      this.input.oninput = () => this.reset();
      this.save.onclick = () => this.createDraft();
      this.get('.dialog__close').onclick = this.get('#descriptionCancel').onclick = () => this.dialog.close();
      this.dialog.onclose = () => {
        if (!this.dialog.open) this.reset();
      };
    }

    open(value = '', fromGenerator = false) {
      this.authorize();
      this.reset();
      this.get('#descriptionFile').hidden = fromGenerator;
      this.dialog.showModal();
      this.input.value = value;
      if (value.trim()) this.lookup(value);
    }

    lookup(value) {
      this.input.value = /^\d+$/.test(value) ? 'https://osu.ppy.sh/beatmapsets/' + value : value;
      this.search();
    }

    message(text, error = false) {
      const status = this.get('#descriptionStatus');
      l10n.text(status, () => (text));
      status.hidden = !text;
      status.classList.toggle('gen__help--error', error);
      this.hint.hidden = Boolean(text);
    }

    reset() {
      this.request?.abort();
      this.request = null;
      this.draft = null;
      this.submit.disabled = false;
      this.get('#descriptionResult').hidden = true;
      l10n.text(this.hint, () => (this.ready));
      this.save.hidden = true;
      this.preview.replaceChildren();
      this.message('');
    }

    async search() {
      this.reset();
      const request = new AbortController();
      this.request = request;
      try {
        this.authorize();
        const id = this.description.parseId(this.input.value);
        this.submit.disabled = true;
        this.message(() => (l10n.t("description-dialog.reading-the-public-description-of-beatmapset", [id])));
        const set = await this.load(id, request.signal);
        if (request.signal.aborted) return;
        if (set.id !== id || ![set.artist, set.title, set.creator].every(value => typeof value === 'string')) {
          throw l10n.error(() => (l10n.t("app.the-returned-beatmap-data-is-invalid")));
        }
        this.show(set);
      } catch (error) {
        if (!request.signal.aborted) this.message(() => (error.message), true);
      } finally {
        if (this.request === request) this.submit.disabled = false;
      }
    }

    show(set) {
      const text = this.description.toBBCode(set.html, this.dialog.ownerDocument);
      const { html, warnings } = this.render(text);
      const name = set.artist + ' - ' + set.title;
      l10n.text(this.get('#descriptionName'), () => (name));
      l10n.text(this.get('#descriptionMapper'), () => (l10n.t("description-dialog.mapped-by-value-value", [set.creator, set.id])));
      this.get('#descriptionOriginal').href = 'https://osu.ppy.sh/beatmapsets/' + set.id;
      this.input.blur();
      l10n.text(this.hint, () => ((l10n.t("description-dialog.reconstructed-from-the-public-layout-not"))));
      this.message(warnings.join('；'), warnings.length > 0);
      this.preview.innerHTML = html;
      for (const box of this.preview.querySelectorAll('.bbcode-spoilerbox')) {
        box.classList.remove('js-spoilerbox--open');
        box.querySelector('.js-spoilerbox__link').setAttribute('aria-expanded', 'false');
      }
      this.get('#descriptionResult').hidden = false;
      this.draft = { name, text };
      this.save.hidden = false;
    }

    createDraft() {
      try {
        this.authorize();
        this.apply(this.draft);
        this.dialog.close();
      } catch (error) {
        this.message(() => (error.message), true);
        this.get('.dialog__body').scrollTop = 0;
      }
    }
  }

  global.OsuDescriptionDialog = DescriptionDialog;
})(window);
