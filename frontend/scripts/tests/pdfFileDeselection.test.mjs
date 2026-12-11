import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const page = workspaceProduction('WorkspaceImportDialog');
function elements(node, predicate) {
  if (!node || typeof node !== 'object') return [];
  if (typeof node.type === 'function')
    return elements(node.type(node.props), predicate);
  return [
    ...(predicate(node) ? [node] : []),
    ...React.Children.toArray(node.props?.children).flatMap((child) =>
      elements(child, predicate),
    ),
  ];
}
function picker(
  files,
  { reading = false, label = '問題PDF', accept = '.pdf' } = {},
) {
  let selected = files;
  const input = { current: { value: 'previous-selection' } };
  let hook = 0;
  const Picker = page.fn('ImportFilePicker', {
    React,
    useId: () => 'problem-pdf',
    useRef: () => input,
    useState: (initial) => [hook++ === 0 ? reading : initial, () => {}],
  });
  const tree = Picker({
    label,
    accept,
    multiple: true,
    files,
    onSelect: (value) => {
      selected = value;
    },
    onInvalid() {},
    onReadingChange() {},
  });
  return {
    tree,
    input,
    selected: () => selected,
    buttons: elements(
      tree,
      (node) => node.type === 'button' && node.props.children === '選択解除',
    ),
  };
}

test('選択したPDFを一つずつ解除し、残すファイルの順番と参照を保持する', () => {
  const files = [{ name: 'a.pdf' }, { name: 'same.pdf' }, { name: 'same.pdf' }];
  const result = picker(files);
  assert.equal(result.buttons.length, 3);
  assert.equal(result.buttons[1].props.type, 'button');
  assert.equal(
    result.buttons[1].props['aria-label'],
    '問題PDFのsame.pdfの選択を解除',
  );
  result.buttons[1].props.onClick();
  assert.deepEqual(result.selected(), [files[0], files[2]]);
  assert.equal(result.selected()[1], files[2]);
  assert.equal(files.length, 3);
  assert.equal(result.input.current.value, '');
});

test('最後のPDFも解除でき、未選択表示から同じファイルを選び直せる', () => {
  const result = picker([{ name: 'a.pdf' }]);
  result.buttons[0].props.onClick();
  assert.deepEqual(result.selected(), []);
  assert.match(renderToStaticMarkup(picker(result.selected()).tree), /未選択/);
  assert.equal(result.input.current.value, '');
});

test('読込中は解除ボタンを押せず、CSVの欄にも同じ解除ボタンが付く', () => {
  const files = [{ name: 'a.pdf' }];
  // 読込中は押せない（無効のボタンはブラウザでクリックできない）
  assert.equal(
    picker(files, { reading: true }).buttons[0].props.disabled,
    true,
  );
  const csv = picker([{ name: 'answers.csv' }], {
    label: '答えCSV',
    accept: '.csv',
  });
  assert.equal(csv.buttons.length, 1);
  assert.equal(
    csv.buttons[0].props['aria-label'],
    '答えCSVのanswers.csvの選択を解除',
  );
  csv.buttons[0].props.onClick();
  assert.deepEqual(csv.selected(), []);
});

test('取り込みのPDF・CSVの欄はすべて同じファイル欄（選択解除つき）を使う', () => {
  const pickers = page.nodes.filter(
    (node) =>
      page.ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(page.source) === 'ImportFilePicker',
  );
  const labels = pickers.map(
    (node) =>
      node.attributes.properties.find(
        (attr) => attr.name?.getText(page.source) === 'label',
      ).initializer.text,
  );
  assert.deepEqual(labels, [
    '問題PDF（問題文・選択肢画像の自動切り出し）',
    '答えCSV（正解番号・解説の自動登録）',
    '問題CSV',
    '答えCSV',
    '問題PDF',
    '解答・解説PDF',
  ]);
});
