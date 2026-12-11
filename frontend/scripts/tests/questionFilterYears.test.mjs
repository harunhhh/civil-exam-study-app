import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

const recordYearChoices = production(
  'pages/admin/question-workspace/workspaceModel.ts',
).fn('recordYearChoices', {});

const second = [
  { grade: 1, year: 2010 },
  { grade: 1, year: 2024 },
  { grade: 2, year: 2023 },
];
const first = [
  { grade: 1, year: 2024, period: 'A' },
  { grade: 2, year: 2026, period: '前期' },
  { grade: 2, year: 2025, period: '後期' },
];

test('試験種別・級を選んでいないときは、登録のある年度を重ねずに新しい順で出す', () => {
  assert.deepEqual(
    recordYearChoices(second, first, '', '', ''),
    [2026, 2025, 2024, 2023, 2010],
  );
});

test('試験種別・級・1次の区分を選ぶと、その条件に問題がある年度だけにする（R07）', () => {
  assert.deepEqual(recordYearChoices(second, first, 'first', '1', ''), [2024]);
  assert.deepEqual(
    recordYearChoices(second, first, 'second', '1', ''),
    [2024, 2010],
  );
  assert.deepEqual(
    recordYearChoices(second, first, '', '2', ''),
    [2026, 2025, 2023],
  );
  assert.deepEqual(
    recordYearChoices(second, first, 'first', '2', '後期'),
    [2025],
  );
});

test('問題が1つもないときは年度の選択肢を出さない', () => {
  assert.deepEqual(recordYearChoices([], [], '', '', ''), []);
  assert.deepEqual(recordYearChoices(second, first, 'first', '1', 'B'), []);
});
