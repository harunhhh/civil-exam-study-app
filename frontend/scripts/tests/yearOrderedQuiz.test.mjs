import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
import { singleAnswerQuestions } from '../../src/pages/learner/singleAnswerQuestions.ts';

const p = production('api/quiz.ts');
const questionTypesOf = p.fn('questionTypesOf', {});
const rows = (amount = 60) =>
  Array.from({ length: amount }, (_, index) => ({
    question_id: index + 1,
    grade: 2,
    year: 2025,
    number: index + 1,
    period: '前期',
    text: '架空の問題',
    field: '架空',
    exam_type: 'first',
    blanks: [{ blank_id: index + 1, choices: ['1．', '2．', '3．', '4．'] }],
  }));

function client(questions) {
  const requests = [];
  const context = {
    questionTypesOf,
    singleAnswerQuestions,
    api: async (path, options) => {
      requests.push({ path, body: JSON.parse(options.body) });
      return { questions };
    },
  };
  return {
    requests,
    create: p.fn('createQuiz', context),
    count: p.fn('countYearQuestions', context),
  };
}

test('年度別の件数は年度順APIの全件から数え、50問で打ち切らない', async () => {
  const c = client(rows());
  assert.equal(await c.count(2, [2025, 2024], undefined, 'first', '前期'), 60);
  assert.deepEqual(c.requests[0], {
    path: '/quiz-sessions',
    body: {
      grade: 2,
      years: [2025, 2024],
      fields: [],
      mode: 'year_order',
      count: 50,
      question_types: ['choice'],
      exam_type: 'first',
      period: '前期',
    },
  });
});

test('年度別は返却順を維持し、全問または指定した55問を表示する', async (t) => {
  t.mock.method(Math, 'random', () => {
    throw Error('年度別ではシャッフルしない');
  });
  for (const count of [Infinity, 55, 3]) {
    const c = client(rows());
    const result = await c.create({
      grade: 2,
      mode: 'year',
      years: [2025, 2024],
      count,
      examType: 'first',
      period: '前期',
    });
    assert.equal(c.requests[0].body.mode, 'year_order');
    assert.deepEqual(c.requests[0].body.years, [2025, 2024]);
    assert.equal(c.requests[0].body.period, '前期');
    assert.deepEqual(
      result.map((q) => q.question_id),
      rows()
        .slice(0, count)
        .map((q) => q.question_id),
    );
  }
});

test('年度順の大問・小問の順序と小問単位の出題数を維持する', async () => {
  const questions = rows(2).map((q) => ({
    ...q,
    exam_type: 'second',
    number: q.number + 1,
    sub_questions: [
      { number: 1, text: '架空{{イ}}' },
      { number: 2, text: '架空{{ロ}}' },
    ],
    blanks: [
      {
        blank_id: q.question_id * 10,
        label: 'イ',
        sub_question_number: 1,
        choices: null,
      },
      {
        blank_id: q.question_id * 10 + 1,
        label: 'ロ',
        sub_question_number: 2,
        choices: null,
      },
    ],
  }));
  const c = client(questions);
  assert.equal(await c.count(2, 2025), 4);
  const result = await c.create({
    grade: 2,
    mode: 'year',
    year: 2025,
    count: 3,
  });
  assert.deepEqual(
    result.map((q) => [q.number, q.sub_questions[0].number]),
    [
      [2, 1],
      [2, 2],
      [3, 1],
    ],
  );
});

test('ランダム・苦手・分野・模擬試験の既存モードを変えない', async () => {
  for (const [mode, expected] of [
    ['random', 'random'],
    ['wrong', 'wrong_only'],
    ['field', 'random'],
    ['test', 'mock_exam'],
  ]) {
    const c = client(rows(2));
    await c.create({ grade: 2, mode, field: '架空', year: 2025, count: 2 });
    assert.equal(c.requests[0].body.mode, expected);
    assert.equal(c.requests[0].body.count, mode === 'test' ? 50 : 2);
  }
});
