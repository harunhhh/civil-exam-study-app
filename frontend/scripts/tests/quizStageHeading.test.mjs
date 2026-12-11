import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const page = production('pages/learner/S04QuizPage.tsx');
const heading = page.nodes.find(
  (node) =>
    page.ts.isJsxElement(node) &&
    node.openingElement.tagName.getText(page.source) === 'h1' &&
    node.openingElement.attributes
      .getText(page.source)
      .includes('data-page-title'),
);

for (const [examType, label] of [
  ['first', '第一次検定'],
  ['second', '第二次検定'],
  [undefined, '第二次検定'],
]) {
  for (const isMockExam of [false, true]) {
    test(`${examType ?? '従来の指定なし'}の見出しが試験区分と模擬テスト表示を保持する（模試=${isMockExam}）`, () => {
      const html = renderToStaticMarkup(
        page.evaluate(heading, {
          React,
          settings: { grade: 2, examType },
          isMockExam,
        }),
      );
      assert.ok(html.includes(`2級 土木施工管理技士`));
      assert.ok(html.includes(label));
      assert.ok(
        !html.includes(examType === 'first' ? '第二次検定' : '第一次検定'),
      );
      assert.equal(html.includes('【模擬テスト】'), isMockExam);
    });
  }
}
