import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import { controls } from '../ui-rollout-c-test-controls.mjs';

test('採点ペアの共通Selectは管理者の選択値と自己選択禁止を保つ', () => {
  const html = renderToStaticMarkup(
    React.createElement(controls.Select, {
      label: '採点者',
      value: 1,
      onValueChange() {},
      children: [
        React.createElement('option', { key: 1, value: 1 }, '管理者'),
        React.createElement(
          'option',
          { key: 2, value: 2, disabled: true },
          '本人',
        ),
      ],
    }),
  );
  assert.match(html, /aria-label="採点者"/);
  assert.match(html, /aria-pressed="true">管理者/);
  assert.match(html, /disabled=""[^>]*aria-pressed="false">本人/);
});

test('採点ペアの選択コールバックは空値をnull、利用者IDを数値へ変換する', () => {
  const page = production('pages/admin/MockExamReviewAssignments.tsx');
  const select = page.nodes.find(
    (node) =>
      page.ts.isJsxOpeningElement(node) &&
      node.tagName.getText(page.source) === 'Select' &&
      node.attributes.getText(page.source).includes('pair[side]'),
  );
  const change = select.attributes.properties.find(
    (attribute) => attribute.name?.getText(page.source) === 'onValueChange',
  );
  const calls = [];
  const callback = page.evaluate(change.initializer.expression, {
    index: 2,
    side: 'right',
    place: (...args) => calls.push(args),
  });
  callback('1');
  callback('');
  assert.deepEqual(calls, [
    [2, 'right', 1],
    [2, 'right', null],
  ]);
});
