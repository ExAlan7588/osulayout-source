'use strict';

const COMMON_FILES = Object.freeze([
  'index.html', 'beatmark.svg', 'guest-avatar.png', 'public-server.js',
  'release.json', 'package.json', 'package-lock.json', 'LICENSE',
  'THIRD_PARTY_NOTICES.md', 'backend', 'css', 'js',
]);
const SOURCE_FILES = Object.freeze([
  ...COMMON_FILES, '.env.example', '.gitignore', 'README.md', 'README.en.md', 'server.js', 'players.example.json',
  '啟動編輯器.cmd', 'licenses', 'tests', 'scripts', 'deploy',
  'docs/README.md', 'docs/AUTH_PLAN.md', 'docs/CHANGELOG.md', 'docs/PUBLIC_DEPLOYMENT.md',
  'docs/RELEASE_CHECKLIST.md', 'docs/RELEASE_CONTENTS.md',
]);
const EASTER_EGG_FILES = Object.freeze(['Ciallo.ogg', 'Meguru Ciallo.ogg']);
const RUNTIME_FILES = Object.freeze([...COMMON_FILES, ...EASTER_EGG_FILES]);
const RUNTIME_EXCLUDED = new Set(['js/local-access.js']);
const PUBLIC_REPOSITORY = 'https://github.com/ExAlan7588/osulayout-source';

function includedFiles(kind) {
  if (kind === 'source') return SOURCE_FILES;
  if (kind === 'runtime') return RUNTIME_FILES;
  throw new Error('封裝類型必須是 source 或 runtime。');
}

module.exports = { includedFiles, EASTER_EGG_FILES, PUBLIC_REPOSITORY, RUNTIME_EXCLUDED };
