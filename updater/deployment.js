'use strict';

const { join, relative, isAbsolute } = require('node:path');
const { OWNER_ONLY_DIRECTORY } = require('./config');
const { extractRuntime, verifyRuntime, walk } = require('./runtime-files');
const { verifyWorkers, verifyLifecycle } = require('./health');
const PUBLIC_DIRECTORY_MODE = 0o755;
const PUBLIC_FILE_MODE = 0o644;

async function allowPublicRead(directory, fs) {
  await fs.chmod(directory, PUBLIC_DIRECTORY_MODE);
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await allowPublicRead(path, fs);
    else await fs.chmod(path, PUBLIC_FILE_MODE);
  }
}

async function publishAssets({ config, target, manifest, fs, checksum, jobId }) {
  const prefix = 'public-assets/assets/' + target.revision + '/';
  const destination = join(config.assetsDirectory, target.revision);
  const existing = await existingDirectory(destination, fs);
  if (existing) {
    await verifyPublishedAssets({ destination, manifest, prefix, fs, checksum });
    return;
  }
  const staging = join(config.assetsDirectory, '.pending-' + jobId);
  await fs.mkdir(config.assetsDirectory, { recursive: true });
  await fs.cp(join(target.directory, 'public-assets/assets', target.revision), staging, { recursive: true, errorOnExist: true, force: false });
  await allowPublicRead(staging, fs);
  await fs.rename(staging, destination);
}

async function existingDirectory(directory, fs) {
  try {
    const existing = await fs.lstat(directory);
    if (!existing.isDirectory() || existing.isSymbolicLink()) throw new Error('Existing asset destination is not a normal directory.');
    return true;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return false;
  }
}

async function verifyPublishedAssets({ destination, manifest, prefix, fs, checksum }) {
  const expected = Object.entries(manifest.files).filter(([file]) => file.startsWith(prefix));
  const files = await walk(destination, { fs });
  if (files.length !== expected.length) throw new Error('Published assets contain missing or unlisted files.');
  for (const [file, hash] of expected) {
    if (await checksum(join(destination, file.slice(prefix.length))) !== hash) throw new Error('Previously published assets differ from the target release.');
  }
}

async function prepare({ config, job, fs, tar, github, checksum, pipeline, createWriteStream, manager, stage }) {
  await stage('downloading');
  const directory = join(config.releasesDirectory, job.id);
  await fs.mkdir(directory, { recursive: false, mode: OWNER_ONLY_DIRECTORY });
  const archive = join(directory, 'download.tar.gz');
  const response = await github.download(job.release.archive);
  await pipeline(response.body, createWriteStream(archive, { flags: 'wx' }));
  const metadata = await fs.stat(archive);
  if (metadata.size !== job.release.archive.size || await checksum(archive) !== job.release.archive.sha256) throw new Error('Runtime archive size or checksum mismatch.');
  await stage('verifying');
  const runtime = join(directory, 'runtime');
  await fs.mkdir(runtime);
  await extractRuntime({ archive, directory: runtime, tar });
  const manifest = await verifyRuntime({ directory: runtime, revision: job.release.revision,
    sourceRepository: config.sourceRepository, fs, checksum });
  if (job.release.changelog && manifest.files['js/changelog-data.js'] !== job.release.changelog.sha256) {
    throw new Error('Runtime changelog does not match the reviewed release snapshot.');
  }
  await stage('installing');
  await manager.install(runtime);
  return { target: { directory: runtime, revision: job.release.revision, version: job.release.version, sourceUrl: job.release.sourceUrl }, manifest };
}

function rollbackDirectory(value, root) {
  const path = relative(root, value);
  if (!path || path.startsWith('..') || isAbsolute(path)) throw new Error('Rollback directory must be inside the configured releases directory.');
}

async function deploy({ config, job, stage, dependencies }) {
  const { fs, checksum, manager, request, clock, wait } = dependencies;
  const before = await manager.inventory(job.action === 'rollback' ? undefined : job.before.directory);
  const prepared = job.action === 'install'
    ? await prepare({ config, job, stage, ...dependencies })
    : { target: job.rollbackTarget, manifest: null };
  const target = prepared.target;
  rollbackDirectory(target.directory, config.releasesDirectory);
  const manifest = prepared.manifest ?? await verifyRuntime({ directory: target.directory, revision: target.revision,
    sourceRepository: config.sourceRepository, fs, checksum, installed: true });
  await stage('publishing', { target });
  await publishAssets({ config, target, manifest, fs, checksum, jobId: job.id });
  await stage('switching', { target, switchStarted: true });
  await manager.reload(target);
  await stage('health');
  const workers = await verifyWorkers({ config, target, inventory: manager.inventory, request, clock, wait });
  await verifyLifecycle({ before, after: workers, target, config, fs, startedAt: job.startedAt });
  await stage('saving');
  await manager.save();
  return { target, workers: workers.map(worker => worker.pid) };
}

module.exports = { deploy };
