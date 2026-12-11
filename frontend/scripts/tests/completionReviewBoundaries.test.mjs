import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
const p = production('pages/learner/useQuizPage.tsx');
const view = production('pages/learner/S04QuizPage.tsx');
const result = {
  blank_id: 11,
  is_correct: true,
  correct_answer: 'correct',
  explanation: 'explanation',
};
function context() {
  const c = {
    reviewSession: { current: 'new' },
    reviewVersion: { current: 0 },
    beginning: { current: false },
    historyResults: {},
    historyAnswers: {},
    busy: false,
    completedReviewIndex: 0,
    session: [{ question_id: 1, blanks: [{ blank_id: 11 }] }],
    answers: { 22: 'last' },
    index: 1,
    questionRef: { current: null },
    dialogRef: { current: null },
  };
  for (const node of p.nodes)
    if (p.ts.isIdentifier(node) && /^set[A-Z]/.test(node.text)) {
      const key = node.text.slice(3);
      const state = key[0].toLowerCase() + key.slice(1);
      c[node.text] = (value) => {
        c[state] = typeof value === 'function' ? value(c[state]) : value;
      };
    }
  c.applySnapshot = p.evaluate(
    p.declaration('applySnapshot').initializer.arguments[0],
    c,
  );
  return c;
}
const snapshot = (extra = {}) => ({
  session_id: 'new',
  version: 2,
  questions: [{ question_id: 1, blanks: [{ blank_id: 11 }] }],
  start: { grade: 2, mode: 'random', count: 1 },
  index: 0,
  answers: { 11: 'submitted' },
  results: null,
  reference: null,
  score: { correct: 1, answered: 1 },
  completed: true,
  unavailable: [],
  review: { 0: { answers: { 11: 'submitted' }, results: [result] } },
  ...extra,
});
test('self assessment and resume restore prior answers and results before rendering review', () => {
  const c = context();
  c.applySnapshot(snapshot({ index: 1, answers: { 22: 'last' } }));
  assert.deepEqual(c.historyResults[0], [result]);
  assert.equal(c.historyAnswers[0][11], 'submitted');
  const expression = view.nodes.find(
    (n) =>
      view.ts.isConditionalExpression(n) &&
      view.ts.isStringLiteral(n.whenFalse) &&
      n.whenFalse.text === '未回答' &&
      n.whenTrue
        .getText(view.source)
        .replace(/\s/g, '')
        .includes('historyAnswers[completedReviewIndex]'),
  );
  assert.equal(view.evaluate(expression, { ...c, result }), 'submitted');
});
test('late responses from previous sessions or older versions cannot overwrite review', () => {
  const c = context();
  c.applySnapshot(snapshot());
  c.applySnapshot(snapshot({ session_id: 'old', version: 99, review: {} }));
  c.applySnapshot(snapshot({ version: 1, review: {} }));
  assert.equal(c.historyAnswers[0][11], 'submitted');
  assert.equal(c.reviewVersion.current, 2);
});
test('restart clears review and accepts only the new session', async () => {
  const c = context();
  c.historyResults = { 0: [result] };
  c.historyAnswers = { 0: { 11: 'old' } };
  c.persistence = {
    restart: async () =>
      snapshot({
        session_id: 'next',
        version: 1,
        review: {},
        completed: false,
        answers: {},
      }),
  };
  c.live = { persistence: c.persistence };
  await p.fn('begin', c)({ grade: 2, mode: 'random', count: 1 });
  assert.deepEqual(c.historyResults, {});
  assert.deepEqual(c.historyAnswers, {});
  assert.equal(c.completedReviewIndex, null);
  c.applySnapshot(snapshot());
  assert.deepEqual(c.historyResults, {});
});
