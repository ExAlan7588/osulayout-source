(function (global) {
  'use strict';

  const BLOCK_TYPES = Object.freeze([
    'text', 'image', 'link', 'bn', 'mods', 'difficulty', 'divider', 'notice', 'raw', 'panel', 'resources',
  ]);
  const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isString = value => typeof value === 'string';
  const isBoolean = value => typeof value === 'boolean';
  const isNumber = value => typeof value === 'number' && Number.isFinite(value);
  const nullable = check => value => value === null || check(value);
  const STRINGS = Object.freeze(['name', 'value', 'title', 'href', 'gap', 'size', 'color', 'mode', 'mv', 'hitsounds', 'bg']);
  const BOOLEANS = Object.freeze(['center', 'hidden', 'links', 'bold', 'compact', 'sourceGap']);
  const PANEL_STRINGS = Object.freeze([
    'layout', 'mode', 'beatmapsetId', 'coverUrl', 'title', 'message', 'mv', 'hitsounds', 'bg', 'bnText', 'modsText',
  ]);
  const PANEL_BOOLEANS = Object.freeze(['notice', 'centerTitle', 'centerMessage', 'centerDifficulties', 'bnLinks', 'modsLinks']);

  class BackupSchema {
    constructor({ l10n, format, version, validators }) {
      Object.assign(this, { l10n, format, version, validators });
    }

    assert(valid, path) {
      if (!valid) throw this.l10n.error(() => this.l10n.t('backup.invalid-field', [path]));
    }

    optional(value, names, check) {
      return names.every(name => !Object.hasOwn(value, name) || check(value[name]));
    }

    safeJson(value, path = 'backup') {
      if (value === null || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        this.assert(!['__proto__', 'prototype', 'constructor'].includes(key), path + '.' + key);
        this.safeJson(child, path + '.' + key);
      }
    }

    list(values, { path, validate }) {
      this.assert(Array.isArray(values), path);
      values.forEach((value, index) => validate(value, path + '[' + index + ']'));
    }

    display(value, path) {
      this.assert(isObject(value) && Object.values(value).every(isBoolean), path);
    }

    difficulty(value, path) {
      this.assert(isObject(value) && isString(value.name), path);
      this.assert(this.optional(value, ['mode', 'tier', 'badgeTier', 'guestMappers'], nullable(isString)), path);
      this.assert(this.optional(value, ['rating', 'badgeRating', 'keys'], nullable(isNumber)), path);
    }

    regions(values, path) {
      this.list(values, { path, validate: (region, location) => {
        this.assert(isObject(region), location);
        this.assert(['left', 'top', 'width', 'height'].every(key => isNumber(region[key])), location);
        this.assert(['profile', 'title'].every(key => isString(region[key])), location);
      } });
    }

    badges(value, path) {
      this.assert(isObject(value) && isString(value.mode) && isString(value.preset), path);
      this.assert(this.optional(value, ['edited'], isBoolean), path);
      this.list(value.entries, { path: path + '.entries', validate: (row, location) => {
        this.assert(isObject(row) && isBoolean(row.checked), location);
        this.difficulty(row.item, location + '.item');
        this.difficulty(row.original, location + '.original');
      } });
    }

    panel(value, path) {
      if (value === null || value === undefined) return;
      this.assert(isObject(value) && isString(value.layout), path);
      this.assert(this.optional(value, PANEL_STRINGS, isString), path);
      this.assert(this.optional(value, PANEL_BOOLEANS, isBoolean), path);
      this.display(value.display, path + '.display');
      this.badges(value.badges, path + '.badges');
      if (value.coverRegions !== undefined) this.regions(value.coverRegions, path + '.coverRegions');
      if (value.decorations !== undefined) this.decorations(value.decorations, path + '.decorations');
      this.validators.panelOrder(value);
    }

    decorations(value, path) {
      this.assert(isObject(value), path);
      for (const side of ['top', 'bottom', 'divider']) {
        const choice = value[side];
        this.assert(choice == null || isString(choice) || isObject(choice) && isString(choice.text), path + '.' + side);
      }
      if (value.colors === undefined) return;
      this.assert(isObject(value.colors), path + '.colors');
      for (const color of Object.values(value.colors)) {
        this.assert(isObject(color), path + '.colors');
        this.validators.colorStyle(color);
      }
    }

    block(value, path) {
      this.assert(isObject(value) && BLOCK_TYPES.includes(value.type) && isString(value.value), path);
      this.assert(this.optional(value, STRINGS, isString), path);
      this.assert(this.optional(value, BOOLEANS, isBoolean), path);
      if (value.type === 'notice' || value.children !== undefined) {
        this.list(value.children, { path: path + '.children', validate: (child, location) => this.block(child, location) });
      }
      if (value.type === 'panel') this.assert(isObject(value.panel), path + '.panel');
      this.panel(value.panel, path + '.panel');
      this.blockOptions(value, path);
    }

    blockOptions(value, path) {
      if (value.regions !== undefined) this.regions(value.regions, path + '.regions');
      if (value.display !== undefined) this.display(value.display, path + '.display');
      if (value.difficulties !== undefined) {
        this.list(value.difficulties, { path: path + '.difficulties', validate: (item, location) => this.difficulty(item, location) });
      }
      if (value.gradient != null) {
        this.assert(isObject(value.gradient) && isString(value.gradient.start) && isString(value.gradient.end), path + '.gradient');
      }
    }

    entry(value, path) {
      this.assert(isObject(value) && isString(value.name) && isString(value.text), path);
      this.assert(this.validators.templateFields(value.fields), path + '.fields');
      if (value.blocks !== null) {
        this.list(value.blocks, { path: path + '.blocks', validate: (block, location) => this.block(block, location) });
      }
      this.panel(value.panel, path + '.panel');
    }

    library(value) {
      const path = 'data.library';
      this.assert(isObject(value), path);
      this.list(value.drafts, { path: path + '.drafts', validate: (draft, location) => {
        this.entry(draft, location);
        this.list(draft.history, { path: location + '.history', validate: (entry, position) => this.entry(entry, position) });
      } });
      this.assert(Number.isSafeInteger(value.active) && value.active >= 0 && value.active < value.drafts.length, path + '.active');
      this.list(value.templates, { path: path + '.templates', validate: (entry, location) => this.entry(entry, location) });
    }

    settings(value) {
      this.assert(isObject(value), 'data.settings');
      this.assert([null, 'zh-Hant', 'en'].includes(value.language), 'data.settings.language');
      this.assert([null, 'full', 'web', 'mobile'].includes(value.previewMode), 'data.settings.previewMode');
      if (Object.hasOwn(value, 'preferences') && value.preferences !== null) {
        this.assert(this.validators.preferences(value.preferences), 'data.settings.preferences');
      }
    }

    validate(backup) {
      if (!isObject(backup) || backup.format !== this.format) {
        throw this.l10n.error(() => this.l10n.t('backup.invalid-format'));
      }
      if (backup.version !== this.version) {
        throw this.l10n.error(() => this.l10n.t('backup.unsupported-version', [backup.version]));
      }
      this.safeJson(backup);
      this.assert(isString(backup.createdAt) && Number.isFinite(Date.parse(backup.createdAt)), 'createdAt');
      this.assert(isObject(backup.data), 'data');
      const { library, players, materials, settings } = backup.data;
      this.library(library);
      this.validators.players(players);
      this.validators.materials(materials);
      this.settings(settings);
      return backup;
    }
  }

  global.OsuBackupSchema = BackupSchema;
})(globalThis);
