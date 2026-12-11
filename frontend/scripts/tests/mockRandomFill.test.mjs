import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  filterCandidates,
  randomFill,
} from '../../src/pages/admin/mockRandomFill.ts';

const rows = [
  { question_id: 1, year: 2020, field_id: 10 },
  { question_id: 2, year: 2022, field_id: 11 },
  { question_id: 3, year: 2024, field_id: 10 },
  { question_id: 4, year: 2025, field_id: 12 },
  { question_id: 5, year: 2023, field_id: 10, deleted_at: '2026-01-01' },
  { question_id: 3, year: 2024, field_id: 10 },
];
const q = (id) => ({
  question_id: id,
  experience_format_id: null,
  sub_question_number: null,
});

test('年度の範囲（逆順でも）と複数の分野でしぼり、削除済みと重複を除く', () => {
  const ids = (list) => list.map((row) => row.question_id);
  assert.deepEqual(
    ids(filterCandidates(rows, { fromYear: 2024, toYear: 2020, fieldIds: [] })),
    [1, 2, 3],
  );
  assert.deepEqual(
    ids(
      filterCandidates(rows, {
        fromYear: null,
        toYear: null,
        fieldIds: [10, 12],
      }),
    ),
    [1, 3, 4],
  );
});

test('空いている番号だけを、ほかの部で使っていない問題で埋める', () => {
  const sections = [
    { key: 'morning', time_limit_minutes: 60, items: [q(1), null, null] },
    { key: 'afternoon', time_limit_minutes: 60, items: [q(2)] },
  ];
  const result = randomFill({
    sections,
    sectionKey: 'morning',
    stage: '2',
    candidates: rows.slice(0, 4),
    mode: 'empty',
    random: () => 0,
  });
  const items = result.sections[0].items;
  assert.equal(items[0].question_id, 1);
  assert.deepEqual(
    items
      .slice(1)
      .map((item) => item.question_id)
      .sort(),
    [3, 4],
  );
  assert.equal(result.filled, 2);
  assert.equal(result.shortage, 0);
  assert.deepEqual(result.sections[1], sections[1]);
});

test('すべて入れ替えでも経験記述は残し、足りない分は空けて数を返す（1次はIDの欄が違う）', () => {
  const experience = {
    question_id: null,
    experience_format_id: 7,
    sub_question_number: null,
  };
  const result = randomFill({
    sections: [
      { key: 'main', time_limit_minutes: 60, items: [experience, q(1), q(2)] },
    ],
    sectionKey: 'main',
    stage: '1',
    candidates: [{ question_id: 9, year: 2024 }],
    mode: 'all',
    random: () => 0,
  });
  const items = result.sections[0].items;
  assert.equal(items[0], experience);
  assert.equal(items[1].first_exam_question_id, 9);
  assert.equal(items[1].question_id, null);
  assert.equal(items[2], null);
  assert.equal(result.filled, 1);
  assert.equal(result.shortage, 1);
});
