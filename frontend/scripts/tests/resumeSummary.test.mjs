import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resumeSummary } from '../../src/components/resumeSummaryModel.ts';

const base = {
  questions: [{}, {}, {}, {}, {}],
  index: 2,
  score: { correct: 1, answered: 2 },
};

test('年度別の続きは、試験種別・和暦の年度・進み具合・中断日時を出す', () => {
  const s = resumeSummary({
    ...base,
    start: { mode: 'year', year: 2024, examType: 'second' },
    updated_at: '2026-11-09T01:30:00Z',
  });
  assert.equal(s.way, '2次試験・年度別（令和6年度（2024））');
  assert.equal(s.progress, '3問目 / 全5問');
  assert.equal(s.score, '2問回答・1問正解');
  assert.match(s.savedAt, /11\/9/);
  assert.match(s.savedAt, /10:30/);
});

test('分野別・復習・ランダムの名前と、日時がないとき', () => {
  assert.equal(
    resumeSummary({ ...base, start: { mode: 'field', field: '土工' } }).way,
    '分野別（土工）',
  );
  assert.equal(
    resumeSummary({ ...base, start: { mode: 'wrong' } }).way,
    '間違えた問題の復習',
  );
  const random = resumeSummary({
    ...base,
    start: { mode: 'random', examType: 'first' },
  });
  assert.equal(random.way, '1次試験・ランダム');
  assert.equal(random.savedAt, '');
});
