import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchesGradeUser } from '../../src/pages/admin/gradeUserSearch.ts';

const user = { name: '学習 二郎', loginId: 'Jiro.Gakushu@example.com' };

test('氏名の一部で見つかる', () => {
  assert.equal(matchesGradeUser(user, '二郎'), true);
});
test('メールアドレスの@より前の一部で、大文字・小文字を区別せずに見つかる', () => {
  assert.equal(matchesGradeUser(user, 'jiro.gakushu'), true);
  assert.equal(matchesGradeUser(user, 'GAKU'), true);
});
test('ドメイン（@から後ろ）では見つからない', () => {
  assert.equal(matchesGradeUser(user, '@EXAMPLE'), false);
  assert.equal(matchesGradeUser(user, 'example.com'), false);
  assert.equal(matchesGradeUser(user, 'com'), false);
});
test('空欄や一致しない文字では見つからない', () => {
  assert.equal(matchesGradeUser(user, '   '), false);
  assert.equal(matchesGradeUser(user, '三郎'), false);
});
