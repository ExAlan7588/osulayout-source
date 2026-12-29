'use strict';

const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { createHash } = require('node:crypto');
const { resolve, join } = require('node:path');
const tar = require('tar');
const { verifyRuntime, walk } = require('../updater/runtime-files');
const { SCHEMA, ARCHIVE_NAME, DESCRIPTOR_NAME, sourceUrl, repositorySetting } = require('../updater/config');
const changelogModel = require('../js/changelog-model');

async function changelogSnapshot(directory) {
  const path = join(directory, 'js', 'changelog-data.js');
  return { sha256: await checksum(path), entries: changelogModel.entries(require(path)) };
}

async function checksum(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function main() {
  const [input, output, version, publicSourceUrl] = process.argv.slice(2);
  if (!input || !output || !version?.trim() || !publicSourceUrl) {
    throw new Error('Usage: node scripts/build-update.js RUNTIME_DIRECTORY NEW_OUTPUT_DIRECTORY RELEASE_TAG PUBLIC_SOURCE_COMMIT_URL');
  }
  const sourceRepository = repositorySetting(process.env, 'UPDATER_SOURCE_REPOSITORY');
  const verifiedSourceUrl = sourceUrl(publicSourceUrl, sourceRepository);
  const directory = resolve(input);
  const destination = resolve(output);
  const release = JSON.parse(await fs.readFile(join(directory, 'release.json'), 'utf8'));
  await verifyRuntime({ directory, revision: release.revision, sourceRepository, fs, checksum });
  await fs.mkdir(destination, { recursive: false });
  const archive = join(destination, ARCHIVE_NAME);
  const files = await walk(directory, { fs });
  await tar.create({ file: archive, cwd: directory, gzip: true, portable: true, strict: true }, files.sort());
  const metadata = await fs.stat(archive);
  const descriptor = { schema: SCHEMA, version, revision: release.revision, sourceUrl: verifiedSourceUrl,
    changelog: await changelogSnapshot(directory),
    runtime: { name: ARCHIVE_NAME, size: metadata.size, sha256: await checksum(archive) } };
  await fs.writeFile(join(destination, DESCRIPTOR_NAME), JSON.stringify(descriptor, null, 2) + String.fromCharCode(10), { flag: 'wx' });
  console.log(JSON.stringify({ directory: destination, version, revision: release.revision,
    assets: [ARCHIVE_NAME, DESCRIPTOR_NAME] }));
}

if (require.main === module) main().catch(error => { console.error(error.stack); process.exitCode = 1; });
