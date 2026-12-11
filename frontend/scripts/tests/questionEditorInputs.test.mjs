import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const settings = production(
  'pages/admin/question-workspace/components/WorkspaceQuestionSettings.tsx',
);
const Settings = settings.evaluate(
  settings.nodes.find(
    (n) =>
      settings.ts.isFunctionDeclaration(n) &&
      n.name?.text === 'WorkspaceQuestionSettings',
  ),
  {
    React,
    WorkspaceClassificationField: () => null,
    WorkspaceField: ({ children }) =>
      React.createElement('div', null, children),
    WorkspaceSelect: ({ label, value }) =>
      React.createElement('x-select', {
        'data-label': label,
        'data-value': value,
      }),
    setBlankFormat: () => null,
  },
);

const render = (format) =>
  renderToStaticMarkup(
    React.createElement(Settings, {
      workspace: {
        candidate: { deleted: false },
        question: { exam_section: null, field_id: null, subfield_id: null },
        metadata: { fields: [], subfields: [] },
        format,
        update() {},
        updateQuestion() {},
        activeAnswer: { label: 'イ' },
      },
    }),
  );
const select = (html, label) =>
  html.match(new RegExp(`data-label="${label}" data-value="([^"]*)"`))?.[1];

test('「選択肢から選ぶ」を選んだあとも、問題形式は穴埋めのまま、回答方法の欄が残って選んだ値を示す（R03）', () => {
  const html = render('choice');
  assert.equal(select(html, 'この解答の問題形式'), 'fill_in');
  assert.equal(select(html, '穴埋めの回答方法'), 'choice');
});

test('語句を入力する穴埋めは今までどおり', () => {
  const html = render('fill_in');
  assert.equal(select(html, 'この解答の問題形式'), 'fill_in');
  assert.equal(select(html, '穴埋めの回答方法'), 'fill_in');
});

test('記述・経験記述・旧形式の correction では回答方法の欄を出さない', () => {
  assert.equal(select(render('short_answer'), '穴埋めの回答方法'), undefined);
  assert.equal(select(render('experience'), '穴埋めの回答方法'), undefined);
  const correction = render('correction');
  assert.equal(select(correction, 'この解答の問題形式'), 'fill_in');
  assert.equal(select(correction, '穴埋めの回答方法'), undefined);
});

const hasMissingExplanation = production(
  'pages/admin/questionEditPreview.ts',
).variable('hasMissingExplanation', {});

test('解説が図だけの空欄は「解説未登録」にしない（R04）', () => {
  const question = (blank) => ({ blanks: [{ explanation: '', ...blank }] });
  assert.equal(
    hasMissingExplanation(question({ explanationImages: 1 })),
    false,
  );
  assert.equal(hasMissingExplanation(question({ explanation: '文' })), false);
  assert.equal(hasMissingExplanation(question({ explanation: '  ' })), true);
  assert.equal(hasMissingExplanation(question({ explanationImages: 0 })), true);
});
