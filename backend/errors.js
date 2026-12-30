'use strict';

const HTTP = Object.freeze({
  OK: 200, REDIRECT: 303, BAD_REQUEST: 400, UNAUTHORIZED: 401, FORBIDDEN: 403,
  NOT_FOUND: 404, METHOD_NOT_ALLOWED: 405, CONFLICT: 409, TOO_MANY_REQUESTS: 429,
  UPSTREAM_FAILURE: 502, UNAVAILABLE: 503,
});

class HttpError extends Error {
  constructor(status, message, details = {}) {
    super(message, { cause: details.cause });
    this.name = 'HttpError';
    this.status = status;
    this.code = details.code ?? 'request_failed';
    this.retryAfter = details.retryAfter;
    this.userId = details.userId;
    this.restriction = details.restriction;
  }
}

module.exports = { HttpError, HTTP };
