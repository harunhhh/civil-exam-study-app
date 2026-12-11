import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { userInitial } from '../../src/utils/userInitial.ts';
import { production } from '../ast-test-helpers.mjs';

test('登録名の先頭の1文字を取り出し、空や旧APIには人を表示する', () => {
  for (const [name, expected] of [
    ['山田 太郎', '山'],
    ['山田 花子', '山'],
    ['  Alice', 'A'],
    ['𠮷田', '𠮷'],
    ['👩‍💻太郎', '👩‍💻'],
    ['e\u0301ric', 'e\u0301'],
    ['', '人'],
    ['　 ', '人'],
    [null, '人'],
    [undefined, '人'],
  ])
    assert.equal(userInitial(name), expected);
});

const source = production('components/LearnerHeader.tsx');
function render(name) {
  const Header = source.fn('LearnerHeader', {
    React,
    useRef: React.useRef,
    useEffect: React.useEffect,
    usePreviewAccess: () => ({
      isAdmin: false,
      currentUser: {
        id: 1,
        email: 'demo@example.com',
        role: 'learner',
        name,
      },
      onAdmin() {},
    }),
    userInitial,
    LocalImage: () => null,
    AdminReportNotice: () => null,
  });
  return renderToStaticMarkup(
    React.createElement(Header, {
      activePage: 'home',
      onHome() {},
      onMyPage() {},
      onExit() {},
    }),
  );
}

test('実際のヘッダーはアイコンの文字だけ変わり、メール・ボタン・構造を保つ', () => {
  const baseline = render(undefined);
  const named = render('山田 太郎');
  assert(
    named.includes('<span class="account-avatar" aria-hidden="true">山</span>'),
  );
  assert.equal(named.replace('>山</span>', '>人</span>'), baseline);
  assert(named.includes('demo@example.com'));
  assert(named.includes('ログイン中'));
});

test('名前の文字はHTMLとして解釈しない', () => {
  assert(render('<script>').includes('>&lt;</span>'));
  assert(!render('<script>').includes('<script>'));
});
