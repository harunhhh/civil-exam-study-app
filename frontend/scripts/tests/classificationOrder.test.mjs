import assert from 'node:assert/strict';
import { test } from 'node:test';
import { droppedOrder } from '../../src/pages/admin/classificationOrder.ts';

test('drag supports upward and downward moves without mutating the original order', () => {
  const ids = [3, 8, 12];
  const source = { kind: 'field', id: 3, fieldId: null };
  assert.deepEqual(
    droppedOrder(ids, source, { ...source, id: 12 }),
    [8, 12, 3],
  );
  assert.deepEqual(
    droppedOrder(ids, { ...source, id: 12 }, source),
    [12, 3, 8],
  );
  assert.deepEqual(ids, [3, 8, 12]);
});
test('subfields reorder inside their own parent', () => {
  const source = { kind: 'subfield', id: 7, fieldId: 2 };
  assert.deepEqual(
    droppedOrder([7, 8, 9], source, { ...source, id: 9 }),
    [8, 9, 7],
  );
});
test('dropping across parents, across list types, onto self or outside the list does not save', () => {
  const source = { kind: 'subfield', id: 7, fieldId: 2 };
  for (const target of [
    source,
    { ...source, fieldId: 3, id: 8 },
    { kind: 'field', fieldId: null, id: 8 },
    { ...source, id: 999 },
  ]) {
    assert.equal(droppedOrder([7, 8], source, target), null);
  }
});
