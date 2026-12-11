import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  collapseDuplicateSuffix,
  pastedEmail,
} from '../../src/components/emailInputModel.ts';
const D = '@example.co.jp';

test('@ を含む文字を貼ったら置き換え、@ より前だけなら通常の貼り付け', () => {
  assert.equal(pastedEmail(`  user${D}\n`), `user${D}`);
  assert.equal(pastedEmail('user'), null);
});

test('ドメインが重なったら 1 つにする（先頭にドメインが残った形も）', () => {
  assert.equal(collapseDuplicateSuffix(`user${D}${D}`, D), `user${D}`);
  assert.equal(collapseDuplicateSuffix(`${D}user${D}`, D), `user${D}`);
  assert.equal(collapseDuplicateSuffix(`user${D}`, D), `user${D}`);
  assert.equal(collapseDuplicateSuffix(D, D), D);
  assert.equal(
    collapseDuplicateSuffix('user@example.com', D),
    'user@example.com',
  );
});

test('ドメインが設定されていないときは何もしない', () => {
  assert.equal(collapseDuplicateSuffix(`user${D}${D}`, ''), `user${D}${D}`);
});
