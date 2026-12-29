(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const PERCENT = 100;
  const PRECISION = 4;
  const PROFILE = /^(?:https?:\/\/)?osu\.ppy\.sh\/users\/([1-9]\d*)\/?(?:[?#][^\s]*)?$/i;
  const ID = /^[1-9]\d*$/;
  const WEB = /^https?:\/\/[^\s\[\]<>"']+$/i;

  function webAddress(value) {
    if (!WEB.test(value) || !URL.canParse(value)) throw l10n.error(() => (l10n.t("imagemap.paste-a-complete-http-or-https")));
    return value;
  }

  function profileUrl(value) {
    const input = value.trim();
    const id = ID.test(input) ? input : PROFILE.exec(input)?.[1];
    if (!id) throw l10n.error(() => (l10n.t("imagemap.enter-an-osu-player-id-or")));
    return 'https://osu.ppy.sh/users/' + id;
  }

  const percent = (pixels, total) => Number((pixels * PERCENT / total).toFixed(PRECISION));
  const difference = (end, start) => Number((end - start).toFixed(PRECISION));
  const hasRegions = regions => regions?.some(({ profile, title }) => profile.trim() || title.trim()) ?? false;

  function fromCells(cells, items, { width, height }) {
    return cells.map((cell, index) => {
      const { profile = '', title = '' } = items[index];
      const left = percent(cell.x, width);
      const top = percent(cell.y, height);
      const right = percent(cell.x + cell.width, width);
      const bottom = percent(cell.y + cell.height, height);
      return { left, top, width: difference(right, left), height: difference(bottom, top), profile, title };
    });
  }

  function regionLine({ left, top, width, height, profile, title }, index) {
    if (!profile.trim() && !title.trim()) return '';
    try {
      const link = profile.trim() ? profileUrl(profile) : '#';
      const label = title.replace(/[\r\n]+/g, ' ').replace(/[\[\]]/g, char => char === '[' ? '［' : '］').trim();
      return [left, top, width, height, link, label].join(' ').trimEnd();
    } catch (error) {
      throw l10n.error(() => (l10n.t("imagemap.region-value-value", [index + 1, error.message])), { cause: error });
    }
  }

  function build(value, regions) {
    const address = webAddress(value);
    const lines = regions.map(regionLine).filter(Boolean);
    return lines.length ? ['[imagemap]', address, ...lines, '[/imagemap]'].join('\n') : '';
  }

  function readRegion(line) {
    const match = /^(\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (https:\/\/osu\.ppy\.sh\/users\/[1-9]\d*|#)(?: (.+))?$/.exec(line);
    if (!match) return null;
    const [, x, y, w, h, profile, title = ''] = match;
    const [left, top, width, height] = [x, y, w, h].map(Number);
    if (width <= 0 || height <= 0 || difference(left + width, 0) > PERCENT || difference(top + height, 0) > PERCENT) return null;
    return { left, top, width, height, profile: profile === '#' ? '' : profile, title };
  }

  function parse(source) {
    const center = source.startsWith('[centre]') && source.endsWith('[/centre]');
    const body = center ? source.slice('[centre]'.length, -'[/centre]'.length) : source;
    const [open, value, ...lines] = body.split('\n');
    if (open !== '[imagemap]' || lines.at(-1) !== '[/imagemap]' || !WEB.test(value) || !URL.canParse(value)) return null;
    const regions = lines.slice(0, -1).map(readRegion);
    if (!regions.length || regions.some(region => region === null)) return null;
    return { value, regions, center };
  }

  function field({ label, name, value, placeholder, change }) {
    const input = document.createElement('input');
    input.className = 'gen__input';
    l10n.attr(input, "placeholder", () => (placeholder));
    input.value = value;
    l10n.attr(input, 'aria-label', () => (label));
    input.spellcheck = false;
    input.oninput = () => change({ [name]: input.value });
    return input;
  }

  function fields({ index, item, change }) {
    const row = document.createElement('div');
    row.className = 'imagemap-fields';
    const number = l10n.t("imagemap.region-value", [index + 1]);
    row.append(
      field({ label: () => (l10n.t("imagemap.profile-for-value", [(l10n.t("imagemap.region-value", [index + 1]))])), name: 'profile', value: item.profile ?? '', placeholder: () => (l10n.t("imagemap.player-id-or-profile-url")), change }),
      field({ label: () => (l10n.t("imagemap.tooltip-for-value", [(l10n.t("imagemap.region-value", [index + 1]))])), name: 'title', value: item.title ?? '', placeholder: () => (l10n.t("imagemap.tooltip-name-optional")), change }),
    );
    return row;
  }

  function editList(container, regions, update) {
    container.hidden = !regions.length;
    container.replaceChildren(...regions.map((region, index) => {
      const label = document.createElement('span');
      label.className = 'gen__help';
      l10n.text(label, () => (l10n.t("imagemap.region-value", [index + 1])));
      const row = fields({ index, item: region, change: patch => update(index, patch) });
      row.prepend(label);
      return row;
    }));
  }

  const api = { webAddress, profileUrl, fromCells, build, parse, fields, editList, hasRegions };
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuImagemap = api;
})(globalThis);
