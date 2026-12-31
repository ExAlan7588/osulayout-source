(function (global) {
  'use strict';

  const KEY = 'osu-description-editor:preferences:v1';
  const DEFAULT_HUE = 200;
  const HUE_MIN = 0;
  const HUE_MAX = 360;
  const DEFAULT_AVATAR_SHAPE = 'circle';
  const DEFAULTS = Object.freeze({ hue: DEFAULT_HUE, avatarShape: DEFAULT_AVATAR_SHAPE,
    fontSize: 'standard', previewLocate: true, startup: 'home', motion: 'system' });
  const AVATAR_SHAPES = Object.freeze(['circle', 'square']);
  const FONT_SIZES = Object.freeze(['small', 'standard', 'large']);
  const STARTUP_VIEWS = Object.freeze(['home', 'resume']);
  const MOTION_MODES = Object.freeze(['system', 'reduce', 'full']);

  function valid(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
    const next = withAvatarShape(value);
    return Object.keys(next).length === Object.keys(DEFAULTS).length &&
      FONT_SIZES.includes(next.fontSize) && typeof next.previewLocate === 'boolean' &&
      STARTUP_VIEWS.includes(next.startup) && MOTION_MODES.includes(next.motion) &&
      validHue(next.hue) && AVATAR_SHAPES.includes(next.avatarShape);
  }

  // Preferences saved before the shape option retain the original circular avatar.
  const withAvatarShape = value => ({ avatarShape: DEFAULT_AVATAR_SHAPE, ...value });

  function validHue(value) {
    return Number.isInteger(value) && value >= HUE_MIN && value <= HUE_MAX;
  }

  class Preferences {
    constructor({ storage, localization }) {
      Object.assign(this, { storage, localization });
      this.listeners = new Set();
      this.value = this.read();
    }

    read() {
      const saved = this.storage.getItem(KEY);
      if (saved === null) return DEFAULTS;
      const value = JSON.parse(saved);
      if (!valid(value)) throw this.localization.error(() => this.localization.t('preferences.invalid'));
      return Object.freeze(withAvatarShape(value));
    }

    update(patch) {
      const next = { ...this.value, ...patch };
      if (!valid(next)) throw this.localization.error(() => this.localization.t('preferences.invalid'));
      this.storage.setItem(KEY, JSON.stringify(next));
      this.publish(Object.freeze(next));
    }

    publish(next) {
      const previous = this.value;
      this.value = next;
      for (const listener of this.listeners) listener(next, previous);
    }

    changed(event) {
      if (event.storageArea !== this.storage || (event.key !== KEY && event.key !== null)) return;
      this.publish(this.read());
    }

    reduceMotion(systemReduced) {
      return this.value.motion === 'reduce' || (this.value.motion === 'system' && systemReduced);
    }

    bindAppearance(root, environment) {
      const motion = environment.matchMedia('(prefers-reduced-motion: reduce)');
      const apply = () => {
        root.style.setProperty('--theme-hue', this.value.hue);
        root.dataset.motion = this.reduceMotion(motion.matches) ? 'reduce' : 'full';
      };
      this.onChange(apply);
      motion.addEventListener('change', apply);
      apply();
    }

    onChange(listener) { this.listeners.add(listener); }
  }

  const api = Object.freeze({ Preferences, valid, KEY, DEFAULT_HUE });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuPreferences = api;
})(globalThis);
