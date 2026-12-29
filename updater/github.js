'use strict';

const { sourceUrl, REVISION, SHA256, SCHEMA, DESCRIPTOR_NAME, ARCHIVE_NAME } = require('./config');
const changelogModel = require('../js/changelog-model');
const API_ORIGIN = 'https://api.github.com';
const API_VERSION = '2022-11-28';
const HTTP_NOT_FOUND = 404;

function assetNamed(release, name) {
  const matches = release.assets.filter(asset => asset.name === name);
  if (matches.length !== 1) throw new Error('Release must contain exactly one ' + name + '.');
  const asset = matches[0];
  if (!Number.isSafeInteger(asset.id) || asset.id <= 0 || asset.state !== 'uploaded' ||
      !Number.isSafeInteger(asset.size) || asset.size <= 0 || !/^sha256:[a-f0-9]{64}$/.test(asset.digest ?? '')) {
    throw new Error('Invalid or unverifiable GitHub asset: ' + name);
  }
  return Object.freeze({ id: asset.id, name, size: asset.size, sha256: asset.digest.slice('sha256:'.length) });
}

function validateDescriptor(value, { release, archive, config }) {
  if (value?.schema !== SCHEMA || value.version !== release.tag_name || !REVISION.test(value.revision ?? '') ||
      value.runtime?.name !== ARCHIVE_NAME || value.runtime.sha256 !== archive.sha256 || value.runtime.size !== archive.size) {
    throw new Error('Release descriptor does not match its GitHub release and runtime asset.');
  }
  sourceUrl(value.sourceUrl, config.sourceRepository);
  validateChangelog(value);
  return value;
}

function validateChangelog(descriptor) {
  if (!Object.hasOwn(descriptor, 'changelog')) return;
  const snapshot = descriptor.changelog;
  if (!SHA256.test(snapshot?.sha256 ?? '')) throw new Error('Invalid changelog snapshot checksum.');
  changelogModel.entries(snapshot.entries);
}

function validateRelease(release) {
  const published = Number.isSafeInteger(release?.id) && release.id > 0 && release.draft === false && release.prerelease === false;
  if (!published) throw new Error('GitHub did not return a published stable release.');
  validateReleaseFields(release);
}

function validateReleaseFields(release) {
  if (typeof release.tag_name !== 'string' || !release.tag_name.trim() || !Array.isArray(release.assets)) throw new Error('Invalid GitHub release metadata.');
  if (typeof release.body !== 'string' && release.body !== null) throw new Error('Invalid GitHub release notes.');
}

async function verifyPublicSource({ descriptor, config, fetchPage }) {
  const revision = new URL(descriptor.sourceUrl).pathname.split('/').at(-1);
  const response = await fetchPage(API_ORIGIN + '/repos/' + config.sourceRepository + '/commits/' + revision, {
    headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': API_VERSION, 'User-Agent': 'osulayout-updater' },
    signal: AbortSignal.timeout(config.requestTimeoutMs),
  });
  if (!response.ok || (await response.json()).sha !== revision) throw new Error('The matching public source commit is not available.');
}

async function readRelease({ request, describe, id }) {
  const response = await request('/releases/' + id);
  if (id === 'latest' && response.status === HTTP_NOT_FOUND) {
    const repository = await request('');
    if (!repository.ok) throw new Error('GitHub repository access failed (HTTP ' + repository.status + '); verify repository and token permissions.');
    return null;
  }
  if (!response.ok) throw new Error('GitHub release lookup failed (HTTP ' + response.status + ').');
  return describe(await response.json());
}

function createGitHub({ config, fetchPage, digest }) {
  const base = API_ORIGIN + '/repos/' + config.repository;
  const request = async (path, accept = 'application/vnd.github+json') => {
    const response = await fetchPage(base + path, {
      headers: { Accept: accept, 'X-GitHub-Api-Version': API_VERSION, 'User-Agent': 'osulayout-updater',
        ...(config.token ? { Authorization: 'Bearer ' + config.token } : {}) },
      signal: AbortSignal.timeout(config.requestTimeoutMs), redirect: 'follow',
    });
    return response;
  };
  const download = async asset => {
    const response = await request('/releases/assets/' + asset.id, 'application/octet-stream');
    if (!response.ok) throw new Error('GitHub asset download failed (HTTP ' + response.status + ').');
    return response;
  };
  const describe = async release => {
    validateRelease(release);
    const archive = assetNamed(release, ARCHIVE_NAME);
    const descriptorAsset = assetNamed(release, DESCRIPTOR_NAME);
    const bytes = Buffer.from(await (await download(descriptorAsset)).arrayBuffer());
    if (bytes.length !== descriptorAsset.size || digest(bytes) !== descriptorAsset.sha256) throw new Error('Release descriptor checksum mismatch.');
    const descriptor = validateDescriptor(JSON.parse(bytes.toString('utf8')), { release, archive, config });
    await verifyPublicSource({ descriptor, config, fetchPage });
    const identity = JSON.stringify({ releaseId: release.id, descriptorAsset, archive, descriptor });
    return Object.freeze({
      releaseId: release.id, version: descriptor.version, revision: descriptor.revision, sourceUrl: descriptor.sourceUrl,
      notes: release.body ?? '', publishedAt: release.published_at, archive,
      changelog: descriptor.changelog ?? null,
      selection: digest(identity), url: 'https://github.com/' + config.repository + '/releases/tag/' + encodeURIComponent(release.tag_name),
    });
  };
  const release = id => readRelease({ request, describe, id });
  return Object.freeze({ latest: () => release('latest'), release, download });
}

module.exports = { createGitHub, validateDescriptor };
