import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

test('LearnerNoticeBadge は管理者や未読0件のときは何も描画しない', () => {
  const source = production('components/LearnerNoticeBadge.tsx');
  // 1. 管理者の場合
  const AdminBadge = source.fn('LearnerNoticeBadge', {
    React,
    useEffect() {},
    useAnnouncementRefresh() {},
    useState: () => [5, () => {}],
    usePreviewAccess: () => ({
      isAdmin: true,
      currentUser: { id: 1, email: 'admin@example.com', role: 'admin' },
    }),
    getAnnouncements: async () => ({ items: [], unread_count: 5 }),
  });
  assert.equal(renderToStaticMarkup(React.createElement(AdminBadge)), '');

  // 2. 未読0件の場合
  const ZeroBadge = source.fn('LearnerNoticeBadge', {
    React,
    useEffect() {},
    useAnnouncementRefresh() {},
    useState: () => [0, () => {}],
    usePreviewAccess: () => ({
      isAdmin: false,
      currentUser: { id: 2, email: 'learner@example.com', role: 'learner' },
    }),
    getAnnouncements: async () => ({ items: [], unread_count: 0 }),
  });
  assert.equal(renderToStaticMarkup(React.createElement(ZeroBadge)), '');
});

test('LearnerNoticeBadge は学習者で未読があるときに未読件数バッジを描画する', () => {
  const source = production('components/LearnerNoticeBadge.tsx');
  const Badge = source.fn('LearnerNoticeBadge', {
    React,
    useEffect() {},
    useAnnouncementRefresh() {},
    useState: () => [3, () => {}],
    usePreviewAccess: () => ({
      isAdmin: false,
      currentUser: { id: 2, email: 'learner@example.com', role: 'learner' },
    }),
    getAnnouncements: async () => ({ items: [], unread_count: 3 }),
  });
  const html = renderToStaticMarkup(React.createElement(Badge));
  assert.ok(html.includes('learner-notice-badge-btn'));
  assert.ok(html.includes('3'));
  assert.ok(html.includes('お知らせ'));
});

test('HomeNoticeBox は未読件数がある場合にバッジを表示する', () => {
  const source = production('components/HomeNoticeBox.tsx');
  let stateCall = 0;
  const mockNotice = {
    announcement_id: 1,
    title: '新しい試験のお知らせ',
    content: '内容です',
    target_audience: 'learners',
    checked: false,
  };
  const checked = {
    ...mockNotice,
    announcement_id: 2,
    title: '確認済みの通知',
    checked: true,
  };
  const firstPage = { items: [checked, mockNotice], unread_count: 4 };

  const Component = source.fn('HomeNoticeBox', {
    React,
    useId: () => 'notice-badge-test',
    useEffect() {},
    useRef: (val) => ({ current: val }),
    useState: () => {
      stateCall++;
      // 1: latest
      if (stateCall === 1) return [checked, () => {}];
      // 2: unreadCount
      if (stateCall === 2) return [4, () => {}];
      // 3: loading
      if (stateCall === 3) return [false, () => {}];
      // 4: error
      if (stateCall === 4) return [false, () => {}];
      // 5: retry
      if (stateCall === 5) return [0, () => {}];
      // 6: open
      if (stateCall === 6) return [false, () => {}];
      // 7: starting
      if (stateCall === 7) return [false, () => {}];
      // 12: firstPage
      if (stateCall === 12) return [firstPage, () => {}];
      // 8: startError
      return ['', () => {}];
    },
    useAnnouncementRefresh: () => {},
    usePageRoute: () => ({ location: '/home', go() {} }),
    getAnnouncements: async () => ({ items: [mockNotice], unread_count: 4 }),
    startAnnouncementPractice: async () => {},
    Button: 'button',
    DialogHeader: () => null,
    MascotNotice: () => null,
    OpenReportList: () => null,
  });

  const html = renderToStaticMarkup(
    React.createElement(Component, { canCheck: true, onPractice() {} }),
  );
  assert.ok(html.includes('home-notice-unread-badge'));
  assert.ok(html.includes('未読 4件'));
  assert.ok(html.includes('（未読 4件）'));
  assert.ok(html.includes(mockNotice.title));
  assert.ok(!html.includes(checked.title));
});
