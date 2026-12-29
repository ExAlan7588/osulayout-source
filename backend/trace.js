'use strict';

function createTrace() {
  let snapshot = Object.freeze({ operation: 'static', cache: 'none', userId: null });
  return Object.freeze({
    record: value => { snapshot = Object.freeze({ ...snapshot, ...value }); },
    read: () => snapshot,
  });
}

module.exports = { createTrace };
