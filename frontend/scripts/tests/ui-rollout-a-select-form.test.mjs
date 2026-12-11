import assert from 'node:assert/strict';
import { test } from 'node:test';
import React, { Children, isValidElement, createElement } from 'react';
import { production } from '../ast-test-helpers.mjs';
const source = production('components/ui/Select.tsx');
const textOf = source.fn('textOf', { Children, isValidElement });
const optionsOf = source.fn('optionsOf', { Children, isValidElement, textOf });
function FilterPopover() {
  return null;
}
const Select = source.fn('Select', { React, optionsOf, FilterPopover });
const options = [
  createElement('option', { value: '' }, '未選択'),
  createElement('option', { value: 0 }, 'ゼロ'),
  createElement('option', { value: 'first' }, '1次'),
  createElement('option', { value: 'blocked', disabled: true }, '選択不可'),
];
function parts(props = {}) {
  const view = Select({
    label: '試験種別',
    name: 'exam_type',
    value: 'first',
    onValueChange() {},
    children: options,
    ...props,
  });
  return React.Children.toArray(view.props.children);
}

test('名前がある場合だけFormData用の値を公開し、0と空文字も失わない', () => {
  for (const value of ['first', 0, '']) {
    const field = parts({ value })[1];
    assert.equal(field.type, 'input');
    assert.equal(field.props.type, 'hidden');
    assert.equal(field.props.name, 'exam_type');
    assert.equal(field.props.value, String(value));
    assert.ok(!field.props.disabled);
  }
  assert.equal(parts({ name: undefined }).length, 1);
});

test('無効な欄と選択肢、一覧にない古い値を送信しない', () => {
  assert.equal(parts({ disabled: true })[1].props.disabled, true);
  assert.equal(parts({ value: 'blocked' })[1].props.disabled, true);
  assert.equal(parts({ value: 'stale' })[1].props.disabled, true);
  assert.equal(parts({ form: 'outside' })[1].props.form, 'outside');
});

test('disabledReasonとtitleを渡せて、native経路では補助inputを増やさない', () => {
  const [popup] = parts({
    disabled: true,
    disabledReason: '1次のみ',
    title: '試験の区分',
  });
  assert.equal(popup.props.disabledReason, '1次のみ');
  assert.equal(popup.props.title, '試験の区分');
  const native = Select({
    label: '試験種別',
    name: 'exam_type',
    native: true,
    value: 'first',
    onValueChange() {},
    children: options,
    disabled: true,
    disabledReason: '選択できません',
  });
  assert.equal(native.type, 'select');
  assert.equal(native.props.name, 'exam_type');
  assert.equal(native.props.title, '選択できません');
});
