import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validationMessage } from '../../src/api/client.ts';
import {
  serverUserErrors,
  validateUser,
} from '../../src/pages/admin/userManagementPreview.ts';

test('422 の内容を、項目名入りの日本語にする', () => {
  const result = validationMessage([
    { loc: ['body', 'email'], type: 'value_error' },
    { loc: ['body', 'password'], type: 'string_too_short' },
  ]);
  assert.deepEqual(result.fields, ['email', 'password']);
  assert.equal(
    result.message,
    'メールアドレスの形式が正しくありません。 パスワードが短すぎます。',
  );
});
test('知らない項目だけなら、今までどおりの一言にする', () => {
  assert.deepEqual(validationMessage([{ loc: ['body', 'x'] }]), {
    message: '入力内容を確認してください。',
    fields: [],
  });
});
test('ユーザの入力チェックは、まちがった欄を返す', () => {
  const errors = validateUser(
    { loginId: 'abc', name: '', role: 'learner' },
    [],
  );
  assert.deepEqual(
    errors.map((error) => error.field),
    ['loginId', 'name'],
  );
});
test('サーバーのエラーを欄に結び付ける（422 の項目、409 は重複）', () => {
  assert.equal(
    serverUserErrors(['x'], { status: 422, fields: ['name'] })[0].field,
    'name',
  );
  assert.equal(serverUserErrors(['x'], { status: 409 })[0].field, 'loginId');
  assert.equal(serverUserErrors(['x'], new Error('x'))[0].field, undefined);
});
