(function (global) {
  'use strict';

  const l10n = typeof module !== 'undefined' ? require('./localization') : globalThis.OsuLocalization;

  const STORAGE_KEY = 'osu-description-editor:players:v1';
  const ROLES = ['Mapper', 'BN', 'Mods', ''];
  const line = player => player.name + (player.id ? ' | ' + player.id : '');

  function playerAt(player, index) {
    const prefix = l10n.t("players.player-value", [index + 1]);
    const name = player?.name;
    if (typeof name !== 'string' || !name.trim() || /[|\r\n]/.test(name)) throw l10n.error(() => (l10n.t("players.valueenter-a-single-line-name-without", [(l10n.t("players.player-value", [index + 1]))])));
    const id = player.id ?? '';
    if (id !== '' && (typeof id !== 'string' && !Number.isSafeInteger(id) || !/^[1-9]\d*$/.test(id))) {
      throw l10n.error(() => (l10n.t("players.valuethe-id-must-be-a-positive", [(l10n.t("players.player-value", [index + 1]))])));
    }
    const role = player.role ?? '';
    if (!ROLES.includes(role)) throw l10n.error(() => (l10n.t("players.valuethe-role-must-be-mapper-bn", [(l10n.t("players.player-value", [index + 1]))])));
    return { name: name.trim(), id: String(id), role };
  }

  function validate(players) {
    if (!Array.isArray(players)) throw l10n.error(() => (l10n.t("players.the-json-root-must-be-an")));
    const names = new Set();
    const ids = new Set();
    return players.map((raw, index) => {
      const player = playerAt(raw, index);
      const name = player.name.toLowerCase();
      if (names.has(name) || (player.id && ids.has(player.id))) throw l10n.error(() => (l10n.t("players.player-value-has-a-duplicate-name", [index + 1])));
      names.add(name);
      if (player.id) ids.add(player.id);
      return player;
    });
  }

  function append(text, player) {
    const exists = text.split(/\r?\n/).some(row => {
      const [name, id] = row.split('|').map(part => part.trim());
      return name.toLowerCase() === player.name.toLowerCase() || (player.id && id === player.id);
    });
    return exists ? text : [text.trimEnd(), line(player)].filter(Boolean).join('\n');
  }

  function rowButton(label, action) {
    const button = document.createElement('button');
    button.className = 'btn btn--small btn--ghost';
    l10n.text(button, () => (label));
    button.addEventListener('click', action);
    return button;
  }

  class PlayerBook {
    constructor({ dialog, storage, download, actions }) {
      this.dialog = dialog;
      this.actions = actions;
      this.storage = storage;
      this.download = download;
      this.form = dialog.querySelector('form');
      this.search = dialog.querySelector('[type=search]');
      this.status = dialog.querySelector('[role=status]');
      this.bind();
    }

    bind() {
      const select = selector => this.dialog.querySelector(selector);
      const file = select('[type=file]');
      this.search.addEventListener('input', () => this.render());
      this.form.addEventListener('submit', event => {
        event.preventDefault();
        const entry = Object.fromEntries(new FormData(this.form));
        const next = this.index == null ? [...this.players, entry] : this.players.with(this.index, entry);
        this.save(next);
      });
      select('#playerCancel').onclick = () => this.edit(null);
      select('#playerImport').onclick = () => file.click();
      file.onchange = () => this.importFile(file.files[0]);
      select('#playerExport').onclick = () => this.download('players.json', JSON.stringify(this.players, null, 2), 'application/json');
      select('.dialog__close').onclick = () => this.dialog.close();
    }

    async importFile(file) {
      if (!file) return;
      this.dialog.querySelector('[type=file]').value = '';
      try {
        const players = validate(JSON.parse(await file.text()));
        if (this.players.length && !await this.actions.ask({
          title: () => (l10n.t("players.replace-saved-player-list")), action: () => (l10n.t("players.replace-list")), danger: true,
          message: () => (l10n.t("players.replace-the-current-value-players-with", [players.length, this.players.length])),
        })) return;
        this.save(players);
      } catch (error) {
        l10n.text(this.status, () => (l10n.t("library.unable-to-import-value", [error.message])));
      }
    }

    open(target) {
      const stored = this.storage.getItem(STORAGE_KEY);
      this.openedRaw = stored;
      this.players = validate(stored === null ? [] : JSON.parse(stored));
      this.target = target;
      this.search.value = '';
      l10n.text(this.status, () => (target ? l10n.t("players.click-a-player-to-add-them") : l10n.t("players.search-by-name-id-or-role")));
      this.edit(null);
      this.render();
      this.dialog.showModal();
      this.search.focus();
    }

    save(next) {
      try {
        if (this.storage.getItem(STORAGE_KEY) !== this.openedRaw) {
          throw l10n.error(() => l10n.t('cloud.players-edit-conflict'));
        }
        const players = validate(next);
        const raw = JSON.stringify(players);
        this.storage.setItem(STORAGE_KEY, raw);
        this.openedRaw = raw;
        this.players = players;
        this.search.value = '';
        this.edit(null);
        this.render();
        l10n.text(this.status, () => (l10n.t("players.saved-value-players-in-this-browser", [players.length])));
        this.saved?.();
      } catch (error) {
        l10n.text(this.status, () => (l10n.t("library.not-saved-value", [error.message])));
      }
    }

    edit(index) {
      this.index = index;
      const player = this.players[index];
      const fields = this.form.elements;
      fields.playerName.value = player?.name ?? '';
      fields.playerId.value = player?.id ?? '';
      fields.playerRole.value = player?.role ?? '';
      fields.playerCancel.hidden = !player;
      l10n.text(fields.playerSave, () => (player ? l10n.t("players.save-changes") : l10n.t("players.add-player")));
      if (player) fields.playerName.focus();
    }

    cloudChanged() {
      if (!this.dialog.open) return;
      if (this.form.elements.playerName.value) {
        l10n.text(this.status, () => l10n.t('cloud.players-edit-conflict'));
        return;
      }
      this.openedRaw = this.storage.getItem(STORAGE_KEY);
      this.players = validate(JSON.parse(this.openedRaw ?? '[]'));
      this.edit(null);
      this.render();
      l10n.text(this.status, () => l10n.t('cloud.players-updated'));
    }

    choose(player) {
      const next = append(this.target.value, player);
      if (this.target.value === next) {
        l10n.text(this.status, () => (l10n.t("players.value-is-already-in-this-field", [player.name])));
        return;
      }
      this.target.value = next;
      this.target.dispatchEvent(new Event('input', { bubbles: true }));
      l10n.text(this.status, () => (l10n.t("players.added-value", [player.name])));
    }

    async remove(player) {
      const accepted = await this.actions.ask({
        title: () => (l10n.t("players.delete-saved-player")), action: () => (l10n.t("library.delete")), danger: true,
        message: () => (l10n.t("players.delete-value-from-your-saved-players", [player.name])),
      });
      if (accepted) this.save(this.players.filter(entry => entry !== player));
    }

    row(player, index) {
      const row = document.createElement('div');
      row.className = 'library-row';
      const pick = rowButton((this.target ? '＋ ' : '') + player.name, () => this.target ? this.choose(player) : this.edit(index));
      const detail = document.createElement('span');
      l10n.text(detail, () => ([player.role, player.id && '#' + player.id].filter(Boolean).join(' · ')));
      row.append(pick, detail, rowButton(l10n.t("players.edit"), () => this.edit(index)), rowButton(l10n.t("library.delete"), () => this.remove(player)));
      return row;
    }

    render() {
      const term = this.search.value.trim().toLowerCase();
      const rows = this.players.flatMap((player, index) => {
        const match = Object.values(player).some(value => value.toLowerCase().includes(term));
        return match ? [this.row(player, index)] : [];
      });
      const empty = this.players.length ? l10n.t("players.no-matching-players") : l10n.t("players.no-players-yet-add-a-player");
      this.dialog.querySelector('#playerList').replaceChildren(...(rows.length ? rows : [empty]));
    }
  }

  PlayerBook.validate = validate;
  if (typeof module !== 'undefined') module.exports = { validate, append };
  else global.OsuPlayerBook = PlayerBook;
})(globalThis);
