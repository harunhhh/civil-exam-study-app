import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  describePeriod,
  examGradeLabel,
  sumExamDate,
} from '../../src/pages/admin/examDateGradeSummary.ts';

const records = [
  { exam_date_id: 1, user_id: 1, answered: 10, correct: 6, pending: 2 },
  { exam_date_id: 1, user_id: 2, answered: 5, correct: 5, pending: 0 },
  { exam_date_id: 2, user_id: 1, answered: 3, correct: 1, pending: 0 },
];

test('表示しているユーザの分だけ足し、採点待ちは正答率から外す', () => {
  assert.deepEqual(sumExamDate(1, records, new Set([1, 2])), {
    answered: 15,
    correct: 11,
    incorrect: 2,
    pending: 2,
    rate: 85,
  });
  assert.deepEqual(sumExamDate(1, records, new Set([2])), {
    answered: 5,
    correct: 5,
    incorrect: 0,
    pending: 0,
    rate: 100,
  });
});

test('解答がなければ正答率は出さない', () => {
  assert.equal(sumExamDate(2, records, new Set([2])).rate, null);
});

test('期間と級の書き方', () => {
  assert.equal(describePeriod(null, '2026-05-31'), '最初 〜 2026/05/31');
  assert.equal(
    describePeriod('2026-06-01', '2026-09-30'),
    '2026/06/01 〜 2026/09/30',
  );
  assert.equal(examGradeLabel('1'), '1級');
  assert.equal(examGradeLabel(null), '共通');
});
