import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

test('OpenReportList は初期レンダリングで閲覧専用バッジと見出しを表示する', () => {
  const source = production('components/OpenReportList.tsx');
  const Component = source.fn('OpenReportList', {
    React,
    useEffect() {},
    useState: (initial) => [initial, () => {}],
    getOpenReports: async () => [],
    reportDisplay: (body) => ({
      target: '本文',
      categories: '誤字',
      detail: body,
    }),
    reportStage: () => 'second',
    formatNoticeDate: (d) => d || '',
    Button: 'button',
  });

  const html = renderToStaticMarkup(React.createElement(Component));
  assert.ok(html.includes('問題修正の報告'));
  assert.ok(html.includes('閲覧専用'));
  assert.ok(html.includes('open-report-pane'));
  // 編集や削除のボタン・入力欄が含まれないこと（閲覧専用）
  assert.ok(!html.includes('編集'));
  assert.ok(!html.includes('削除'));
});

test('OpenReportList は報告一覧がある場合にタイトルや指摘箇所を表示する', () => {
  const source = production('components/OpenReportList.tsx');
  const mockReports = [
    {
      report_id: 10,
      question_id: 5,
      question_title: '2次試験 令和6年・第5問',
      content: JSON.stringify({
        target: '解説',
        categories: ['誤植'],
        detail: '単位が抜けています',
      }),
      reported_at: '2026-11-06T10:00:00Z',
      status: 'open',
    },
  ];

  let stateCall = 0;
  const Component = source.fn('OpenReportList', {
    React,
    useEffect() {},
    useState: () => {
      stateCall++;
      // reports state: mockReports
      if (stateCall === 1) return [mockReports, () => {}];
      // error state: false
      if (stateCall === 2) return [false, () => {}];
      // retry state: 0
      return [0, () => {}];
    },
    getOpenReports: async () => [],
    reportDisplay: () => ({
      target: '解説',
      categories: '誤植',
      detail: '単位が抜けています',
    }),
    reportStage: () => 'second',
    formatNoticeDate: () => '2026/11/06 10:00',
    Button: 'button',
  });

  const html = renderToStaticMarkup(React.createElement(Component));
  assert.ok(html.includes('2次試験 令和6年・第5問'));
  assert.ok(html.includes('解説'));
  assert.ok(html.includes('誤植'));
  assert.ok(html.includes('単位が抜けています'));
});

test('A12ReportListPage は未対応の報告に「対応完了にする」ボタンを表示する', () => {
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
  ];
  const records = [{ question_id: 7, exam_type: 'first' }];
  // useState calls:
  // 1: reports
  // 2: records
  // 3: error
  // 4: recordError
  // 5: retry
  // 6: status
  // 7: stage
  // 8: notice
  // 9: resolvingId
  const values = [reports, records, '', '', 0, 'open', '', '', null];
  let index = 0;
  const Component = source.fn('A12ReportListPage', {
    React,
    useEffect() {},
    useState: () => [values[index++], () => {}],
    usePreviewAccess: () => ({ onAdmin() {} }),
    LearnerHeader: () => null,
    PermanentDeleteButton: () => null,
    FloatingNotice: () => null,
    Button: 'button',
    Field: 'div',
    Select: 'select',
    getAdminReports: async () => ({ items: [] }),
    getQuestionsByIds: async () => [],
    resolveReport: async () => {},
    sourceTitle: () => '令和6年・第1問',
    reportStage: () => 'first',
    reportMatchesRecord: () => true,
    reportDisplay: () => ({ target: '本文', categories: '', detail: '詳細' }),
    formatNoticeDate: () => '2026/11/04',
  });

  const html = renderToStaticMarkup(
    React.createElement(Component, { onAdmin() {}, onEditQuestion() {} }),
  );
  assert.ok(html.includes('対応完了にする'));
  assert.ok(html.includes('この問題を編集'));
});
