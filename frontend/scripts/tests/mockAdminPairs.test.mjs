import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import { pairAssignments } from '../../src/pages/admin/mockExamBuilder.ts';
import { controls } from '../ui-rollout-c-test-controls.mjs';

const page = production('pages/admin/MockExamReviewAssignments.tsx');
const fromAssignments = page.fn('fromAssignments', {});
const admin = {
  user_id: 1,
  name: '管理者テスト',
  role: 'admin',
  is_studying: false,
};
const learner = {
  user_id: 2,
  name: '学習者テスト',
  role: 'learner',
  is_studying: true,
};

test('明示的に指定した管理者の採点ペアを再読込でも保持する（旧APIも対応）', () => {
  for (const reviewer of [admin, { user_id: 1, name: admin.name }]) {
    const pairs = fromAssignments({
      candidates: [admin, learner],
      examinees: [{ ...learner, reviewer }],
    });
    assert.deepEqual(pairs, [{ left: 2, right: 1, mutual: false }]);
    assert.deepEqual(pairAssignments(pairs), [
      { examinee_user_id: 2, reviewer_user_id: 1 },
    ]);
  }
});

test('候補一覧と選択欄に管理者が表示され、保存済みの選択値を表示する', () => {
  let index = 0;
  const pairs = [{ left: 2, right: 1, mutual: false }];
  const values = [
    { candidates: [admin, learner], examinees: [] },
    pairs,
    'peer',
    false,
    false,
    '',
    '',
    0,
    '',
    'all',
    null,
  ];
  const Component = page.fn('MockExamReviewAssignments', {
    React,
    ...controls,
    useEffect() {},
    useRef: () => ({ current: false }),
    useState: () => [values[index++], () => {}],
  });
  const html = renderToStaticMarkup(
    Component({
      examId: 1,
      onDirty() {},
      onBusy() {},
      onSaved() {},
      onBack() {},
    }),
  );
  assert.ok(html.includes('管理者テスト（管理者）'));
  assert.match(html, /aria-pressed="true">管理者テスト（管理者）/);
  assert.ok(html.includes('管理者テストをペアへ移動'));
});

test('同じ管理者が複数人を一方向に採点でき、自己採点は禁止される', () => {
  assert.equal(
    pairAssignments([
      { left: 2, right: 1, mutual: false },
      { left: 3, right: 1, mutual: false },
    ]).length,
    2,
  );
  assert.throws(
    () => pairAssignments([{ left: 1, right: 1, mutual: true }]),
    /同じ人/,
  );
});
