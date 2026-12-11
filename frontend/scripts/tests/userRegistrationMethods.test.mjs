import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';

const source = production('pages/admin/UserRegistrationMethods.tsx');

test('手入力を初期表示し、ボタンで登録方法を往復しても両方の内容を保持する', () => {
  let method = 'manual';
  const manual = React.createElement('form', null, '入力中の内容');
  const csv = React.createElement('div', null, '選択済みCSVの確認内容');
  const Component = source.fn('UserRegistrationMethods', {
    React,
    useId: () => 'registration',
    useState: () => [
      method,
      (value) => {
        method = value;
      },
    ],
  });
  function render(disabled = false) {
    return React.Children.toArray(
      Component({ manual, csv, disabled }).props.children,
    );
  }
  let [group, manualPanel, csvPanel] = render();
  assert.equal(manualPanel.props.hidden, false);
  assert.equal(csvPanel.props.hidden, true);
  const [, csvButton] = React.Children.toArray(group.props.children);
  csvButton.props.onClick();
  [group, manualPanel, csvPanel] = render();
  assert.equal(manualPanel.props.hidden, true);
  assert.equal(csvPanel.props.hidden, false);
  assert.equal(manualPanel.props.children, manual);
  assert.equal(csvPanel.props.children, csv);
  const [manualButton] = React.Children.toArray(group.props.children);
  manualButton.props.onClick();
  [, manualPanel, csvPanel] = render();
  assert.equal(manualPanel.props.hidden, false);
  assert.equal(csvPanel.props.hidden, true);
  assert.equal(manualPanel.props.children, manual);
  assert.equal(csvPanel.props.children, csv);
});

test('切替ボタンは送信を行わず、表示対象・選択状態と処理中の無効状態を示す', () => {
  for (const method of ['manual', 'csv']) {
    const Component = source.fn('UserRegistrationMethods', {
      React,
      useId: () => 'registration',
      useState: () => [method, () => {}],
    });
    const [group, ...panels] = React.Children.toArray(
      Component({ manual: '手入力', csv: 'CSV', disabled: true }).props
        .children,
    );
    assert.equal(group.props['aria-label'], '新規登録の方法');
    for (const [index, button] of React.Children.toArray(
      group.props.children,
    ).entries()) {
      assert.equal(button.props.type, 'button');
      assert.equal(button.props.disabled, true);
      assert.equal(button.props['aria-controls'], panels[index].props.id);
      assert.equal(button.props['aria-pressed'], !panels[index].props.hidden);
    }
  }
});
