'use strict';

const { HttpError, HTTP } = require('./errors');
const MODES = Object.freeze(['osu', 'taiko', 'fruits', 'mania']);
const STATUSES = Object.freeze(['graveyard', 'wip', 'pending', 'ranked', 'approved', 'qualified', 'loved']);

function invalid() {
  return new HttpError(HTTP.UPSTREAM_FAILURE, 'osu! 回傳的公開譜面資料不完整或格式不符。', { code: 'invalid_public_data' });
}

function positiveId(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function publicOwner(owner) {
  if (!positiveId(owner?.id) || typeof owner.username !== 'string') throw invalid();
  return { id: owner.id, username: owner.username };
}

function validateMap(map) {
  if (!positiveId(map?.id) || typeof map.version !== 'string' || !MODES.includes(map.mode) ||
      !Number.isFinite(map.difficulty_rating) || map.difficulty_rating < 0 || !Number.isFinite(map.cs)) throw invalid();
  if (map.owners !== undefined && !Array.isArray(map.owners)) throw invalid();
}

function publicMap(map) {
  validateMap(map);
  return {
    id: map.id, version: map.version, mode: map.mode, difficulty_rating: map.difficulty_rating, cs: map.cs,
    ...(map.owners === undefined ? {} : { owners: map.owners.map(publicOwner) }),
  };
}

function validateSet(raw, id) {
  if (!positiveId(raw?.id) || String(raw.id) !== id || !positiveId(raw.user_id)) throw invalid();
  if (raw.deleted_at !== null || !STATUSES.includes(raw.status)) {
    throw new HttpError(HTTP.NOT_FOUND, '找不到可公開提供的譜面。', { code: 'not_public' });
  }
  if (![raw.artist, raw.title, raw.creator].every(value => typeof value === 'string') || !Array.isArray(raw.beatmaps)) throw invalid();
}

function eligibleMap(map) {
  if (typeof map?.convert !== 'boolean' || !Object.hasOwn(map, 'deleted_at')) throw invalid();
  return !map.convert && map.deleted_at === null;
}

function publicBeatmapset(raw, id) {
  validateSet(raw, id);
  const maps = raw.beatmaps.filter(eligibleMap);
  const description = raw.description?.description;
  if (description !== undefined && typeof description !== 'string') throw invalid();
  return {
    id: raw.id, user_id: raw.user_id, artist: raw.artist, title: raw.title, creator: raw.creator, status: raw.status,
    beatmaps: maps.map(publicMap),
    ...(description === undefined ? {} : { description: { description } }),
  };
}

function publicDescription(set) {
  if (typeof set.description?.description !== 'string') {
    throw new HttpError(HTTP.NOT_FOUND, '這張譜面沒有可讀取的公開說明。', { code: 'description_unavailable' });
  }
  return { id: String(set.id), artist: set.artist, title: set.title, creator: set.creator, html: set.description.description };
}

module.exports = { publicBeatmapset, publicDescription };
