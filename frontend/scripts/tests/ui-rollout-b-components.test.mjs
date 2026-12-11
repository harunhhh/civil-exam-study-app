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
const Dialog = production('components/ui/Dialog.tsx').fn('Dialog', { React });
const DialogHeader = production('components/ui/Dialog.tsx').fn('DialogHeader', {
  React,
  Button,
});
const fileProd = production('components/ui/FileInput.tsx');
const FileControl = fileProd.fn('FileControl', {
  React,
  Button,
  useRef: () => ({ current: null }),
  useState: () => [[], () => {}],
  useImperativeHandle: () => {},
});
const FileInput = fileProd.fn('FileInput', { React, FileControl });

const selectProd = production('components/ui/Select.tsx');
const textOf = selectProd.fn('textOf', {
  Children: React.Children,
  isValidElement: React.isValidElement,
});
const optionsOf = selectProd.fn('optionsOf', {
  Children: React.Children,
  isValidElement: React.isValidElement,
  textOf,
});
const FilterPopover = (props) =>
  React.createElement('div', { className: 'filter-popover-mock', ...props });
const Select = selectProd.fn('Select', { React, optionsOf, FilterPopover });

test('担当Bで利用する共通UI部品のDOM構造・クラス名・HTML属性の整合性を検証する', () => {
  // 1. FieldとInputの関連付け構造（label/for/class）
  const fieldMarkup = renderToStaticMarkup(
    Field({
      htmlFor: 'user-id',
      children: [
        React.createElement('span', { key: 'label' }, 'ユーザ名'),
        Input({
          key: 'input',
          id: 'user-id',
          placeholder: '入力してください',
          value: 'テストユーザ',
          readOnly: true,
        }),
      ],
    }),
  );
  assert.match(fieldMarkup, /class="ui-field"/);
  assert.match(fieldMarkup, /for="user-id"/);
  assert.match(fieldMarkup, /class="ui-input"/);

  // 2. SearchInputがtype="search"と検索用クラスを出力すること
  const searchMarkup = renderToStaticMarkup(
    SearchInput({
      id: 'search-box',
      value: 'キーワード',
      placeholder: '検索…',
      'aria-label': 'ユーザ検索',
      readOnly: true,
    }),
  );
  assert.match(searchMarkup, /type="search"/);
  assert.match(searchMarkup, /aria-label="ユーザ検索"/);
  assert.match(searchMarkup, /class="ui-input"/);

  // 3. SelectがラッパーとPopover用プロパティを正しく保持すること
  const selectMarkup = renderToStaticMarkup(
    Select({
      label: '権限',
      value: '1',
      children: [
        React.createElement('option', { key: '1', value: '1' }, '管理者'),
        React.createElement('option', { key: '2', value: '2' }, '学習者'),
      ],
    }),
  );
  assert.match(selectMarkup, /class="ui-select"/);
  assert.match(selectMarkup, /filter-popover-mock/);
  // 選択肢が少ない（<=5）ときは検索欄を出さない（searchLabelが渡らない）
  assert.equal(selectMarkup.includes('searchLabel='), false);

  // 選択肢が多い（>5）ときは検索欄を有効化する
  const manySelectMarkup = renderToStaticMarkup(
    Select({
      label: '年度',
      value: '2026',
      children: [
        React.createElement('option', { key: '1', value: '2026' }, '2026'),
        React.createElement('option', { key: '2', value: '2025' }, '2025'),
        React.createElement('option', { key: '3', value: '2024' }, '2024'),
        React.createElement('option', { key: '4', value: '2023' }, '2023'),
        React.createElement('option', { key: '5', value: '2022' }, '2022'),
        React.createElement('option', { key: '6', value: '2021' }, '2021'),
      ],
    }),
  );
  assert.match(manySelectMarkup, /searchLabel="年度を検索"/);

  // 4. FileInputがaccept属性とボタン・ステータスDOMを構成すること
  const fileMarkup = renderToStaticMarkup(
    FileInput({
      accept: '.csv,text/csv',
      'aria-label': 'CSVファイル選択',
    }),
  );
  assert.match(fileMarkup, /type="file"/);
  assert.match(fileMarkup, /accept="\.csv,text\/csv"/);
  assert.match(fileMarkup, /ui-file-control/);
  assert.match(fileMarkup, /ファイルを選択/);

  // 5. DialogとDialogHeaderの見出し・サイズ・閉じるボタンの構成
  const dialogMarkup = renderToStaticMarkup(
    Dialog({
      size: 'content',
      children: [
        DialogHeader({
          titleId: 'test-dialog-title',
          title: '利用者一覧',
          closeLabel: '閉じる',
          onClose: () => {},
        }),
      ],
    }),
  );
  assert.match(dialogMarkup, /<dialog/);
  assert.match(dialogMarkup, /ui-dialog--content/);
  assert.match(dialogMarkup, /id="test-dialog-title"/);
  assert.match(dialogMarkup, /利用者一覧/);
  assert.match(dialogMarkup, /aria-label="閉じる"/);
});
