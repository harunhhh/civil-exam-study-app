import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { validateUser } from '../../src/pages/admin/userManagementPreview.ts';

const server = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
after(() => server.close());
// ドメインは画面に直書きせず、起動時にサーバーの設定から読む。テストでは見本の値を入れる
const SUFFIX = '@example.co.jp';
const { setEmailSuffix } = await server.ssrLoadModule(
  '/src/registrationEmail.ts',
);
setEmailSuffix(SUFFIX);
const { default: UserManagementPage } = await server.ssrLoadModule(
  '/src/pages/admin/A02UserManagementPage.tsx',
);
const { default: LoginPage } = await server.ssrLoadModule(
  '/src/pages/learner/S01LoginPage.tsx',
);
const { default: EmailInput } = await server.ssrLoadModule(
  '/src/components/EmailInput.tsx',
);

for (const live of [false, true]) {
  test(
    'admin registration prefills one editable full-email input (live=' +
      live +
      ')',
    () => {
      const html = renderToStaticMarkup(
        createElement(UserManagementPage, {
          live,
          onHome() {},
          onMyPage() {},
          onExit() {},
        }),
      );
      const inputs = [...html.matchAll(/<input\b[^>]*>/g)].map(
        (match) => match[0],
      );
      const input = inputs.find((tag) =>
        tag.includes('value="' + SUFFIX + '"'),
      );
      assert.ok(
        input,
        'New registrations must start with the configured domain',
      );
      assert.match(input, /type="text"/);
      assert.match(input, /inputMode="email"/);
      assert.doesNotMatch(input, /readonly|disabled|placeholder=/i);
      assert.doesNotMatch(
        html,
        /user-registration-domain|ドメインは固定されています/,
      );
    },
  );
}

test('login starts with the domain inside exactly one editable email field', () => {
  const html = renderToStaticMarkup(createElement(LoginPage));
  const inputs = [...html.matchAll(/<input\b[^>]*id="user-id"[^>]*>/g)];
  assert.equal(inputs.length, 1);
  assert.ok(inputs[0][0].includes('value="' + SUFFIX + '"'));
  assert.match(inputs[0][0], /type="text"/);
  assert.match(inputs[0][0], /inputMode="email"/);
  assert.doesNotMatch(inputs[0][0], /readonly|disabled|placeholder=/i);
  assert.doesNotMatch(html, /registration-email-domain/);
});

test('focusing the initial domain places the cursor before the at-sign', () => {
  const calls = [];
  const input = EmailInput({ value: SUFFIX });
  input.props.onFocus({
    currentTarget: {
      value: SUFFIX,
      setSelectionRange: (...selection) => calls.push(selection),
    },
  });
  assert.deepEqual(calls, [[0, 0]]);
});

test('focusing a typed address or an empty field preserves the user cursor and calls the supplied handler', () => {
  for (const value of ['', 'alice' + SUFFIX, 'alice@example.com']) {
    const calls = [];
    let focused = false;
    const input = EmailInput({
      value,
      onFocus: () => {
        focused = true;
      },
    });
    input.props.onFocus({
      currentTarget: {
        value,
        setSelectionRange: (...selection) => calls.push(selection),
      },
    });
    assert.deepEqual(calls, []);
    assert.equal(focused, true);
  }
});

test('editing, clearing and pasting a full email keep the exact user input without appending a domain', () => {
  for (const value of ['', 'alice', 'alice@example.com', 'alice' + SUFFIX]) {
    let actual;
    const input = EmailInput({
      value,
      onChange: (event) => {
        actual = event.currentTarget.value;
      },
    });
    input.props.onChange({ currentTarget: { value } });
    assert.equal(actual, value);
    assert.equal(input.props.value, value);
  }
});

test('a domain alone or malformed address still fails account validation', () => {
  for (const loginId of ['', SUFFIX, 'alice', 'alice@@example.com']) {
    const errors = validateUser(
      { loginId, name: 'Test user', role: 'learner' },
      [],
    );
    assert.ok(errors.some((error) => error.field === 'loginId'));
  }
  const domainOnlyErrors = validateUser(
    { loginId: SUFFIX, name: 'Test user', role: 'learner' },
    [],
  );
  assert.equal(
    domainOnlyErrors.find((error) => error.field === 'loginId')?.message,
    '@より前を入力してください。',
  );
});

test('a syntactically valid changed domain is left for the existing server allowlist to check', () => {
  const errors = validateUser(
    { loginId: 'alice@example.com', name: 'Test user', role: 'learner' },
    [],
  );
  assert.equal(errors.length, 0);
});
