import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const Paper = production('components/ExperiencePaper.tsx').fn(
  'ExperiencePaper',
  { React },
);
test('経験記述は用紙グループと元の設問indexを保持してDの描画コールバックへ渡す', () => {
  const calls = [];
  const html = renderToStaticMarkup(
    React.createElement(Paper, {
      document: {
        introduction: '問題文\n説明',
        overview_title: '工事概要',
        question1_title: '設問1',
        question2_title: '設問2',
      },
      sections: [
        { label: '設問2の回答', group: 'question2' },
        { label: '工事件名', group: 'overview' },
        { label: '独立した欄' },
      ],
      renderSection: (section, index) => {
        calls.push([section.label, index]);
        return React.createElement('textarea', {
          readOnly: true,
          value: `${index}:${section.label}`,
        });
      },
    }),
  );
  assert.deepEqual(calls, [
    ['工事件名', 1],
    ['設問2の回答', 0],
    ['独立した欄', 2],
  ]);
  assert.match(html, /data-experience-preview-id="overview"/);
  assert.match(html, /data-experience-preview-id="question2"/);
  assert.match(html, /問題文\n説明/);
});

test('旧形式の経験記述はdocumentなしでも設問を元の順序で描画する', () => {
  const calls = [];
  renderToStaticMarkup(
    React.createElement(Paper, {
      sections: [{ label: '最初' }, { label: '次' }],
      renderSection: (section, index) => {
        calls.push([section.label, index]);
        return null;
      },
    }),
  );
  assert.deepEqual(calls, [
    ['最初', 0],
    ['次', 1],
  ]);
});
