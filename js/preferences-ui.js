(function (global) {
  'use strict';

  class PreferencesUI {
    constructor({ document, environment, preferences, localization, defaultHue }) {
      Object.assign(this, { document, environment, preferences, localization, defaultHue });
      this.get = id => document.getElementById(id);
      this.dialog = this.get('preferencesDialog');
      this.systemMotion = environment.matchMedia('(prefers-reduced-motion: reduce)');
      this.controls = [...this.dialog.querySelectorAll('[data-preference]')];
      this.bind();
      this.render();
    }

    bind() {
      this.get('preferencesBtn').onclick = () => {
        this.get('accountMenu').open = false;
        this.get('preferencesStatus').hidden = true;
        this.get('preferencesError').hidden = true;
        this.dialog.showModal();
      };
      this.get('preferencesClose').onclick = () => this.dialog.close();
      this.get('preferencesDone').onclick = () => this.dialog.close();
      this.get('preferencesHue').oninput = event => this.previewHue(Number(event.target.value));
      this.get('preferencesResetHue').onclick = () => this.savePatch({ hue: this.defaultHue });
      this.dialog.addEventListener('click', event => { if (event.target === this.dialog) this.dialog.close(); });
      this.dialog.addEventListener('close', () => this.get('accountToggle').focus());
      for (const control of this.controls) control.onchange = () => this.save(control);
      this.preferences.onChange(() => this.render());
      this.systemMotion.addEventListener('change', () => this.render());
      this.environment.addEventListener('storage', event => this.reload(event));
    }

    render() {
      const { value } = this.preferences;
      const root = this.document.documentElement;
      this.previewHue(value.hue);
      root.dataset.editorFont = value.fontSize;
      root.dataset.avatarShape = value.avatarShape;
      root.dataset.motion = this.preferences.reduceMotion(this.systemMotion.matches) ? 'reduce' : 'full';
      for (const control of this.controls) {
        if (control.type === 'checkbox') control.checked = value[control.dataset.preference];
        else control.value = value[control.dataset.preference];
      }
    }

    save(control) {
      const value = this.controlValue(control);
      this.savePatch({ [control.dataset.preference]: value });
    }

    controlValue(control) {
      if (control.type === 'checkbox') return control.checked;
      return control.type === 'range' ? Number(control.value) : control.value;
    }

    previewHue(hue) {
      this.document.documentElement.style.setProperty('--theme-hue', String(hue));
      this.get('preferencesResetHue').disabled = hue === this.defaultHue;
    }

    savePatch(patch) {
      this.get('preferencesError').hidden = true;
      try {
        this.preferences.update(patch);
        this.localization.text(this.get('preferencesStatus'), () => this.localization.t('preferences.saved'));
        this.get('preferencesStatus').hidden = false;
      } catch (error) {
        this.render();
        this.report(error);
      }
    }

    reload(event) {
      try { this.preferences.changed(event); } catch (error) { this.report(error); }
    }

    report(error) {
      this.get('preferencesStatus').hidden = true;
      this.localization.text(this.get('preferencesError'), () => this.localization.t('preferences.save-error', [error.message]));
      this.get('preferencesError').hidden = false;
      if (!this.dialog.open) this.dialog.showModal();
    }
  }

  global.OsuPreferencesUI = PreferencesUI;
})(globalThis);
