import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';
const source = production('components/ui/Select.tsx');
const textOf = source.fn('textOf', {
  Children: React.Children,
  isValidElement: React.isValidElement,
});
const optionsOf = source.fn('optionsOf', {
  Children: React.Children,
  isValidElement: React.isValidElement,
  textOf,
});
let filteredQuery;
const Select = source.fn('Select', {
  React,
  optionsOf,
  FilterPopover() {},
  filterOptionGroups(groups, query) {
    filteredQuery = query;
    return groups;
  },
});
function popup(count, props = {}) {
  const view = Select({
    label: '確認用',
    value: '0',
    onValueChange() {},
    children: Array.from({ length: count }, (_, index) =>
      React.createElement(
        'option',
        { value: String(index), key: index },
        `候補${index}`,
      ),
    ),
    ...props,
  });
  return React.Children.toArray(view.props.children)[0];
}
test('5項目以下は検索欄なし、6項目以上には検索欄を表示する', () => {
  for (const count of [0, 1, 2, 5])
    assert.equal(popup(count).props.searchLabel, undefined);
  assert.equal(popup(6).props.searchLabel, '確認用を検索');
});
test('非表示optionは数えず、明示した検索有無を優先する', () => {
  const options = Array.from({ length: 5 }, (_, i) =>
    React.createElement('option', { value: i, key: i }, `候補${i}`),
  );
  options.push(
    React.createElement(
      'option',
      { value: 'hidden', key: 'hidden', hidden: true },
      '非表示',
    ),
  );
  assert.equal(popup(0, { children: options }).props.searchLabel, undefined);
  assert.equal(
    popup(2, { searchable: true }).props.searchLabel,
    '確認用を検索',
  );
  assert.equal(popup(10, { searchable: false }).props.searchLabel, undefined);
});
test('項目減少で検索欄を隠したときに、以前の検索語で候補が消えない', () => {
  popup(5).props.children({ query: '以前の検索語', close() {} });
  assert.equal(filteredQuery, '');
  popup(6).props.children({ query: '検索語', close() {} });
  assert.equal(filteredQuery, '検索語');
});
