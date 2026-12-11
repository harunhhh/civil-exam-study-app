import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sortUsers } from '../../src/pages/admin/userManagementPreview.ts';

const u = (id, name, loginId, role, targetGrade, isStudying) => ({
  id,
  name,
  loginId,
  role,
  targetGrade,
  isStudying,
  deletedAt: null,
});
const users = [
  u(1, 'さとう', 'c@x.jp', 'admin', null, false),
  u(2, 'あおき', 'b@x.jp', 'learner', '2', true),
  u(3, 'いのうえ', 'a@x.jp', 'learner', '1', false),
  u(4, 'うえだ', 'd@x.jp', 'learner', '1', true),
];
const ids = (rows) => rows.map((row) => row.id);

test('1 つ目の並び替えで並べ、同じなら 2 つ目で並べる', () => {
  assert.deepEqual(ids(sortUsers(users, ['grade', 'name'])), [3, 4, 2, 1]);
  assert.deepEqual(ids(sortUsers(users, ['studying', 'name'])), [2, 4, 3, 1]);
});

test('なし・同じキーの重複は無視し、同じ順位なら元の順を保つ', () => {
  assert.deepEqual(ids(sortUsers(users, ['studying', 'none'])), [2, 4, 1, 3]);
  assert.deepEqual(ids(sortUsers(users, ['role', 'role'])), [2, 3, 4, 1]);
  assert.deepEqual(ids(sortUsers(users, ['email', 'none'])), [3, 2, 1, 4]);
});
