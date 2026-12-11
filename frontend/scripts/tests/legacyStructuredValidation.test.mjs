import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateQuestion } from '../../src/pages/admin/questionImport.ts';
import { production } from '../ast-test-helpers.mjs';
const base = {
  grade: '2',
  year: '2025',
  number: '1',
  field: '土工',
  text: '説明してください。',
  blanks: [
    {
      label: 'イ',
      answer: '例',
      choices: '',
      alternatives: '',
      explanation: '',
    },
  ],
};
test('short answers and subquestions use their structure while old fill-in validation remains', () => {
  assert.deepEqual(
    validateQuestion(base, { questionType: 'short_answer' }),
    [],
  );
  assert.deepEqual(
    validateQuestion(base, {
      questionType: 'fill_in',
      subQuestions: [{ text: '小問{{イ}}' }],
    }),
    [],
  );
  assert(validateQuestion(base).some((e) => e.includes('{{イ}}')));
  assert(
    validateQuestion(
      { ...base, text: '{{ロ}}' },
      { questionType: 'short_answer' },
    ).some((e) => e.includes('対応する')),
  );
});

test('legacy save accepts model answers up to the API limit and rejects oversize answers', async () => {
  const p = production('pages/admin/useQuestionEditPage.tsx');
  for (const [length, expected] of [
    [2000, 1],
    [5001, 0],
  ]) {
    let saved = 0;
    const draft = {
      ...base,
      id: 1,
      deletedAt: null,
      questionType: 'short_answer',
      blanks: [{ ...base.blanks[0], id: 1, answer: 'a'.repeat(length) }],
    };
    const c = {
      draft,
      live: true,
      questions: [draft],
      validateQuestion,
      saveQuestion: async (value) => {
        saved++;
        return value;
      },
      saveExplanations: async () => {},
      filterEditQuestions: (rows) => rows,
      listOf: (rows) => rows,
      filters: {},
      load: () => {},
    };
    for (const n of p.nodes)
      if (p.ts.isIdentifier(n) && /^set[A-Z]/.test(n.text))
        c[n.text] = () => {};
    c.perform = (action) => {
      c.pending = action();
    };
    p.fn('save', c)();
    await c.pending;
    assert.equal(saved, expected);
  }
});
test('save payload keeps the existing question type and subquestion identities', async () => {
  const p = production('api/questions.ts');
  let body;
  const raw = {
    question_id: 1,
    question_type: 'short_answer',
    grade: 2,
    year: 2025,
    number: 1,
    field_id: 1,
    field: '土工',
    text: '前文',
    images: [],
    deleted_at: null,
    blanks: [],
    sub_questions: [{ sub_question_id: 9, number: 1, text: '小問' }],
    version: 1,
  };
  const fromApi = p.variable('fromApi', {});
  await p.fn('saveQuestion', {
    fromApi,
    lines: () => [],
    api: async (_path, options) => {
      body = JSON.parse(options.body);
      return raw;
    },
  })(fromApi(raw));
  assert.equal(body.question_type, 'short_answer');
  assert.equal(body.sub_questions[0].sub_question_id, 9);
});
