import assert from 'node:assert/strict';
import { test } from 'node:test';
import { api, SESSION_ENDED_EVENT } from '../../src/api/client.ts';

function respond(t, status, detail) {
  t.mock.method(globalThis, 'fetch', async () => ({
    ok: false,
    status,
    json: async () => ({ detail }),
  }));
}
function listen(t) {
  const target = new globalThis.EventTarget();
  const received = [];
  target.addEventListener(SESSION_ENDED_EVENT, (event) =>
    received.push(event.detail),
  );
  globalThis.window = target;
  t.after(() => delete globalThis.window);
  return received;
}

test('a 401 during normal use tells the whole app with the server reason', async (t) => {
  const received = listen(t);
  respond(
    t,
    401,
    '別の場所で同じアカウントにログインされたため、ログアウトしました。',
  );
  await assert.rejects(api('/quiz/filters'), /別の場所/);
  assert.deepEqual(received, [
    '別の場所で同じアカウントにログインされたため、ログアウトしました。',
  ]);
});

test('login, registration and the session check handle their own 401', async (t) => {
  const received = listen(t);
  respond(t, 401, 'メールアドレスまたはパスワードが正しくありません。');
  await assert.rejects(api('/auth/login', { method: 'POST' }));
  await assert.rejects(api('/auth/me'));
  assert.deepEqual(received, []);
});

test('other errors do not end the session', async (t) => {
  const received = listen(t);
  respond(t, 403, '管理者権限が必要です。');
  await assert.rejects(api('/admin/users'), /管理者権限/);
  assert.deepEqual(received, []);
});
