import { workspaceProduction } from '../workspace-test-helpers.mjs';
import { production } from '../ast-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  reportStage,
  reportMatchesRecord,
  reportsForSub,
} from '../../src/pages/admin/reportDisplay.ts';

const first = {
  report_id: 1,
  question_id: 7,
  exam_type: 'first',
  content: '図表の確認',
  status: 'open',
};
const second = { ...first, report_id: 2, exam_type: 'second' };
test('報告一覧の編集ボタンは一次問題を二次用の編集処理へ渡さない', () => {
  const page = workspaceProduction('WorkspaceReportsDialog');
  const handler = page.nodes.find(
    (node) =>
      page.ts.isArrowFunction(node) &&
      node.getText(page.source).includes('if (reportedRecord.deleted_at)'),
  );
  let opened;
  const reportedRecord = { question_id: 7, exam_type: 'first' };
  page.evaluate(handler, {
    reportedRecord,
    selectedReport: first,
    openFirstExamReport: (record, report) => {
      opened = [record, report];
    },
    openRecord: () => assert.fail('一次問題を二次用の編集処理へ渡した'),
    reportsDialog: { current: null },
  })();
  assert.deepEqual(opened, [reportedRecord, first]);
});
test('本文に識別文字がない一次報告もAPIの試験種別を使い、明示された種別を優先する', () => {
  assert.equal(reportStage(first), 'first');
  assert.equal(
    reportStage({ ...second, content: '[1次試験]という表記について' }),
    'second',
  );
  assert.equal(
    reportStage({ question_id: 7, first_exam_question_id: 7, content: '' }),
    'first',
  );
  assert.equal(reportStage({ question_id: 7, content: '[1次試験]' }), 'first');
  assert.equal(reportStage({ question_id: 7, content: '' }), 'second');
});
test('同じ問題IDの報告一覧・小問別表示は一次と二次を混同しない', () => {
  const records = [{ question_id: 7 }, { question_id: 7, exam_type: 'first' }];
  assert.equal(
    records.find((row) => reportMatchesRecord(first, row)),
    records[1],
  );
  assert.equal(
    records.find((row) => reportMatchesRecord(second, row)),
    records[0],
  );
  assert.deepEqual(reportsForSub([first, second], 7, { blanks: [] }, null), [
    second,
  ]);
  assert.deepEqual(
    reportsForSub([first, second], 7, { blanks: [] }, null, 'first'),
    [first],
  );
});
test('一次報告の編集は表示用レコードではなく元の一次問題を取得して開く', async () => {
  const page = workspaceProduction('WorkspaceReportsDialog');
  const original = {
    id: 7,
    updated_at: 'original-version',
    choice_1: 'fixture',
    image_files: ['images/fixture.png'],
  };
  const opened = [];
  let selectedReport;
  let closed = false;
  await page.fn('openFirstExamReport', {
    run: async (_, fn) => fn(),
    getFirstExamQuestion: async (id) => {
      assert.equal(id, 7);
      return original;
    },
    openFirstExamRecord: (item) => opened.push(item),
    setEditingReportId: (id) => {
      selectedReport = id;
    },
    reportsDialog: {
      current: {
        close: () => {
          closed = true;
        },
      },
    },
  })({ question_id: 7, exam_type: 'first' }, first);
  assert.deepEqual(opened, [original]);
  assert.equal(selectedReport, first.report_id);
  assert.equal(closed, true);
});
test('削除済み一次問題や取得失敗時は編集タブを開かず、エラーを処理へ返す', async () => {
  const page = workspaceProduction('WorkspaceReportsDialog');
  for (const failure of [false, true]) {
    let opened = false;
    await assert.rejects(
      page.fn('openFirstExamReport', {
        run: async (_, fn) => fn(),
        getFirstExamQuestion: async () => {
          if (failure) throw new Error('取得失敗');
          return { id: 7, deleted_at: 'deleted' };
        },
        openFirstExamRecord: () => {
          opened = true;
        },
      })({ question_id: 7 }, first),
      failure ? /取得失敗/ : /削除済み/,
    );
    assert.equal(opened, false);
  }
});

test('A12修正報告一覧で「この問題を編集」を押すと該当報告とレコードが編集処理へ渡される', () => {
  const page = production('pages/admin/A12ReportListPage.tsx');
  assert.ok(page.source.text.includes('この問題を編集'));
  assert.ok(
    page.source.text.includes('props.onEditQuestion?.(report, record)'),
  );
});
