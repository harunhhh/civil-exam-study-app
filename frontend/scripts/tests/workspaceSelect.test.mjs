import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Children, isValidElement, createElement, Fragment } from 'react';
import { production } from '../ast-test-helpers.mjs';
const source = production('components/ui/Select.tsx');
const textOf = source.fn('textOf', { Children, isValidElement });
const optionsOf = source.fn('optionsOf', { Children, isValidElement, textOf });
test('動的な選択肢・数値0・空値と和暦の文言を変更せず取り出す', () => {
  const children = [
    createElement('option', { value: '' }, 'すべて'),
    [createElement('option', { value: 0 }, '共通')],
    createElement(
      Fragment,
      {},
      createElement('option', { value: 2026 }, '令和', 8, '年度'),
    ),
  ];
  assert.deepEqual(optionsOf(children), [
    { value: '', label: 'すべて' },
    { value: '0', label: '共通' },
    { value: '2026', label: '令和8年度' },
  ]);
});
test('条件で非表示の選択肢を追加せず、配列の順序とラベルを保つ', () => {
  const children = [
    false,
    null,
    undefined,
    ...['A', 'B'].map((value) => createElement('option', { value }, value)),
  ];
  assert.deepEqual(optionsOf(children), [
    { value: 'A', label: 'A' },
    { value: 'B', label: 'B' },
  ]);
});

test('無効な選択肢と無効グループを操作可能に戻さず、非表示の項目を表示しない', () => {
  const children = [
    createElement('option', { value: 'disabled', disabled: true }, '選択不可'),
    createElement(
      'optgroup',
      { disabled: true, label: '無効グループ' },
      createElement('option', { value: 'child' }, '子項目'),
    ),
    createElement('option', { value: 'hidden', hidden: true }, '非表示'),
    createElement('option', { value: 'active' }, '選択可能'),
  ];
  assert.deepEqual(optionsOf(children), [
    { value: 'disabled', label: '選択不可', disabled: true },
    { value: 'child', label: '子項目', disabled: true },
    { value: 'active', label: '選択可能' },
  ]);
});
