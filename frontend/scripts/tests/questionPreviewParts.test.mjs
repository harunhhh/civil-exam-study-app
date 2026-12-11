import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const tools = production('components/question/QuestionPreview.tsx');
const previewPartLabel = tools.fn('previewPartLabel', {});
const Stub = () => null;
const QuestionPreview = tools.fn('QuestionPreview', {
  React,
  useEffect: React.useEffect,
  useId: React.useId,
  useRef: React.useRef,
  useState: React.useState,
  previewPartLabel,
  orderedWorkspaceImages: () => [],
  firstChoicePreviewImages: () => [],
  formatEraYear: (year) => `${year}年`,
  FigureList: Stub,
  QuizAnswerField: Stub,
  QuizPrompt: Stub,
  ChoiceImages: Stub,
  AnswerAlternatives: Stub,
  DialogHeader: ({ titleId, title }) =>
    React.createElement('h2', { id: titleId }, title),
});

const candidate = {
  question: {
    grade: 2,
    year: 2014,
    number: 3,
    text: '問題文',
    question_type: 'written',
    sub_questions: [
      { number: 1, text: '小問1の文' },
      { number: 2, text: '小問2の文' },
    ],
    blanks: [
      {
        label: '(1)',
        sub_question_number: 1,
        correct_answer: '正答その1',
        alt_answers: [],
        choices: null,
      },
      {
        label: '(2)',
        sub_question_number: 2,
        correct_answer: '正答その2',
        alt_answers: [],
        choices: null,
      },
    ],
  },
  explanations: { '(1)': '解説その1', '(2)': '' },
};

const render = (props) =>
  renderToStaticMarkup(
    React.createElement(QuestionPreview, {
      candidate,
      gallery: [],
      onClose() {},
      inline: true,
      ...props,
    }),
  );

test('小問の切り替えは編集画面と同じ「小問1（(1)）」の形のボタンで、選んでいるものが押された状態になる', () => {
  assert.equal(
    previewPartLabel({ label: '(1)', sub_question_number: 1 }),
    '小問1（(1)）',
  );
  assert.equal(
    previewPartLabel({ label: 'イ', sub_question_number: null }),
    '解答（イ）',
  );
  const html = render({ initialSubNumber: 2 });
  assert.match(html, /role="group" aria-label="表示する解答"/);
  assert.match(html, /aria-pressed="false"[^>]*>小問1（\(1\)）</);
  assert.match(html, /aria-pressed="true"[^>]*>小問2（\(2\)）</);
  assert.doesNotMatch(html, /<select/);
});

test('問題編集のプレビューは開いた時点から正答・解説を表示する', () => {
  const html = render({ answersInitiallyOpen: true });
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /正答その1/);
  assert.match(html, /解説その1/);
});

test('ほかの画面のプレビューは今までどおり、押すまで正答・解説を出さない', () => {
  const html = render({});
  assert.match(html, /aria-expanded="false"/);
  assert.doesNotMatch(html, /正答その1/);
  assert.doesNotMatch(html, /解説その1/);
});

test('正答テキストが空でも「未入力」や「画像」キャプションを出さず、図がある場合は「（下の図を参照）」と表示する', () => {
  const CapturingFigureList = () => {
    return React.createElement('div', { 'data-testid': 'figure-list' });
  };
  const CustomQuestionPreview = tools.fn('QuestionPreview', {
    React,
    useEffect: React.useEffect,
    useId: React.useId,
    useRef: React.useRef,
    useState: React.useState,
    previewPartLabel,
    orderedWorkspaceImages: () => [
      {
        image: {
          image_path: 'sample.png',
          label: null,
          purpose: 'explanation',
        },
      },
    ],
    firstChoicePreviewImages: () => [],
    formatEraYear: (year) => `${year}年`,
    FigureList: CapturingFigureList,
    QuizAnswerField: Stub,
    QuizPrompt: Stub,
    ChoiceImages: Stub,
    AnswerAlternatives: Stub,
    DialogHeader: ({ titleId, title }) =>
      React.createElement('h2', { id: titleId }, title),
  });

  const emptyAnswerCandidate = {
    question: {
      grade: 2,
      year: 2025,
      number: 5,
      text: '養生の問題',
      question_type: 'written',
      sub_questions: [],
      blanks: [
        {
          label: '解答',
          sub_question_number: null,
          correct_answer: '',
          alt_answers: [],
          choices: null,
        },
      ],
    },
    explanations: { 解答: '湿潤養生の解説文' },
  };

  const html = renderToStaticMarkup(
    React.createElement(CustomQuestionPreview, {
      candidate: emptyAnswerCandidate,
      gallery: [],
      onClose() {},
      inline: true,
      answersInitiallyOpen: true,
    }),
  );

  // 「未入力」は表示されないこと
  assert.doesNotMatch(html, /未入力/);
  // 「（下の図を参照）」が表示されること
  assert.match(html, /（下の図を参照）/);
  // 解説文と見出しが表示されること
  assert.match(html, /湿潤養生の解説文/);
  assert.match(html, /quiz-blank-result/);
  // 不要な「画像」キャプションは出ないこと
  assert.doesNotMatch(html, /<figcaption>画像<\/figcaption>/);
});
