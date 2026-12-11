import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';
test('mixed short answers retain self assessment while all-choice questions stay automatic', () => {
  const p = production('pages/learner/useQuizPage.tsx');
  const c = {
    live: {},
    question: {
      question_type: 'short_answer',
      blanks: [{ choices: ['A'] }, { choices: [] }],
    },
  };
  assert.equal(p.variable('selfAssessed', c), true);
  c.question.blanks[1].choices = ['B'];
  assert.equal(p.variable('selfAssessed', c), false);
  c.question.question_type = 'fill_in';
  c.question.blanks[1].choices = [];
  assert.equal(p.variable('selfAssessed', c), false);
});
