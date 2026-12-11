import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';
const source = production(
  'pages/admin/question-workspace/components/WorkspaceClassificationField.tsx',
);
const Component = source.fn('WorkspaceClassificationField', {
  React,
  ClassificationFilter: 'classification-filter',
});
const fields = [
  { id: 1, name: '施工管理' },
  { id: 2, name: '土工' },
];
const subfields = [
  { id: 11, field_id: 1, name: '品質管理' },
  { id: 21, field_id: 2, name: '盛土' },
];
test('大分類・小分類を一度の変更として保存用IDへ渡す', () => {
  let selected;
  const tree = Component({
    fields,
    subfields,
    fieldId: 1,
    subfieldId: 11,
    onChange: (value) => (selected = value),
  });
  assert.equal(tree.props.mode, 'edit');
  tree.props.onChange({ field: '2', subfield: '21' });
  assert.deepEqual(selected, { field_id: 2, subfield_id: 21 });
  tree.props.onChange({ field: '2', subfield: 'all' });
  assert.deepEqual(selected, { field_id: 2, subfield_id: null });
});
test('未分類と他の大分類の小分類をDB値へ混入させない', () => {
  let selected;
  const tree = Component({
    fields,
    subfields,
    fieldId: null,
    subfieldId: null,
    onChange: (value) => (selected = value),
  });
  tree.props.onChange({ field: 'unclassified', subfield: 'all' });
  assert.deepEqual(selected, { field_id: null, subfield_id: null });
  tree.props.onChange({ field: '2', subfield: '11' });
  assert.deepEqual(selected, { field_id: 2, subfield_id: null });
});
