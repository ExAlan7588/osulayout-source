'use strict';

const { HttpError, HTTP } = require('./errors');
const model = require('../js/changelog-model');
const { pairEntries } = require('../js/changelog-merge');

function mergeSubmission({ value, current, incoming }) {
  try {
    if (!value || Object.keys(value).sort().join(',') !== 'entries,revision') {
      throw new TypeError('合併只接受 revision 與 entries。');
    }
    const result = model.document(value);
    const rows = pairEntries({ current: current.entries, incoming });
    const ids = new Set(result.entries.map(entry => entry.id));
    if (ids.size !== rows.length || rows.some(row => !ids.has(row.key))) {
      throw new TypeError('合併需保留網站及更新包的每筆紀錄，請重新比對。');
    }
    return result;
  } catch (error) {
    if (!(error instanceof TypeError)) throw error;
    throw new HttpError(HTTP.BAD_REQUEST, error.message, { code: 'invalid_changelog_merge' });
  }
}

module.exports = { mergeSubmission };
