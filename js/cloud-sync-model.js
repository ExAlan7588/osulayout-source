(function (global) {
  'use strict';

  const templateFields = typeof module !== 'undefined' ? require('./template-fields') : globalThis.OsuTemplateFields;

  const GROUPS = Object.freeze(['drafts', 'templates', 'players']);
  const BLOCK_TYPES = Object.freeze(['text', 'image', 'link', 'bn', 'mods', 'difficulty', 'divider', 'notice', 'raw', 'panel', 'resources']);
  const SCHEMA = 1;
  const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const identifier = value => typeof value === 'string' && value.length > 0;
  const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

  function validBlock(value) {
    return object(value) && BLOCK_TYPES.includes(value.type) && typeof value.value === 'string';
  }

  function validEntry(value) {
    return object(value) && typeof value.name === 'string' && typeof value.text === 'string' &&
      (value.blocks === null || Array.isArray(value.blocks) && value.blocks.every(validBlock)) &&
      (value.panel == null || object(value.panel)) && templateFields.validFields(value.fields);
  }

  function validatePlayers(players) {
    if (!Array.isArray(players)) throw new Error('Invalid cloud player list.');
    const names = new Set();
    const ids = new Set();
    for (const player of players) {
      if (!validPlayer(player)) throw new Error('Invalid cloud player.');
      const name = player.name.toLowerCase();
      if (names.has(name) || player.id && ids.has(player.id)) throw new Error('Duplicate cloud player.');
      names.add(name);
      if (player.id) ids.add(player.id);
    }
    return players;
  }

  function validPlayer(player) {
    if (!object(player) || !identifier(player.name)) return false;
    const nameValid = player.name.trim() === player.name && !/[|\r\n]/.test(player.name);
    const idValid = typeof player.id === 'string' && (player.id === '' || /^[1-9]\d*$/.test(player.id));
    return nameValid && idValid && ['', 'Mapper', 'BN', 'Mods'].includes(player.role);
  }

  function validMetadata(record) {
    return object(record) && GROUPS.includes(record.group) && identifier(record.id) && identifier(record.version) &&
      Number.isFinite(record.createdAt) && Array.isArray(record.parents) && record.parents.every(identifier);
  }

  function validLibraryValue(record) {
    if (!validEntry(record.value)) return false;
    return record.group !== 'drafts' || Array.isArray(record.value.history) && record.value.history.every(validEntry);
  }

  function validateRecord(record) {
    if (!validMetadata(record)) throw new Error('Invalid cloud record.');
    if (record.parents.includes(record.version)) throw new Error('Cloud revision cannot replace itself.');
    if (record.group === 'players') { validatePlayers(record.value); return record; }
    if (!validLibraryValue(record)) {
      throw new Error('Invalid cloud draft or template.');
    }
    return record;
  }

  function validateSnapshot(value) {
    if (!object(value) || value.schema !== SCHEMA || !Array.isArray(value.records)) throw new Error('Invalid cloud snapshot.');
    const versions = new Set();
    for (const record of value.records) {
      validateRecord(record);
      if (versions.has(record.version)) throw new Error('Duplicate cloud revision.');
      versions.add(record.version);
    }
    return value;
  }

  function validateEnvelope(value) {
    if (!object(value) || value.revision !== null && !identifier(value.revision) ||
        value.updatedAt !== null && !Number.isFinite(value.updatedAt) ||
        value.cleared !== undefined && typeof value.cleared !== 'boolean') throw new Error('Invalid cloud response.');
    validateSnapshot(value.snapshot);
    return value;
  }

  function validateBaseline(value) {
    if (!object(value) || !Array.isArray(value.versions) || !value.versions.every(identifier)) {
      throw new Error('Invalid cloud sync baseline.');
    }
    return value;
  }

  function baselineOf(envelope) {
    return { revision: envelope.revision, updatedAt: envelope.updatedAt, versions: envelope.snapshot.records.map(record => record.version) };
  }

  function mergeSnapshots({ baseVersions, local, remote }) {
    validateBaseline({ versions: baseVersions });
    [local, remote].forEach(validateSnapshot);
    const previous = new Set(baseVersions);
    const localVersions = new Set(local.records.map(record => record.version));
    const remoteVersions = new Set(remote.records.map(record => record.version));
    const merged = new Map();
    // A deletion removes only versions seen in the common baseline, preserving concurrent edits.
    for (const record of [...local.records, ...remote.records]) {
      if (previous.has(record.version) && (!localVersions.has(record.version) || !remoteVersions.has(record.version))) continue;
      const existing = merged.get(record.version);
      if (existing && !same(existing, record)) throw new Error('Cloud revision content changed.');
      merged.set(record.version, record);
    }
    const records = [...merged.values()];
    const replaced = new Set(records.flatMap(record => record.parents));
    return { schema: SCHEMA, records: records.filter(record => !replaced.has(record.version))
      .sort((left, right) => left.version.localeCompare(right.version)) };
  }

  function playerVariants(snapshot) {
    const records = snapshot.records.filter(record => record.group === 'players');
    return [...new Map(records.map(record => [JSON.stringify(record.value), record])).values()];
  }

  const api = Object.freeze({ SCHEMA, same, validateRecord, validatePlayers, validateSnapshot, validateEnvelope, validateBaseline, baselineOf, mergeSnapshots,
    playerVariants, empty: () => ({ schema: SCHEMA, records: [] }) });
  if (typeof module !== 'undefined') module.exports = api;
  else global.OsuCloudSyncModel = api;
})(globalThis);
