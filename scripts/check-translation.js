'use strict';

const { readFile } = require('node:fs/promises');
const source = require('../js/locale-zh-hant');
const { analyze } = require('../js/translation-catalog');

async function main() {
  const [file] = process.argv.slice(2);
  if (!file) throw new Error('Usage: node scripts/check-translation.js TRANSLATION.json');
  const catalog = JSON.parse(await readFile(file, 'utf8'));
  const report = analyze({ source, catalog });
  console.log(JSON.stringify({ file, ...report }, null, 2));
  if (report.missing.length || report.invalid.length || report.extra.length) process.exitCode = 1;
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
