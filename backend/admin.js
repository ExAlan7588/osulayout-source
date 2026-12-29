'use strict';

const { HttpError, HTTP } = require('./errors');
const { json, requireMethod, requireEmptyBody, TOKEN_PATTERN } = require('./http');
const ACTIONS = Object.freeze({
  '/api/admin/changelog': { method: 'POST', action: 'changelog' },
  '/api/admin/updates': { method: 'GET', action: 'status' },
  '/api/admin/updates/check': { method: 'POST', action: 'check' },
  '/api/admin/updates/review': { method: 'POST', action: 'review' },
  '/api/admin/updates/changelog': { method: 'POST', action: 'merge' },
  '/api/admin/updates/install': { method: 'POST', action: 'install' },
  '/api/admin/updates/rollback': { method: 'POST', action: 'rollback' },
});

function requireMutation({ context, session, config, digest }) {
  const token = context.request.headers['x-csrf-token'];
  if (context.request.headers.origin !== config.origin ||
      !TOKEN_PATTERN.test(token ?? '') || digest(token) !== digest(session.value.csrf)) {
    throw new HttpError(HTTP.FORBIDDEN, '系統操作驗證失敗，請重新整理後再試。', { code: 'admin_csrf_failed' });
  }
}

function updateSelection({ action, request }) {
  const selection = request.headers['x-update-selection'];
  if (['install', 'review', 'merge'].includes(action) && !/^[a-f0-9]{64}$/.test(selection ?? '')) {
    throw new HttpError(HTTP.BAD_REQUEST, '請先檢查並選擇更新版本。', { code: 'invalid_update_selection' });
  }
  if (action === 'rollback' && !/^[a-f0-9]{40}$/.test(selection ?? '')) {
    throw new HttpError(HTTP.BAD_REQUEST, '請先確認要回復的版本。', { code: 'invalid_rollback_selection' });
  }
  return selection;
}

function createChangelogActions({ changelog, sessions, control }) {
  return async ({ context, session, action }) => {
    const value = action === 'review' ? null : await changelog.readSubmission(context.request);
    if (action === 'review') requireEmptyBody(context.request);
    let release;
    if (action !== 'changelog') {
      const selection = updateSelection({ action, request: context.request });
      release = await control({ action: 'review', selection, userId: session.value.user.id });
    }
    await sessions.recheck(session);
    if (action === 'review') return { release, current: await changelog.current() };
    context.trace.record({ operation: action === 'merge' ? 'changelog_merge' : 'changelog_publish' });
    return action === 'merge' ? changelog.merge(value, release.changelog.entries) : changelog.publish(value);
  };
}

function createAdmin({ config, sessions, digest, control, revision, changelog, operations }) {
  const allowed = user => user.id === config.adminUserId;
  const changelogAction = createChangelogActions({ changelog, sessions, control });
  const route = async context => {
    const session = await sessions.requireSession(context.request);
    context.trace.record({ userId: session.value.user.id, operation: 'admin_update' });
    if (!allowed(session.value.user)) {
      throw new HttpError(HTTP.FORBIDDEN, '此帳號沒有系統管理權限。', { code: 'admin_required' });
    }
    if (operations.handles(context.url.pathname)) {
      if (context.request.method === 'POST') requireMutation({ context, session, config, digest });
      return operations.route(context);
    }
    const command = ACTIONS[context.url.pathname];
    if (!command || context.url.search) throw new HttpError(HTTP.NOT_FOUND, '找不到系統操作。', { code: 'admin_route_not_found' });
    requireMethod(context.request, command.method);
    if (command.method === 'POST') requireMutation({ context, session, config, digest });
    if (['changelog', 'review', 'merge'].includes(command.action)) {
      const value = await changelogAction({ context, session, action: command.action });
      return json(context.response, HTTP.OK, value);
    }
    requireEmptyBody(context.request);
    const selection = updateSelection({ action: command.action, request: context.request });
    const value = await control({ action: command.action, selection, userId: session.value.user.id });
    await sessions.recheck(session);
    return json(context.response, HTTP.OK, { ...value, servingRevision: revision });
  };
  return Object.freeze({ allowed, route });
}

module.exports = { createAdmin };
