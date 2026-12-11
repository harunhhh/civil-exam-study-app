import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const page = production('pages/learner/MockExamPracticePage.tsx');
const resultExpression = page.nodes.find(
  (node) =>
    page.ts.isJsxExpression(node) &&
    node.expression &&
    node.expression.getText(page.source).trim().startsWith('finished &&') &&
    node.expression.getText(page.source).includes('mock-individual-review'),
).expression;
const AnswerAlternatives = production('components/AnswerAlternatives.tsx').fn(
  'AnswerAlternatives',
  { React },
);

function render(
  answers,
  { finished = true, first = true, grading = 'peer' } = {},
) {
  const attempt = {
    grading_mode: grading,
    review: [
      {
        unit_index: 0,
        results: [
          {
            blank_id: 1,
            correct_answer: '主正解',
            alt_answers: answers,
            explanation: '解説の本文',
            is_correct: true,
          },
        ],
      },
    ],
  };
  return renderToStaticMarkup(
    page.evaluate(resultExpression, {
      React,
      AnswerAlternatives,
      finished,
      attempt,
      index: 0,
      unit: first ? { first_exam_question_id: 1 } : {},
    }),
  );
}

test('finished primary and individual secondary reviews show registered alternatives without bullets', () => {
  for (const options of [{}, { first: false, grading: 'individual' }]) {
    const html = render(['別解その1', '別解その2\n言い換え'], options);
    assert.match(html, /<dt>別解<\/dt>/);
    assert(html.indexOf('主正解') < html.indexOf('別解その1'));
    assert(html.indexOf('別解その2') < html.indexOf('解説の本文'));
    assert.match(html, /list-style:none/);
    assert(html.includes('別解その2\n言い換え'));
    assert.match(html, /正解です/);
  }
});

test('empty alternatives and older responses keep the existing answer and explanation', () => {
  for (const answers of [[], undefined]) {
    const html = render(answers);
    assert(!html.includes('<dt>別解</dt>'));
    assert.match(html, /主正解/);
    assert.match(html, /解説の本文/);
  }
});

test('answers stay hidden before finish and in peer-reviewed secondary exams', () => {
  assert.equal(render(['未公開の別解'], { finished: false }), '');
  assert.equal(render(['未公開の別解'], { first: false, grading: 'peer' }), '');
});

test('alternative HTML is rendered as text', () => {
  const html = render(['<img src=x onerror="alert(1)">']);
  assert(html.includes('&lt;img'));
  assert(!html.includes('<img'));
});
