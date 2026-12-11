import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  manualCandidate,
  closeWorkspaceTab,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
import { rememberSavedImageUsage } from '../../src/pages/admin/workspaceImageUsage.ts';

const page = workspaceProduction('WorkspaceRecordsDialog');

for (const first of [true, false]) {
  test(`${first ? '一次' : '二次大問'}は保存の完了まで閉じず、失敗時もタブを残す`, async () => {
    for (const fail of [false, true]) {
      const candidate = manualCandidate([]);
      candidate.question.blanks = [{ label: '1' }, { label: '2' }];
      if (first)
        candidate.first_exam = {
          id: 0,
          text: '問題',
          choice_1: 'a',
          choice_2: 'b',
          choice_3: 'c',
          choice_4: 'd',
        };
      let resolveSave;
      let rejectSave;
      const pending = new Promise((resolve, reject) => {
        resolveSave = resolve;
        rejectSave = reject;
      });
      const closed = [];
      const context = {
        candidate,
        question: candidate.question,
        registered: false,
        data: { candidates: [candidate] },
        gallery: [],
        firstExamRecords: [],
        window: { confirm: () => true },
        formatEraYear: String,
        setError() {},
        setNotice() {},
        formatOf() {},
        prepareCandidate: (row) => row,
        run: async (_message, action) => {
          try {
            await action();
          } catch {
            // The page's run helper reports failures without closing the tab.
          }
        },
        SAVE_MESSAGE: '保存',
        prepareFirstExamImages: async () => ({
          paths: [],
          savedAttachments: [],
          choiceImages: {},
        }),
        uploadFirstExamImage() {},
        createFirstExamQuestion: () => pending,
        registerCandidate: (row) => {
          assert.deepEqual(
            row.question.blanks.map((blank) => blank.label),
            ['1', '2'],
          );
          return pending;
        },
        reloadFirstExamRecords: async () => {},
        candidateFromFirstExam: () => candidate,
        acceptSavedCandidate: (row) => row,
        finishSavedTab: (row) => closed.push(row),
      };
      const saving = page.fn('register', context)();
      await Promise.resolve();
      assert.equal(closed.length, 0);
      if (fail) rejectSave(new Error('保存失敗'));
      else resolveSave({ number: 1 });
      await saving;
      assert.equal(closed.length, fail ? 0 : 1);
    }
  });
}

test('自動で閉じても他の下書きと画像の保存済み使用先を保持する', () => {
  const row = manualCandidate([]);
  row.expected_id = 7;
  row.attachments = [
    { galleryId: 'image', target_label: null, image_path: 'images/saved.png' },
  ];
  const other = manualCandidate([]);
  other.question.text = '未保存';
  const state = {
    data: { candidates: [row, other], total: 2 },
    gallery: [{ id: 'image' }],
    saved: [row.key],
    formats: { [row.key]: 'text', [other.key]: 'text' },
  };
  const context = {
    data: state.data,
    requestAnimationFrame: (callback) => callback(),
    window: {
      scrollTo: (value) => {
        state.scroll = value;
      },
    },
    selectedIndex: 0,
    closeWorkspaceTab,
    rememberSavedImageUsage,
    rememberClosedTab() {},
    setSubNumber() {},
    setExplanationImageLabel() {},
    setEditingReportId() {},
    setCurrent: (value) => {
      state.current = value;
    },
  };
  for (const [setter, key] of [
    ['setData', 'data'],
    ['setGallery', 'gallery'],
    ['setSaved', 'saved'],
    ['setFormats', 'formats'],
  ]) {
    context[setter] = (update) => {
      state[key] = update(state[key]);
    };
  }
  page.fn('finishSavedTab', context)(row);
  assert.deepEqual(state.data.candidates, [other]);
  assert.equal(state.data.total, 1);
  assert.equal(state.current, 0);
  assert.equal(state.gallery[0].saved_usages.length, 1);
  assert.deepEqual(state.saved, []);
  assert.deepEqual(Object.keys(state.formats), [other.key]);
  assert.equal(row.expected_id, 7);
  assert.deepEqual(state.scroll, { top: 0, behavior: 'instant' });
});
