'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const fs = require('node:fs/promises');
const { join } = require('node:path');
const model = require('../js/changelog-model');
const execute = promisify(execFile);
const RUNTIME = ['public-server.js', 'package.json', 'index.html', 'backend', 'js', 'css', 'beatmark.svg', 'beatmark.png', 'guest-avatar.png'];

// Never pass the website's environment, OAuth credentials or a shell to git.
async function git(cwd, ...args) {
  const { stdout } = await execute('/usr/bin/git', ['-c', 'core.hooksPath=/dev/null', ...args], {
    cwd, timeout: 30000, maxBuffer: 8 * 1024 * 1024,
    env: { PATH: '/usr/bin:/bin', HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'https' },
  });
  return stdout;
}

function changelog(source) {
  // The local HTML edition also loads this file directly. Only read its JSON literal, never run candidate code.
  const start = source.indexOf('const entries = Object.freeze(');
  const end = source.indexOf('].map(entry => Object.freeze(entry))', start);
  if (start < 0 || end < 0) throw new Error('無法讀取候選版本的更新紀錄。');
  return model.entries(JSON.parse(source.slice(source.indexOf('[', start), end + 1)));
}

// Only identical files may reuse a published revision, including after a rollback.
async function publish(staging, destination) {
  try { await fs.rename(staging, destination); } catch (error) {
    if (error.code !== 'ENOTEMPTY' && error.code !== 'EEXIST') throw error;
    const list = async directory => (await fs.readdir(directory, { recursive: true })).sort();
    const files = await list(staging);
    if (JSON.stringify(files) !== JSON.stringify(await list(destination))) {
      throw new Error('既有版本的檔案清單與原始碼不同。');
    }
    for (const file of files) {
      const source = join(staging, file);
      const target = join(destination, file);
      const info = await fs.lstat(target);
      if (info.isDirectory() && (await fs.stat(source)).isDirectory()) continue;
      if (!info.isFile() || !(await fs.readFile(source)).equals(await fs.readFile(target))) {
        throw new Error('既有版本的檔案與原始碼不同。');
      }
    }
  }
}

async function publishAssets(directory, assets, revision) {
  const destination = join(assets, revision);
  const staging = await fs.mkdtemp(join(assets, '.publish-'));
  try {
    for (const part of ['js', 'css']) {
      await fs.mkdir(join(staging, part));
      await fs.chmod(join(staging, part), 0o755);
    }
    const files = ['beatmark.svg', 'guest-avatar.png'];
    for (const part of ['js', 'css']) {
      for (const name of await fs.readdir(join(directory, part))) {
        if (/^[a-z-]+[.](?:js|css)$/.test(name) && name !== 'local-access.js') files.push(join(part, name));
      }
    }
    for (const file of files) {
      await fs.copyFile(join(directory, file), join(staging, file));
      await fs.chmod(join(staging, file), 0o644);
    }
    await fs.chmod(staging, 0o755);
    await publish(staging, destination);
  } finally { await fs.rm(staging, { recursive: true, force: true }); }
}

function releases({ root, repository, assets }) {
  const cache = join(root, 'source.git');
  const origin = 'https://github.com/' + repository + '.git';
  async function check(current) {
    await git(root, 'init', '--bare', '--quiet', cache);
    await git(cache, 'fetch', '--quiet', '--depth=1', '--no-tags', origin, 'refs/heads/main');
    const revision = (await git(cache, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}')).trim();
    if (!/^[0-9a-f]{40}$/.test(revision)) throw new Error('無法確認遠端版本。');
    if (current === revision) return null;
    const pkg = JSON.parse(await git(cache, 'show', revision + ':package.json'));
    if (pkg.name !== 'osu-description-editor' || typeof pkg.version !== 'string' || !pkg.version.trim() ||
        Object.keys(pkg.dependencies ?? {}).length) throw new Error('新版不符合本站的部署格式，請先檢查套件設定。');
    const notes = (await git(cache, 'log', '-1', '--format=%s', revision)).trim();
    const entries = changelog(await git(cache, 'show', revision + ':js/changelog-data.js'));
    return { revision, version: pkg.version, selection: revision, notes, changelog: { entries } };
  }

  async function prepare(revision) {
    const directory = join(root, revision);
    const tree = await git(cache, 'ls-tree', '-r', revision, '--', ...RUNTIME);
    if (tree.trim().split('\n').some(line => !/^100(?:644|755) blob /.test(line))) {
      throw new Error('執行目錄含有連結或非一般檔案。');
    }
    const staging = await fs.mkdtemp(join(root, '.prepare-'));
    try {
      await git(staging, '--git-dir=' + cache, '--work-tree=' + staging, 'restore', '--source=' + revision, '--worktree', '--', ...RUNTIME);
      await fs.rm(join(staging, 'js', 'local-access.js'));
      await fs.access(join(staging, 'backend', 'database.js'));
      await fs.access(join(staging, 'js', 'access.js'));
      await publishAssets(staging, assets, revision);
      await publish(staging, directory);
    } finally { await fs.rm(staging, { recursive: true, force: true }); }
  }
  return { check, prepare };
}

module.exports = { releases };
