'use strict';

const input = require('./admin-input');
const { HttpError, HTTP } = require('./errors');

async function accountSessions({ storage, userId, clock }) {
  const result = [];
  const generation = await storage.read('account-generation:' + userId);
  for (const name of await storage.keys('session:*')) {
    const value = await storage.read(name);
    if (value?.user.id !== userId || value.absoluteAt <= clock() || value.idleAt <= clock()) continue;
    if ((value.generation ?? null) !== generation) continue;
    result.push({ username: value.user.username, expiresAt: value.absoluteAt, idleExpiresAt: value.idleAt });
  }
  return result;
}

function createAccountAdmin({ storage, policy, config, clock, random }) {
  const inspect = async userId => ({ userId, restriction: await policy.restriction(userId),
    sessions: await accountSessions({ storage, userId, clock }) });
  const list = async () => {
    const result = [];
    for (const name of await storage.keys('blocked:*')) {
      const userId = input.positive(name.slice('blocked:'.length));
      const restriction = await policy.restriction(userId);
      if (restriction) result.push({ userId, ...restriction });
    }
    return { accounts: result };
  };
  const change = async ({ value, actorId, trace }) => {
    input.object(value);
    const userId = input.positive(value.userId);
    const action = value.action;
    if (!['block', 'unblock', 'revoke'].includes(action)) throw input.invalid('無效的帳號管理操作。');
    if (userId === config.adminUserId) throw input.invalid('不能封鎖或撤銷系統管理員的登入。');
    trace.record({ operation: 'admin_account_' + action, targetUserId: userId });
    if (action === 'revoke') {
      await storage.set('account-generation:' + userId, random());
      return inspect(userId);
    }
    const previous = await storage.raw('blocked:' + userId);
    const existing = previous === null ? null : await policy.restriction(userId);
    const next = action === 'unblock' ? null : { reason: input.text(value.reason, '封鎖原因'),
      actorId, blockedAt: existing?.blockedAt ?? clock(), updatedAt: clock() };
    if (!await storage.block({ userId, previous, value: next })) {
      throw new HttpError(HTTP.CONFLICT, '帳號限制已由其他頁面變更，請重新查詢。', { code: 'account_change_conflict' });
    }
    return inspect(userId);
  };
  return Object.freeze({ inspect, list, change });
}

module.exports = { createAccountAdmin };
