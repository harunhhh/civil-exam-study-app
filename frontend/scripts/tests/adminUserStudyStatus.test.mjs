import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  targetGradeLabel,
  studyingLabel,
  prioritizeStudyingUsers,
  filterUsers,
} from '../../src/pages/admin/userManagementPreview.ts';
test('all grade states have distinct labels including absent API data', () => {
  assert.deepEqual([null, '1', '2', 'both', undefined].map(targetGradeLabel), [
    '未選択',
    '1級',
    '2級',
    '1級・2級の両方',
    '未取得',
  ]);
});
test('false is not replaced by a default and missing data is not reported as not studying', () => {
  assert.deepEqual([true, false, undefined].map(studyingLabel), [
    '学習中',
    '学習中ではない',
    '未取得',
  ]);
});

test('studying learners from later pages appear first without changing peer order or source data', () => {
  const users = Array.from({ length: 24 }, (_, index) => ({
    id: index + 1,
    name: `User ${index + 1}`,
    loginId: `user${index + 1}@example.com`,
    role: index === 0 ? 'admin' : 'learner',
    deletedAt: null,
    isStudying: index === 0 || index >= 20,
  }));
  const original = users.map((u) => u.id);
  const ordered = prioritizeStudyingUsers(users);
  assert.deepEqual(
    ordered.slice(0, 4).map((u) => u.id),
    [21, 22, 23, 24],
  );
  assert.deepEqual(
    ordered.slice(4).map((u) => u.id),
    original.slice(0, 20),
  );
  assert.deepEqual(
    users.map((u) => u.id),
    original,
  );
});
test('search and role filters are retained when prioritizing active learners', () => {
  const users = [
    {
      id: 1,
      name: '対象 管理者',
      loginId: 'a@example.com',
      role: 'admin',
      deletedAt: null,
      isStudying: true,
    },
    {
      id: 2,
      name: '対象 A',
      loginId: 'b@example.com',
      role: 'learner',
      deletedAt: null,
      isStudying: false,
    },
    {
      id: 3,
      name: '対象 B',
      loginId: 'c@example.com',
      role: 'learner',
      deletedAt: null,
      isStudying: true,
    },
    {
      id: 4,
      name: '対象 削除済み',
      loginId: 'd@example.com',
      role: 'learner',
      deletedAt: '2026-10-27',
      isStudying: true,
    },
  ];
  assert.deepEqual(
    prioritizeStudyingUsers(filterUsers(users, '対象', 'learner')).map(
      (u) => u.id,
    ),
    [3, 2],
  );
  assert.deepEqual(
    filterUsers(users, '対象', 'all', true).map((u) => u.id),
    [4],
  );
});
