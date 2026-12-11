import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterUsers } from '../../src/pages/admin/userManagementPreview.ts';
const users = [
  {
    id: 1,
    name: '管理者',
    loginId: 'admin@example.com',
    role: 'admin',
    deletedAt: null,
    isStudying: true,
    targetGrade: '1',
  },
  {
    id: 2,
    name: '学習者1',
    loginId: 'one@example.com',
    role: 'learner',
    deletedAt: null,
    isStudying: true,
    targetGrade: '1',
  },
  {
    id: 3,
    name: '学習者2',
    loginId: 'both@example.com',
    role: 'learner',
    deletedAt: null,
    isStudying: false,
    targetGrade: 'both',
  },
  {
    id: 4,
    name: '学習者3',
    loginId: 'two@example.com',
    role: 'learner',
    deletedAt: null,
    isStudying: true,
    targetGrade: '2',
  },
  {
    id: 5,
    name: '未選択',
    loginId: 'unset@example.com',
    role: 'learner',
    deletedAt: null,
    isStudying: false,
    targetGrade: null,
  },
  {
    id: 6,
    name: '旧ユーザ',
    loginId: 'unknown@example.com',
    role: 'learner',
    deletedAt: null,
  },
  {
    id: 7,
    name: '削除済み',
    loginId: 'deleted@example.com',
    role: 'learner',
    deletedAt: '2026-11-01T00:00:00Z',
    isStudying: true,
    targetGrade: '1',
  },
];
const ids = (...args) => filterUsers(users, ...args).map((user) => user.id);
test('学習状況・級・権限・検索を組み合わせ、両方受験を各級に含める', () => {
  assert.deepEqual(ids('', 'learner', false, 'all', '1'), [2, 3]);
  assert.deepEqual(ids('', 'learner', false, 'all', '2'), [3, 4]);
  assert.deepEqual(ids(' BOTH@EXAMPLE ', 'learner', false, 'no', '1'), [3]);
  assert.deepEqual(ids('', 'learner', false, 'yes', '1'), [2]);
  assert.deepEqual(ids('', 'admin', false, 'yes', '1'), [1]);
  assert.deepEqual(ids('', 'learner', false, 'all', 'both'), [3]);
});
test('未取得を未選択・学習中ではないと誤判定せず、削除済みを分離する', () => {
  assert.deepEqual(ids('', 'learner', false, 'all', 'unset'), [5]);
  assert.deepEqual(ids('', 'learner', false, 'no', 'all'), [3, 5]);
  assert.deepEqual(ids('', 'learner', true, 'yes', '1'), [7]);
  assert.deepEqual(ids('該当なし', 'all'), []);
});
