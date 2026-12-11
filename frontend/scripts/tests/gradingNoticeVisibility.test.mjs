import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const source = production('components/MockExamHomePanel.tsx');
const toggleSource = production('components/HomePanelToggle.tsx');
const HomePanelToggle = toggleSource.fn('HomePanelToggle', { React });

function renderPanel({
  expanded = false,
  pending = 2,
  total = 3,
  unread = 1,
  exams = [],
} = {}) {
  const state = [
    expanded,
    exams,
    pending,
    'active',
    { total, unread_count: unread },
    '',
    0,
    [],
    '',
  ];
  const Component = source.fn('MockExamHomePanel', {
    React,
    useState: () => [state.shift(), () => {}],
    useEffect: () => {},
    HomePanelToggle,
    LinkedQuestionHomePanel: () => null,
    Field: production('components/ui/Field.tsx').fn('Field', { React }),
    Select: (props) =>
      React.createElement('select', { value: props.value }, props.children),
    partName: source.variable('partName', {}),
  });
  return Component({});
}

function visibleText(node, hidden = false) {
  if (typeof node === 'string' || typeof node === 'number')
    return hidden ? '' : String(node);
  if (!node || typeof node !== 'object') return '';
  return React.Children.toArray(node.props?.children)
    .map((child) => visibleText(child, hidden || Boolean(node.props?.hidden)))
    .join('');
}

test('採点待ちと受信結果は配信一覧を折りたたんでも表示する', () => {
  for (const expanded of [false, true]) {
    const panel = renderPanel({ expanded });
    const visible = visibleText(panel);
    assert.match(visible, /採点待ちの回答が2件あります。/);
    assert.match(visible, /未確認の採点結果が1件あります。/);
    const html = renderToStaticMarkup(panel);
    assert.equal((html.match(/href="\/peer-reviews"/g) ?? []).length, 1);
    assert.equal((html.match(/href="\/mock-feedback"/g) ?? []).length, 1);
    assert.match(html, /aria-label="未確認1件"/);
  }
});

test('確認済みの採点結果も表示し、件数ゼロの採点待ちは表示しない', () => {
  const panel = renderPanel({ unread: 0, pending: 0 });
  assert.match(visibleText(panel), /受け取った採点結果/);
  assert.match(
    visibleText(panel),
    /これまでの正誤・採点コメントを確認できます。/,
  );
  assert.doesNotMatch(visibleText(panel), /ペアの採点をしてください/);
  assert.doesNotMatch(renderToStaticMarkup(panel), /mock-notification-badge/);
});

test('配信問題の折りたたみと受験リンクは維持する', () => {
  const exam = {
    mock_exam_id: 7,
    title: '確認用模試',
    grade: '2',
    exam_stage: '2',
    sections: [{ key: 'main', finished: false, attempt_id: null }],
  };
  for (const expanded of [false, true]) {
    const panel = renderPanel({ expanded, exams: [exam] });
    assert.equal(visibleText(panel).includes('確認用模試'), expanded);
    const html = renderToStaticMarkup(panel);
    assert.match(html, /href="\/mock-exam-practice\?exam=7&amp;section=main"/);
    assert.match(html, new RegExp(`aria-expanded="${expanded}"`));
  }
});

test('通知も配信もない場合はこれまでどおり空のパネルを増やさない', () => {
  assert.equal(renderPanel({ total: 0, unread: 0, pending: 0 }), null);
});
