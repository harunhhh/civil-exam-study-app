import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

function keydown({
  open = true,
  key = 'Escape',
  isComposing = false,
  keyCode = 27,
  search = false,
} = {}) {
  const component = production('components/FilterPopover.tsx');
  const attributes = component.nodes.filter(
    (node) =>
      component.ts.isJsxAttribute(node) &&
      node.name.getText(component.source) === 'onKeyDown',
  );
  const attribute = attributes[search ? 1 : 0];
  const calls = [];
  const handler = component.evaluate(attribute.initializer.expression, {
    open,
    close: () => calls.push('close'),
  });
  handler({
    key,
    nativeEvent: { isComposing, keyCode },
    preventDefault: () => calls.push('preventDefault'),
    stopPropagation: () => calls.push('stopPropagation'),
  });
  return calls;
}

test('IME変換中のEscとkeyCode 229はメニューを閉じず、変換取消を妨げない', () => {
  assert.deepEqual(keydown({ isComposing: true }), []);
  assert.deepEqual(keydown({ keyCode: 229 }), []);
});

test('通常のEscだけがメニューを閉じ、外側のダイアログへ伝播させない', () => {
  assert.deepEqual(keydown(), ['preventDefault', 'stopPropagation', 'close']);
  assert.deepEqual(keydown({ open: false }), []);
  assert.deepEqual(keydown({ key: 'Enter' }), []);
});

test('検索欄のEnterはフォーム送信を止め、IMEの変換確定は妨げない', () => {
  const enter = { search: true, key: 'Enter', keyCode: 13 };
  assert.deepEqual(keydown(enter), ['preventDefault']);
  assert.deepEqual(keydown({ ...enter, isComposing: true }), []);
  assert.deepEqual(keydown({ ...enter, keyCode: 229 }), []);
});
