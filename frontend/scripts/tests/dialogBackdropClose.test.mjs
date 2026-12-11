import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isOutsideRect } from '../../src/components/ui/dialogBackdropClose.ts';

const rect = { left: 100, top: 50, right: 620, bottom: 650 };

test('ダイアログの四角の中のクリックは外側として扱わない', () => {
  assert.equal(isOutsideRect(rect, 300, 300), false);
  assert.equal(isOutsideRect(rect, 100, 50), false);
  assert.equal(isOutsideRect(rect, 620, 650), false);
});

test('ダイアログの四角の外のクリックは外側として扱う', () => {
  assert.equal(isOutsideRect(rect, 99, 300), true);
  assert.equal(isOutsideRect(rect, 621, 300), true);
  assert.equal(isOutsideRect(rect, 300, 49), true);
  assert.equal(isOutsideRect(rect, 300, 651), true);
});
