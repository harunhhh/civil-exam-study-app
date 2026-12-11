import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  manualCandidate,
  closeWorkspaceTab,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
import { rememberSavedImageUsage } from '../../src/pages/admin/workspaceImageUsage.ts';

const page = workspaceProduction('WorkspaceRecordsDialog');
function fixture() {
  const first = manualCandidate([]);
  const second = manualCandidate([first]);
  first.question.text = '未保存の本文';
  first.attachments = [{ galleryId: 'image', target_label: null }];
  const context = {
    data: { candidates: [first, second], total: 2 },
    candidate: first,
    selectedIndex: 0,
    closedTabs: [],
    saved: [],
    gallery: [{ id: 'image', file: { name: 'test.png' } }],
    formats: { [first.key]: 'choice', [second.key]: 'short_answer' },
    working: { current: false },
    window: { confirm: () => true, scrollTo() {} },
    requestAnimationFrame: (callback) => callback(),
    checkpoint() {},
    closeWorkspaceTab,
    rememberSavedImageUsage,
    setSubNumber() {},
    setExplanationImageLabel() {},
    setEditingReportId() {},
  };
  for (const [setter, key] of [
    ['setData', 'data'],
    ['setClosedTabs', 'closedTabs'],
    ['setSaved', 'saved'],
    ['setGallery', 'gallery'],
    ['setFormats', 'formats'],
    ['setCurrent', 'current'],
    ['setError', 'error'],
    ['setNotice', 'notice'],
  ])
    context[setter] = (value) => {
      context[key] = typeof value === 'function' ? value(context[key]) : value;
    };
  for (const name of [
    'rememberClosedTab',
    'closeQuestionTab',
    'finishSavedTab',
    'reopenClosedTab',
  ])
    context[name] = page.fn(name, context);
  return { first, second, context };
}

test('閉じた順の逆に一問ずつ戻し、他の下書き・形式・画像配置を保持する', () => {
  const { first, second, context: ctx } = fixture();
  ctx.closeQuestionTab(first.key);
  ctx.candidate = second;
  ctx.closeQuestionTab(second.key);
  assert.equal(ctx.closedTabs.length, 2);
  assert.equal(ctx.data.candidates.length, 0);
  ctx.reopenClosedTab();
  assert.deepEqual(ctx.data.candidates, [second]);
  assert.equal(ctx.closedTabs.length, 1);
  ctx.gallery = [];
  ctx.reopenClosedTab();
  assert.deepEqual(ctx.data.candidates, [first, second]);
  assert.equal(ctx.current, 0);
  assert.equal(ctx.data.total, 2);
  assert.equal(ctx.data.candidates[0].question.text, '未保存の本文');
  assert.equal(ctx.gallery[0].id, 'image');
  assert.equal(ctx.data.candidates[0].attachments[0].galleryId, 'image');
  assert.equal(ctx.formats[first.key], 'choice');
  assert.equal(ctx.saved.includes(first.key), false);
});

test('保存後に自動で閉じたタブは保存結果・ID・登録済み状態を戻す', () => {
  const { first, context: ctx } = fixture();
  const saved = {
    ...first,
    expected_id: 7,
    saved_in_workspace: true,
    attachments: [
      {
        galleryId: 'image',
        target_label: null,
        image_path: 'images/saved.png',
      },
    ],
  };
  ctx.finishSavedTab(saved);
  assert.equal(ctx.closedTabs.length, 1);
  ctx.reopenClosedTab();
  assert.equal(ctx.data.candidates[0].expected_id, 7);
  assert.equal(
    ctx.data.candidates[0].attachments[0].image_path,
    'images/saved.png',
  );
  assert.equal(ctx.saved.includes(first.key), true);
  assert.equal(ctx.gallery[0].saved_usages.length, 1);
});

test('既に同じ問題が開かれていると上書きせず既存タブを選び、次の復元へ進める', () => {
  const { first, second, context: ctx } = fixture();
  const saved = { ...first, expected_id: 7 };
  ctx.finishSavedTab(saved);
  const open = {
    ...saved,
    key: 'another-key',
    question: { ...saved.question, text: '現在の編集' },
  };
  ctx.data.candidates.push(open);
  ctx.reopenClosedTab();
  assert.deepEqual(ctx.data.candidates, [second, open]);
  assert.equal(open.question.text, '現在の編集');
  assert.equal(ctx.closedTabs.length, 0);
  assert.equal(ctx.current, 1);
  assert.match(ctx.notice, /既に開いている/);
});

test('保存中・確認キャンセル・復元対象なしでは変更しない', () => {
  const { first, context: ctx } = fixture();
  ctx.reopenClosedTab();
  ctx.window.confirm = () => false;
  ctx.closeQuestionTab(first.key);
  assert.equal(ctx.closedTabs.length, 0);
  assert.equal(ctx.data.candidates.length, 2);
  ctx.window.confirm = () => true;
  ctx.closeQuestionTab(first.key);
  ctx.working.current = true;
  ctx.reopenClosedTab();
  assert.equal(ctx.closedTabs.length, 1);
  assert.equal(ctx.data.candidates.length, 1);
});
