(function (global, imagemap) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const WIDTH = 1600;
  const CENTER = 0.5;
  const THUMB = 40;
  const MIN_PIXEL = 1;
  const PERCENT = 100;
  const ALTERNATING_PERIOD = 2;
  const clamp = value => Math.max(0, Math.min(1, value));
  const SET = /^([1-9]\d*)$|^(?:https?:\/\/)?osu\.ppy\.sh\/(?:beatmapsets|s)\/([1-9]\d*)\/?(?:[?#][^\s]*)?$/i;
  const ARTWORK = /^https?:\/\/assets\.ppy\.sh\/beatmaps\/([1-9]\d*)\/covers\/(card(?:@2x)?|fullsize)\.jpg(?:[?#][^\s]*)?$/i;

  function sourceRequest(source, validateUrl, localOrigin) {
    const set = SET.exec(source);
    const artwork = ARTWORK.exec(source);
    if (!set && !artwork) return { url: validateUrl(source), name: source, official: false };
    const id = set ? set[1] ?? set[2] : artwork[1];
    const variant = artwork?.[2].toLowerCase() === 'fullsize' ? 'fullsize' : 'card';
    return { url: localOrigin + '/api/cover/' + id + '/' + variant, name: 'osu! #' + id, official: true };
  }

  function layout(count, { columns, height, gutter }) {
    if (!count) return [];
    if (!Number.isInteger(columns) || columns < 1) throw l10n.error(() => (l10n.t("collage.enter-a-positive-whole-number-of")));
    if (!Number.isInteger(gutter) || gutter < 0) throw l10n.error(() => (l10n.t("collage.spacing-must-be-zero-or-a")));
    const perRow = Math.min(count, columns);
    const rows = Math.ceil(count / perRow);
    const width = (WIDTH - gutter * (perRow - 1)) / perRow;
    const h = (height - gutter * (rows - 1)) / rows;
    if (width < MIN_PIXEL || h < MIN_PIXEL) throw l10n.error(() => (l10n.t("collage.a-cell-is-smaller-than-one")));
    return Array.from({ length: count }, (_, index) => {
      const row = Math.floor(index / perRow);
      const filled = Math.min(perRow, count - row * perRow);
      const offset = (perRow - filled) * (width + gutter) * CENTER;
      const left = offset + (index % perRow) * (width + gutter);
      const top = row * (h + gutter);
      const x = Math.round(left);
      const y = Math.round(top);
      return { x, y, width: Math.round(left + width) - x, height: Math.round(top + h) - y };
    });
  }

  function crop({ bitmap, horizontal, vertical }, { width, height }) {
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const w = width / scale;
    const h = height / scale;
    const dx = bitmap.width - w;
    const dy = bitmap.height - h;
    return { x: dx * horizontal, y: dy * vertical, w, h, travelX: dx * scale, travelY: dy * scale };
  }

  function pan({ item, cell, start }, point) {
    const { travelX, travelY } = crop(item, cell);
    const horizontal = travelX >= MIN_PIXEL ? clamp(item.horizontal - (point.x - start.x) / travelX) : item.horizontal;
    const vertical = travelY >= MIN_PIXEL ? clamp(item.vertical - (point.y - start.y) / travelY) : item.vertical;
    return { ...item, horizontal, vertical };
  }

  function stagger(items) {
    return items.map((item, index) => ({ ...item, level: index % ALTERNATING_PERIOD }));
  }

  function draggedLevel({ item, start, travel }, point) {
    return clamp(item.level + (point.y - start.y) / travel);
  }

  // Each row keeps its own travel space so neighbouring links never overlap.
  function place(slots, items, space) {
    if (space === 0) return slots;
    return slots.map((slot, index) => {
      const travel = Math.round(slot.height * space / PERCENT);
      if (travel < MIN_PIXEL) throw l10n.error(() => (l10n.t("collage.less-than-one-pixel-of-movement")));
      if (travel >= slot.height) throw l10n.error(() => (l10n.t("collage.an-image-is-less-than-one")));
      const y = slot.y + Math.round(items[index].level * travel);
      return { ...slot, y, height: slot.height - travel };
    });
  }

  function render(context, items, { cells, background }) {
    context.fillStyle = background;
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
    items.forEach((item, index) => {
      const cell = cells[index];
      const { x, y, w, h } = crop(item, cell);
      context.drawImage(item.bitmap, x, y, w, h, cell.x, cell.y, cell.width, cell.height);
    });
  }

  function png(canvas) {
    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (blob) resolve(blob);
        else reject(l10n.error(() => (l10n.t("collage.png-export-failed"))));
      }, 'image/png');
    });
  }

  async function decode(file, name = file.name) {
    try {
      const bitmap = await createImageBitmap(file);
      return { name, bitmap, horizontal: CENTER, vertical: CENTER, level: CENTER };
    } catch (error) {
      throw l10n.error(() => (l10n.t("collage.unable-to-decode-the-image-format", [name])), { cause: error });
    }
  }

  function control(label, title, action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn--small';
    l10n.text(button, () => (label));
    l10n.attr(button, "title", () => (title));
    l10n.attr(button, 'aria-label', () => (title));
    button.onclick = action;
    return button;
  }

  function thumbnail(item) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = THUMB;
    const { x, y, w, h } = crop(item, canvas);
    canvas.getContext('2d').drawImage(item.bitmap, x, y, w, h, 0, 0, THUMB, THUMB);
    return canvas;
  }

  function position(canvas, event) {
    const bounds = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * canvas.width / bounds.width,
      y: (event.clientY - bounds.top) * canvas.height / bounds.height,
    };
  }

  function showError(element, message) {
    l10n.text(element, () => (message));
    element.hidden = !message;
  }

  function levelSlider(item, number, change) {
    const label = document.createElement('label');
    label.className = 'collage-position';
    const range = document.createElement('input');
    range.type = 'range';
    l10n.attr(range, 'aria-label', () => (l10n.t("collage.vertical-position-of-image-value", [number])));
    range.value = item.level * PERCENT;
    range.oninput = () => change(range.valueAsNumber / PERCENT);
    label.append(l10n.t("collage.top"), range, l10n.t("collage.bottom"));
    return label;
  }

  function imageRow(item, index, actions) {
    const row = document.createElement('li');
    const tools = document.createElement('div');
    tools.className = 'collage-item-tools';
    const title = document.createElement('span');
    const n = index + 1;
    l10n.text(title, () => (n + '. ' + item.name));
    l10n.attr(title, "title", () => (item.name));
    const grip = control('', () => (l10n.t("collage.drag-image-value-to-reorder-or", [n])), () => grip.focus());
    grip.classList.add('collage-grip');
    grip.append(thumbnail(item), title);
    const up = control('↑', () => (l10n.t("collage.move-image-value-up", [n])), () => actions.move(index - 1));
    const down = control('↓', () => (l10n.t("collage.move-image-value-down", [n])), () => actions.move(index + 1));
    const remove = control('×', () => (l10n.t("collage.remove-image-value", [n])), actions.remove);
    up.disabled = index === 0;
    down.disabled = actions.last;
    tools.append(grip, up, down, remove);
    row.append(tools, levelSlider(item, n, actions.level), imagemap.fields({ index, item, change: actions.change }));
    row.lastElementChild.hidden = actions.divide;
    return row;
  }

  class Collage {
    constructor({ dialog, download, validateUrl, reorder, localOrigin, access }) {
      this.dialog = dialog;
      this.download = download;
      this.validateUrl = validateUrl;
      this.localOrigin = localOrigin;
      this.access = access;
      this.moveItem = reorder.move;
      this.items = [];
      this.singleRegions = [];
      this.space = 0;
      this.get = id => dialog.querySelector('#collage' + id);
      this.input = this.get('Files');
      this.list = this.get('List');
      this.canvas = this.get('Canvas');
      this.status = this.get('Status');
      this.url = this.get('Url');
      this.remote = this.get('Remote').querySelector('button');
      this.get('Browse').onclick = () => this.input.click();
      this.input.onchange = () => this.loadFiles([...this.input.files]);
      this.get('Options').oninput = () => this.draw();
      this.get('SingleCount').oninput = () => this.refreshList();
      this.get('UseNewRegions').onchange = () => this.showRegionSource();
      this.get('Download').onclick = () => this.exportPng();
      this.get('Form').onsubmit = event => {
        event.preventDefault();
        this.finish();
      };
      this.get('Remote').onsubmit = event => {
        event.preventDefault();
        this.addRemote();
      };
      this.url.oninput = () => showError(this.get('UrlError'), '');
      dialog.querySelector('.dialog__close').onclick = () => dialog.close();
      this.get('Cancel').onclick = () => dialog.close();
      reorder.bind(this.list, { item: 'li', handle: '.collage-grip', onMove: (from, to) => this.move(from, to) });
      this.bindTools();
      this.bindPan();
      this.setMode(false);
    }

    bindTools() {
      this.get('Crop').onclick = () => this.setMode(false);
      this.get('Shift').onclick = () => this.setMode(true);
      this.get('Space').oninput = () => this.updateSpace();
      this.get('Stagger').onclick = () => {
        this.items = stagger(this.items);
        this.refreshList();
        this.setMode(true);
      };
      this.get('Align').onclick = () => this.align();
    }

    align() {
      this.items = this.items.map(item => ({ ...item, level: CENTER }));
      this.refreshList();
      this.space = 0;
      this.setMode(false);
    }

    setMode(shifting) {
      this.shifting = shifting;
      this.get('Crop').setAttribute('aria-pressed', String(!shifting));
      this.get('Shift').setAttribute('aria-pressed', String(shifting));
      this.get('SpaceControl').hidden = !shifting;
      this.canvas.classList.toggle('is-shifting', shifting);
      this.list.classList.toggle('is-shifting', shifting);
      l10n.text(this.get('Hint'), () => (shifting
        ? l10n.t("collage.drag-the-entire-cell-up-or")
        : l10n.t("collage.drag-an-image-to-adjust-its")));
      this.updateSpace();
    }

    updateSpace() {
      if (this.shifting) this.space = this.get('Space').valueAsNumber;
      l10n.text(this.get('SpaceValue'), () => (this.space + '%'));
      this.get('Align').disabled = !this.space;
      this.draw();
    }

    bindPan() {
      const canvas = this.canvas;
      canvas.onpointerdown = event => {
        if (!event.isPrimary || event.button !== 0) return;
        const start = position(canvas, event);
        const index = this.cells.findIndex(({ x, y, width, height }) =>
          start.x >= x && start.x < x + width && start.y >= y && start.y < y + height);
        if (index < 0) return;
        canvas.setPointerCapture(event.pointerId);
        const cell = this.cells[index];
        const travel = this.slots[index].height - cell.height;
        this.drag = { index, start, cell, travel, item: this.items[index], shifting: this.shifting };
        this.list.children[index].classList.add('active');
      };
      canvas.onpointermove = event => {
        if (!canvas.hasPointerCapture(event.pointerId) || !this.drag) return;
        const point = position(canvas, event);
        const { index, shifting } = this.drag;
        if (shifting) return this.setLevel(index, draggedLevel(this.drag, point));
        this.items = this.items.with(index, pan(this.drag, point));
        this.paint();
      };
      canvas.onlostpointercapture = () => {
        this.drag = null;
        for (const row of this.list.children) row.classList.remove('active');
      };
    }

    setLevel(index, level) {
      this.items = this.items.with(index, { ...this.items[index], level });
      this.list.children[index].querySelector('input[type=range]').value = level * PERCENT;
      if (!this.canvas.hidden) this.paint();
    }

    open({ initial = '', savedRegions = [], label, apply }) {
      this.apply = apply;
      this.url.value = initial;
      this.savedRegions = savedRegions;
      imagemap.editList(this.get('SavedRegions'), savedRegions, (index, patch) => {
        this.savedRegions = this.savedRegions.with(index, { ...this.savedRegions[index], ...patch });
      });
      this.get('UseNewRegions').checked = this.resumeLayout(initial, savedRegions);
      this.showRegionSource();
      l10n.text(this.get('Apply'), () => (label));
      showError(this.get('UrlError'), '');
      this.refreshList();
      this.draw();
      this.dialog.showModal();
    }

    // The block editor can change a player's link after the cover was added.
    resumeLayout(url, regions) {
      if (!regions.length || this.applied?.url !== url || regions.length !== this.applied.count) return false;
      if (this.items.length === 1 && regions.length > 1) {
        this.get('SingleCount').value = regions.length;
        this.singleRegions = regions;
        return true;
      }
      if (this.items.length === 1) this.get('SingleCount').value = 1;
      this.items = this.items.map(item => {
        const { profile, title } = regions[this.applied.order.get(item.bitmap)];
        return { ...item, profile, title };
      });
      return true;
    }

    showRegionSource() {
      this.get('RegionMode').hidden = !this.savedRegions.length;
      this.get('SavedRegions').hidden = !this.savedRegions.length || this.get('UseNewRegions').checked;
    }

    async addRemote() {
      const input = this.get('Source');
      const source = input.value.trim();
      input.disabled = this.remote.disabled = true;
      showError(this.get('Error'), '');
      try {
        const request = sourceRequest(source, this.validateUrl, this.localOrigin);
        const item = await this.fetchImage(request);
        this.append([item]);
        input.value = '';
      } catch (error) {
        showError(this.get('Error'), error.message);
      } finally {
        input.disabled = this.remote.disabled = false;
      }
    }

    async fetchImage({ url, name, official }) {
      if (official) return this.fetchOfficial(url, name);
      let response;
      try {
        response = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      } catch (error) {
        throw l10n.error(() => (l10n.t("collage.unable-to-download-check-your-connection")), { cause: error });
      }
      if (response.ok) return decode(await response.blob(), name);
      throw l10n.error(() => (l10n.t("collage.image-download-failed-http-value", [response.status])));
    }

    async fetchOfficial(url, name) {
      const remoteSession = this.access.version();
      const image = await decode(await this.access.read(url, { format: 'blob' }), name);
      if (remoteSession !== this.access.version()) {
        image.bitmap.close();
        throw new DOMException(l10n.t("access.your-login-status-has-changed"), 'AbortError');
      }
      return { ...image, remoteSession };
    }

    clearRemote() {
      for (const item of this.items.filter(item => item.remoteSession !== undefined)) item.bitmap.close();
      this.items = this.items.filter(item => item.remoteSession === undefined);
      this.refreshList();
      this.draw();
    }

    async loadFiles(files) {
      this.input.value = '';
      showError(this.get('Error'), '');
      const results = await Promise.allSettled(files.map(file => decode(file)));
      const errors = results.filter(result => result.status === 'rejected');
      const images = results.filter(result => result.status === 'fulfilled').map(result => result.value);
      if (images.length) this.append(images);
      if (errors.length) showError(this.get('Error'), errors.map(result => result.reason.message).join(' '));
    }

    append(images) {
      this.applied = null;
      this.items = [...this.items, ...images];
      this.refreshList();
      this.draw();
      this.list.lastElementChild.scrollIntoView({ block: 'nearest' });
    }

    row(item, index) {
      return imageRow(item, index, {
        last: index === this.items.length - 1,
        divide: this.items.length === 1 && this.get('SingleCount').valueAsNumber > 1,
        move: target => this.move(index, target),
        remove: () => this.remove(index),
        level: position => this.setLevel(index, position),
        change: patch => { this.items = this.items.with(index, { ...this.items[index], ...patch }); },
      });
    }

    refreshList() {
      this.list.replaceChildren(...this.items.map((item, index) => this.row(item, index)));
      this.get('Tools').hidden = !this.items.length;
      this.get('Stagger').disabled = this.items.length < ALTERNATING_PERIOD;
      this.get('Single').hidden = this.items.length > 1;
      if (this.items.length <= 1) this.editSingle();
    }

    editSingle() {
      const input = this.get('SingleCount');
      const regions = this.get('SingleRegions');
      input.removeAttribute('aria-invalid');
      try {
        const count = this.singleCount();
        const items = count > 1 ? this.singleItems(count) : [];
        imagemap.editList(regions, items, (index, patch) => this.updateSingle(index, patch));
      } catch (error) {
        regions.hidden = true;
        input.setAttribute('aria-invalid', 'true');
        showError(this.get('SingleError'), error.message);
        return;
      }
      showError(this.get('SingleError'), '');
    }

    singleItems(count) {
      return Array.from({ length: count }, (_, index) => this.singleRegions[index] ?? {});
    }

    updateSingle(index, patch) {
      const length = Math.max(this.singleCount(), this.singleRegions.length);
      const regions = this.singleItems(length);
      this.singleRegions = regions.with(index, { ...regions[index], ...patch });
    }

    singleCount() {
      const count = this.get('SingleCount').valueAsNumber;
      if (!Number.isInteger(count) || count < 1 || count > WIDTH) throw l10n.error(() => (l10n.t("collage.the-number-of-regions-must-be", [WIDTH])));
      return count;
    }

    move(index, target) {
      this.items = this.moveItem(this.items, index, target);
      this.refreshList();
      this.draw();
      this.list.children[target].querySelector('.collage-grip').focus();
    }

    remove(index) {
      this.applied = null;
      if (this.items.length === 1) this.singleRegions = [];
      this.items[index].bitmap.close();
      this.items = this.items.toSpliced(index, 1);
      if (!this.items.length) {
        this.align();
        this.get('Browse').focus();
        return;
      }
      this.refreshList();
      this.draw();
      const next = this.list.children[Math.min(index, this.items.length - 1)];
      next.querySelector('.collage-grip').focus();
    }

    draw() {
      showError(this.get('LayoutError'), '');
      this.canvas.hidden = true;
      this.get('Empty').hidden = this.items.length > 0;
      this.get('Download').disabled = true;
      l10n.text(this.status, () => (l10n.t("collage.value-images", [this.items.length])));
      if (!this.items.length) return;
      const field = this.get('Columns');
      const columns = field.value === '' && field.validity.valid ? this.items.length : field.valueAsNumber;
      const height = Number(this.get('Ratio').value);
      try {
        this.slots = layout(this.items.length, { columns, height, gutter: this.get('Gap').valueAsNumber });
        if (this.canvas.width !== WIDTH) this.canvas.width = WIDTH;
        if (this.canvas.height !== height) this.canvas.height = height;
        this.paint();
      } catch (error) {
        showError(this.get('LayoutError'), error.message);
        return;
      }
      this.canvas.hidden = false;
      this.get('Download').disabled = false;
      l10n.appendText(this.status, () => (' · ' + WIDTH + ' × ' + height + ' px'));
    }

    paint() {
      this.cells = place(this.slots, this.items, this.space);
      render(this.canvas.getContext('2d'), this.items, { cells: this.cells, background: this.get('Background').value });
    }

    async exportPng() {
      showError(this.get('Error'), '');
      try {
        const blob = await png(this.canvas);
        this.download('osu-collab-cover.png', blob);
        this.get('Url').focus();
      } catch (error) {
        showError(this.get('Error'), error.message);
      }
    }

    finish() {
      try {
        const value = this.validateUrl(this.url.value.trim());
        const regions = this.linkRegions();
        imagemap.build(value, regions);
        this.apply({ value, regions });
        if (this.items.length && regions !== this.savedRegions) {
          const order = new Map(this.items.map((item, index) => [item.bitmap, index]));
          this.applied = { url: value, count: regions.length, order };
        }
        this.dialog.close();
      } catch (error) {
        showError(this.get('UrlError'), error.message);
        this.url.focus();
      }
    }

    linkRegions() {
      if (this.savedRegions.length && !this.get('UseNewRegions').checked) return this.savedRegions;
      if (this.items.length && this.canvas.hidden) throw l10n.error(() => (l10n.t("collage.fix-the-cover-layout-before-applying")));
      const count = this.items.length <= 1 ? this.singleCount() : 1;
      if (count > 1) return this.singleLinks(count);
      if (!this.items.length) return [];
      return imagemap.fromCells(this.cells, this.items, this.canvas);
    }

    singleLinks(count) {
      const source = this.items.length ? this.cells[0] : { y: 0, height: MIN_PIXEL };
      const dimensions = this.items.length ? this.canvas : { width: WIDTH, height: MIN_PIXEL };
      const cells = layout(count, { columns: count, height: source.height, gutter: 0 });
      const regions = cells.map(cell => ({ ...cell, y: source.y }));
      return imagemap.fromCells(regions, this.singleItems(count), dimensions);
    }
  }

  if (typeof module !== 'undefined') module.exports = { layout, crop, pan, draggedLevel, stagger, place, sourceRequest };
  else global.OsuCollage = Collage;
})(globalThis, typeof module !== 'undefined' ? require('./imagemap') : globalThis.OsuImagemap);
