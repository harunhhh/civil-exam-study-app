import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
const Button = production('components/ui/Button.tsx').fn('Button', { React });
const Input = production('components/ui/Input.tsx').fn('Input', { React });
const SearchInput = production('components/ui/Input.tsx').fn('SearchInput', {
  React,
  Input,
});
const Field = production('components/ui/Field.tsx').fn('Field', { React });

test('公開ボタンは意図せずsubmitせず、submit・disabled・ref・イベントを失わない', () => {
  const ref = { current: null };
  const event = {};
  let received;
  const onClick = (value) => {
    received = value;
  };
  const regular = Button({
    children: '開く',
    ref,
    onClick,
    disabled: true,
    'aria-label': '問題を開く',
  });
  assert.equal(regular.props.type, 'button');
  assert.equal(regular.props.disabled, true);
  assert.equal(regular.props.ref, ref);
  regular.props.onClick(event);
  assert.equal(received, event);
  assert.equal(
    Button({ type: 'submit', children: '保存' }).props.type,
    'submit',
  );
  assert.match(renderToStaticMarkup(regular), /aria-label="問題を開く"/);
});

test('既存ボタンと入力の互換表示は元のクラス・属性を保つ', () => {
  assert.equal(
    Button({ variant: 'primary', unstyled: true }).props.className,
    'dialog-primary',
  );
  assert.equal(
    Button({ variant: 'secondary', unstyled: true }).props.className,
    'mypage-back',
  );
  const input = Input({
    unstyled: true,
    className: 'old-control',
    type: 'number',
    min: 0,
    value: 0,
    readOnly: true,
  });
  assert.equal(input.props.className, 'old-control');
  assert.equal(input.props.min, 0);
  assert.equal(input.props.value, 0);
  assert.equal(input.props.type, 'number');
});

test('入力の0・空文字・required・name・ariaと検索のイベントをそのまま引き継ぐ', () => {
  let value;
  const input = Input({
    id: 'title',
    name: 'title',
    value: '',
    required: true,
    'aria-invalid': true,
    onChange: (event) => {
      value = event.target.value;
    },
  });
  input.props.onChange({ target: { value: '日本語' } });
  assert.equal(value, '日本語');
  assert.equal(input.props.required, true);
  assert.equal(input.props['aria-invalid'], true);
  const search = SearchInput({ 'aria-label': '問題で検索', value: '0' });
  assert.equal(search.props.type, 'search');
  assert.equal(search.props.value, '0');
  assert.equal(
    Field({ htmlFor: 'title', children: '件名' }).props.htmlFor,
    'title',
  );
});

test('checkboxやradioを文章入力の寸法へ変えない', () => {
  for (const type of ['checkbox', 'radio', 'range', 'hidden'])
    assert.equal(
      Input({ type, checked: false, readOnly: true }).props.className,
      undefined,
    );
});

test('既存プレビューの呼出し方と単独追加側の状態を変更しない', () => {
  function QuestionPreview() {
    return null;
  }
  const legacy = production('pages/admin/ImportImageTools.tsx').fn(
    'ImportQuestionPreview',
    { React, QuestionPreview },
  );
  const candidate = { key: 'first:10' };
  const gallery = [];
  const onClose = () => {};
  const view = legacy({ candidate, gallery, onClose });
  assert.equal(view.type, QuestionPreview);
  assert.equal(view.props.candidate, candidate);
  assert.equal(view.props.gallery, gallery);
  assert.equal(view.props.onClose, onClose);
  assert.equal(view.props.workspaceControls, false);
  assert.equal(view.props.legacyAppearance, true);
  assert.equal(
    legacy({ candidate, gallery, onClose, workspaceControls: true }).props
      .workspaceControls,
    true,
  );
});
