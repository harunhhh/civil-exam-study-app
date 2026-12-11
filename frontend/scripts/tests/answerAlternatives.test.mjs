import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

const server = await createServer({
  root: fileURLToPath(new URL('../../', import.meta.url)),
  server: { middlewareMode: true, hmr: false },
  appType: 'custom',
});
after(() => server.close());
const { default: AnswerAlternatives } = await server.ssrLoadModule(
  '/src/components/AnswerAlternatives.tsx',
);
const render = (answers) =>
  renderToStaticMarkup(createElement(AnswerAlternatives, { answers }));

test('lists multiple alternatives in the response order and retains line breaks', () => {
  const html = render(['ひびわれ', 'クラック\n別の表現']);
  assert.match(html, /<dt>別解<\/dt>/);
  assert.match(html, /list-style:none/);
  assert.ok(html.indexOf('ひびわれ') < html.indexOf('クラック'));
  assert.match(html, /white-space:pre-wrap/);
  assert.ok(html.includes('クラック\n別の表現'));
  assert.equal((html.match(/<li/g) ?? []).length, 2);
});

test('does not show an empty section for unregistered answers or older API responses', () => {
  assert.equal(render([]), '');
  assert.equal(render(undefined), '');
});

test('renders alternative answers as text rather than executable HTML', () => {
  const html = render(['<img src=x onerror="alert(1)">']);
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('<img'));
});
