import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  fieldChoice,
  fieldChoiceGroups,
  parseFieldChoice,
} from '../../src/components/filterOptions.ts';
import {
  aggregatePreview,
  fieldFilterGroups,
  fieldFilterLabel,
  fieldFilterValue,
} from '../../src/pages/learner/mypagePreviewData.ts';

test('分野と小分類を1つの値にし、取り出せる', () => {
  assert.deepEqual(parseFieldChoice(fieldChoice('土工', '12')), {
    field: '土工',
    subfield: '12',
  });
  assert.deepEqual(parseFieldChoice('土工'), { field: '土工', subfield: '' });
});

test('分野ごとに「〇〇すべて」と小分類を並べ、選んだあとは「分野 ＞ 小分類」と出す', () => {
  const groups = fieldChoiceGroups(
    ['土工', '施工計画'],
    [
      { field: '土工', key: '1', name: '盛土' },
      { field: '土工', key: '2', name: '切土' },
    ],
  );
  assert.deepEqual(
    groups.map((group) => [
      group.label,
      group.options.map((option) => [
        option.value,
        option.label,
        option.selectedLabel,
      ]),
    ]),
    [
      [
        '土工',
        [
          ['土工', '土工すべて', undefined],
          ['土工::1', '盛土', '土工 ＞ 盛土'],
          ['土工::2', '切土', '土工 ＞ 切土'],
        ],
      ],
      ['施工計画', [['施工計画', '施工計画すべて', undefined]]],
    ],
  );
});

test('成績は履歴にある小分類で絞り込める', () => {
  const day = '2026-11-04';
  const records = [
    {
      grade: 2,
      year: 2024,
      field: '土工',
      subfield: '盛土',
      date: day,
      answered: 3,
      correct: 1,
    },
    {
      grade: 2,
      year: 2024,
      field: '土工',
      subfield: '切土',
      date: day,
      answered: 2,
      correct: 2,
    },
    {
      grade: 2,
      year: 2024,
      field: '土工',
      subfield: null,
      date: day,
      answered: 5,
      correct: 5,
    },
  ];
  const groups = fieldFilterGroups(['土工'], records);
  assert.deepEqual(
    groups[0].options.map((option) => option.value),
    ['土工', '土工::盛土', '土工::切土'],
  );
  const pick = (value) =>
    aggregatePreview(records, { grade: 2, ...fieldFilterValue(value) });
  assert.equal(pick('all').answered, 10);
  assert.equal(pick('土工').answered, 10);
  assert.equal(pick('土工::盛土').answered, 3);
  assert.equal(pick('土工::切土').correct, 2);
  assert.equal(fieldFilterLabel('all'), 'すべての分野');
  assert.equal(fieldFilterLabel('土工::盛土'), '土工 ＞ 盛土');
});
