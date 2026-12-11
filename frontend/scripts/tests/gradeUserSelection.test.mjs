import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describeGradeSelection,
  filterGradeUsers,
  selectShownGradeUsers,
  toggleGradeUser,
} from '../../src/pages/admin/gradeUserSelection.ts';

const users = [
  { id: 1, name: '学習 一郎', loginId: 'ichiro@example.com', role: 'learner' },
  { id: 2, name: '学習 二郎', loginId: 'jiro@example.com', role: 'learner' },
  { id: 3, name: '管理 花子', loginId: 'hanako@example.com', role: 'admin' },
  { id: 4, name: '学習 四郎', loginId: 'shiro@example.com', role: 'learner' },
];

test('絞り込みが空なら全員、文字があれば氏名・メールの一部で絞る', () => {
  assert.equal(filterGradeUsers(users, '  ').length, 4);
  assert.deepEqual(
    filterGradeUsers(users, '学習').map((user) => user.id),
    [1, 2, 4],
  );
  assert.deepEqual(
    filterGradeUsers(users, 'HANAKO').map((user) => user.id),
    [3],
  );
});

test('選ぶ・外すを切り替え、一覧の順に並べる', () => {
  let selected = toggleGradeUser([], 4, users);
  selected = toggleGradeUser(selected, 1, users);
  assert.deepEqual(selected, [1, 4]);
  assert.deepEqual(toggleGradeUser(selected, 4, users), [1]);
});

test('見えている人をまとめて足しても、二重にならない', () => {
  const shown = filterGradeUsers(users, '学習');
  assert.deepEqual(selectShownGradeUsers([2, 3], shown, users), [1, 2, 3, 4]);
});

test('表示対象の文は、人数に合わせて変わる', () => {
  assert.equal(describeGradeSelection([], users), '選んだユーザ（未選択）');
  assert.equal(
    describeGradeSelection([2], users),
    '学習 二郎さん（ID：jiro@example.com）',
  );
  assert.equal(
    describeGradeSelection([1, 2], users),
    '学習 一郎さん、学習 二郎さん（2人）',
  );
  assert.equal(
    describeGradeSelection([1, 2, 3, 4], users),
    '選んだユーザ（4人）',
  );
});
