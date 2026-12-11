import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  PAGE_PATHS,
  pageForPath,
  accessiblePage,
} from '../../src/navigation/routes.ts';
import { BrowserRouter } from '../../src/navigation/browserRouter.ts';
function browser() {
  const target = new globalThis.EventTarget();
  const entries = [{ url: '/home', state: null }];
  let position = 0;
  const location = {
    pathname: '/home',
    search: '',
    href: 'http://test/home',
    reload() {},
  };
  function update() {
    const url = new globalThis.URL(entries[position].url, 'http://test');
    Object.assign(location, {
      pathname: url.pathname,
      search: url.search,
      href: url.href,
    });
  }
  const history = {
    get state() {
      return entries[position].state;
    },
    get length() {
      return entries.length;
    },
    replaceState(state, _, url) {
      entries[position] = { state, url };
      update();
    },
    pushState(state, _, url) {
      entries.splice(position + 1);
      entries.push({ state, url });
      position++;
      update();
    },
    go(delta) {
      globalThis.queueMicrotask(() => {
        const next = position + delta;
        if (next < 0 || next >= entries.length) return;
        position = next;
        update();
        target.dispatchEvent(new globalThis.Event('popstate'));
      });
    },
  };
  return Object.assign(target, { location, history });
}
const settled = () =>
  new Promise((resolve) => globalThis.setImmediate(resolve));
test('all paths are distinct and resolve exactly including trailing slash', () => {
  assert.equal(
    new Set(Object.values(PAGE_PATHS)).size,
    Object.keys(PAGE_PATHS).length,
  );
  for (const [page, path] of Object.entries(PAGE_PATHS)) {
    assert.equal(pageForPath(path), page);
    assert.equal(pageForPath(path + '/'), page);
  }
  for (const path of ['/', '/other', '/admin/users/123', '/register'])
    assert.equal(pageForPath(path), null);
});
test('protected pages require login and admin pages require admin', () => {
  for (const page of Object.keys(PAGE_PATHS)) {
    assert.equal(accessiblePage(page, null), 'login');
    if (PAGE_PATHS[page].startsWith('/admin'))
      assert.equal(accessiblePage(page, 'learner'), 'home');
  }
  assert.equal(accessiblePage(pageForPath('/register'), null), 'login');
  assert.equal(accessiblePage('login', 'admin'), 'home');
  assert.equal(accessiblePage('users', 'admin'), 'users');
});
test('push replace back forward synchronize without duplicate entries', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  const seen = [];
  router.subscribe(() => seen.push(router.snapshot()));
  router.go('/admin');
  router.go('/admin/users');
  router.go('/admin/users');
  assert.equal(win.history.length, 3);
  win.history.go(-1);
  await settled();
  assert.equal(router.snapshot(), '/admin');
  win.history.go(1);
  await settled();
  assert.equal(router.snapshot(), '/admin/users');
  router.go('/login', true);
  assert.equal(win.history.length, 3);
  assert.deepEqual(seen, [
    '/admin',
    '/admin/users',
    '/admin',
    '/admin/users',
    '/login',
  ]);
});
test('cancelled back preserves screen URL and forward history', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  router.subscribe(() => {});
  router.go('/admin');
  router.go('/admin/users');
  let checked = 0;
  router.leave = () => {
    checked++;
  };
  win.history.go(-1);
  await settled();
  assert.equal(checked, 1);
  assert.equal(router.snapshot(), '/admin/users');
  assert.equal(win.location.pathname, '/admin/users');
  router.leave = (proceed) => proceed();
  win.history.go(-1);
  await settled();
  assert.equal(router.snapshot(), '/admin');
  win.history.go(1);
  await settled();
  assert.equal(router.snapshot(), '/admin/users');
});
test('back waits for existing asynchronous save action', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  router.subscribe(() => {});
  router.go('/practice?grade=2');
  let finish;
  let called = 0;
  router.leave = async (proceed) => {
    called++;
    await new Promise((resolve) => {
      finish = resolve;
    });
    proceed();
  };
  win.history.go(-1);
  await settled();
  assert.equal(router.snapshot(), '/practice?grade=2');
  assert.equal(win.location.pathname, '/practice');
  finish();
  await settled();
  assert.equal(called, 1);
  assert.equal(router.snapshot(), '/home');
});
test('logout while save pending prevents stale navigation', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  router.subscribe(() => {});
  router.go('/practice?grade=2');
  let finish;
  router.leave = async (proceed) => {
    await new Promise((resolve) => {
      finish = resolve;
    });
    proceed();
  };
  win.history.go(-1);
  await settled();
  router.go('/login', true);
  finish();
  await settled();
  assert.equal(router.snapshot(), '/login');
});

test('failed save keeps the original URL and permits a later retry', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  router.subscribe(() => {});
  router.go('/practice?grade=2');
  router.leave = async () => {
    throw new Error('offline');
  };
  win.history.go(-1);
  await settled();
  assert.equal(router.snapshot(), '/practice?grade=2');
  assert.equal(win.location.pathname, '/practice');
  router.leave = (proceed) => proceed();
  win.history.go(-1);
  await settled();
  assert.equal(router.snapshot(), '/home');
});
test('multi-entry back uses the destination index and preserves forward', async () => {
  const win = browser();
  const router = new BrowserRouter(win);
  router.subscribe(() => {});
  router.go('/admin');
  router.go('/admin/users');
  router.go('/mypage');
  router.leave = (proceed) => proceed();
  win.history.go(-2);
  await settled();
  assert.equal(router.snapshot(), '/admin');
  win.history.go(2);
  await settled();
  assert.equal(router.snapshot(), '/mypage');
});
