import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  canSelectStudyUser,
  selectedStudyUsers,
  applyStudySelection,
} from '../../src/pages/admin/bulkUserStudyStatus.ts';
const user = (id, extra = {}) => ({
  id,
  name: `学習者${id}`,
  loginId: `user${id}@example.com`,
  role: 'learner',
  deletedAt: null,
  isStudying: false,
  version: id,
  ...extra,
});
test('選択はIDで保持し、管理者・削除済み・状態未取得・実APIのversion未取得を除外する', () => {
  const users = [
    user(1),
    user(2, { role: 'admin' }),
    user(3, { deletedAt: '2026-11-02T00:00:00Z' }),
    user(4, { isStudying: undefined }),
    user(5, { version: undefined }),
  ];
  assert.deepEqual(
    selectedStudyUsers(users, [1, 1, 2, 3, 4, 5, 99], true).map((u) => u.id),
    [1],
  );
  assert.equal(canSelectStudyUser(users[4], false), true);
  assert.deepEqual(
    selectedStudyUsers(users, [5, 1], false).map((u) => u.id),
    [1, 5],
  );
});
test('既存APIへ表示時のversionと明示した状態を送り、同じ状態の人は変更しない', async () => {
  const calls = [],
    updated = [];
  const result = await applyStudySelection(
    [user(1), user(2, { isStudying: true })],
    true,
    async (u, next) => {
      calls.push({ id: u.id, version: u.version, next });
      return { ...u, isStudying: next, version: u.version + 1 };
    },
    (u) => updated.push(u),
  );
  assert.deepEqual(calls, [{ id: 1, version: 1, next: true }]);
  assert.deepEqual(result, {
    completed: [1, 2],
    changed: 1,
    unchanged: 1,
    failures: [],
  });
  assert.equal(updated[0].version, 2);
});
test('途中の競合・通信失敗を成功扱いにせず、成功分だけ選択解除できる', async () => {
  const updated = [];
  const result = await applyStudySelection(
    [user(1), user(2), user(3)],
    true,
    async (u, next) => {
      if (u.id === 2) throw new Error('更新が競合しました');
      return { ...u, isStudying: next };
    },
    (u) => updated.push(u.id),
  );
  assert.deepEqual(updated, [1, 3]);
  assert.deepEqual(result.completed, [1, 3]);
  assert.deepEqual(result.failures, [
    { id: 2, name: '学習者2', message: '更新が競合しました' },
  ]);
});
test('学習中から外す更新も反転ではなくfalseを送信する', async () => {
  let value;
  const result = await applyStudySelection(
    [user(1, { isStudying: true })],
    false,
    async (u, next) => {
      value = next;
      return { ...u, isStudying: next };
    },
    () => {},
  );
  assert.equal(value, false);
  assert.equal(result.changed, 1);
});
test('認証・権限エラーでは残りを送信せず、未完了として保持する', async () => {
  for (const status of [401, 403]) {
    const calls = [];
    const result = await applyStudySelection(
      [user(1), user(2), user(3)],
      true,
      async (u) => {
        calls.push(u.id);
        throw Object.assign(new Error('認証エラー'), { status });
      },
      () => assert.fail('更新してはいけない'),
    );
    assert.deepEqual(calls, [1]);
    assert.deepEqual(result.completed, []);
    assert.equal(result.failures.length, 3);
  }
});
