import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import {
  PAGE_PATHS,
  pageForPath,
  accessiblePage,
} from '../../src/navigation/routes.ts';
import {
  reportDisplay,
  reportStage,
  reportMatchesRecord,
} from '../../src/pages/admin/reportDisplay.ts';

test('報告一覧は管理者だけが開ける独立ルートである', () => {
  assert.equal(pageForPath('/admin/reports'), 'reports');
  assert.equal(accessiblePage('reports', 'admin'), 'reports');
  assert.equal(accessiblePage('reports', 'learner'), 'home');
  assert.equal(accessiblePage('reports', null), 'login');
});

test('未保存確認がキャンセルなら移動せず、許可されたときだけ報告一覧へ移動する', async () => {
  const source = production('navigation/usePageRoute.ts');
  const calls = [];
  let proceed;
  const navigation = {
    go: (path) => calls.push(path),
    leave: (callback) => {
      proceed = callback;
    },
  };
  const navigate = source.fn('navigateWithLeave', {
    currentRouter: () => navigation,
  });
  navigate(PAGE_PATHS.reports);
  await Promise.resolve();
  assert.deepEqual(calls, []);
  proceed();
  assert.deepEqual(calls, ['/admin/reports']);
  navigation.leave = null;
  navigate('/home');
  assert.deepEqual(calls, ['/admin/reports', '/home']);
});

test('移動前の保存に失敗した場合は報告一覧へ移動しない', async () => {
  const calls = [];
  const navigate = production('navigation/usePageRoute.ts').fn(
    'navigateWithLeave',
    {
      currentRouter: () => ({
        go: (path) => calls.push(path),
        leave: async () => {
          throw new Error('保存失敗');
        },
      }),
    },
  );
  navigate(PAGE_PATHS.reports);
  await setTimeout(0);
  assert.deepEqual(calls, []);
});

test('件数を押す操作は報告一覧へ移動し、件数更新の操作とは独立する', () => {
  const page = production('components/AdminReportNotice.tsx');
  let opened = 0;
  let refreshed = 0;
  const view = page.fn('ReportCountView', { React })({
    state: { count: 3, phase: 'ready' },
    onOpen: () => opened++,
    onRefresh: () => refreshed++,
  });
  const status = React.Children.toArray(view.props.children)[0];
  const link = React.Children.toArray(status.props.children)[0];
  link.props.onClick();
  assert.equal(opened, 1);
  assert.equal(refreshed, 0);
});

test('未対応の修正報告ボタンは問題追加・編集の修正報告一覧を開く契約へ遷移し、ワークスペース滞在中はイベントで開く', () => {
  const page = production('components/AdminReportNotice.tsx');
  const navigated = [];
  const dispatched = [];
  const oldWindow = globalThis.window;
  try {
    globalThis.window = {
      location: { pathname: '/admin' },
      dispatchEvent: (ev) => dispatched.push(ev.type),
    };
    const openWorkspaceReports = page.fn('openWorkspaceReports', {
      PAGE_PATHS,
      OPEN_WORKSPACE_REPORTS_EVENT: 'sikenbenkyou:open-workspace-reports',
      navigateWithLeave: (path) => navigated.push(path),
    });
    openWorkspaceReports();
    assert.deepEqual(navigated, ['/admin/questions?reports=open']);
    assert.deepEqual(dispatched, []);

    globalThis.window.location.pathname = '/admin/questions';
    openWorkspaceReports();
    assert.deepEqual(navigated, ['/admin/questions?reports=open']);
    assert.deepEqual(dispatched, ['sikenbenkyou:open-workspace-reports']);
  } finally {
    if (oldWindow === undefined) delete globalThis.window;
    else globalThis.window = oldWindow;
  }
});

test('一覧は未対応だけを初期表示し、同じ数値IDでも一次・二次を混同しない', () => {
  const source = production('pages/admin/A12ReportListPage.tsx');
  const reports = [
    {
      report_id: 1,
      question_id: 7,
      exam_type: 'first',
      status: 'open',
      content: '一次報告',
      reported_at: '2026-11-04',
    },
    {
      report_id: 2,
      question_id: 7,
      exam_type: 'second',
      status: 'resolved',
      content: '二次報告',
      reported_at: '2026-11-04',
    },
  ];
  const records = [
    { question_id: 7, exam_type: 'first' },
    { question_id: 7, exam_type: 'second' },
  ];
  const values = [reports, records, '', '', 0, 'open', ''];
  let index = 0;
  const Component = source.fn('A12ReportListPage', {
    React,
    useEffect() {},
    useState: () => [values[index++], () => {}],
    usePreviewAccess: () => ({ onAdmin() {} }),
    LearnerHeader: () => null,
    PermanentDeleteButton: () => null,
    Button: 'button',
    Field: 'div',
    Select: ({ children }) => React.createElement('select', null, children),
    reportDisplay,
    reportStage,
    reportMatchesRecord,
    sourceTitle: (record) => record.exam_type + 'の問題',
    formatNoticeDate: String,
  });
  const html = renderToStaticMarkup(
    Component({ onHome() {}, onMyPage() {}, onExit() {} }),
  );
  assert.ok(html.includes('一次報告'));
  assert.ok(!html.includes('二次報告'));
  assert.ok(html.includes('firstの問題'));
  assert.ok(!html.includes('secondの問題'));
});
