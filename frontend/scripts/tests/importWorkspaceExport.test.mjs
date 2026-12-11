import assert from 'node:assert/strict';
import { test } from 'node:test';
import { File } from 'node:buffer';
import { csvExportRows } from '../../src/pages/admin/importWorkspaceExport.ts';
import { manualCandidate } from '../../src/pages/admin/importWorkspaceDraft.ts';

function draft() {
  const row = manualCandidate([]);
  row.question.text = '架空の問題';
  row.question.sub_questions[0].text = '架空の問い';
  row.question.blanks[0].correct_answer = '架空の模範解答';
  row.question.exam_section = 'required';
  return row;
}

test('exports all active tabs, including unsaved edits, without changing save state', () => {
  const first = draft();
  const second = draft();
  second.question.number = 2;
  second.deleted = true;
  const third = draft();
  third.question.number = 3;
  third.expected_id = 42;
  third.question.blanks[0].correct_answer = '再編集した解答';
  const original = globalThis.structuredClone([first, second, third]);
  const rows = csvExportRows([first, second, third], {}, []);
  assert.deepEqual(
    rows.map((row) => row.question.number),
    [1, 3],
  );
  assert.equal(rows[1].question.blanks[0].correct_answer, '再編集した解答');
  assert.deepEqual([first, second, third], original);
  assert.throws(() => csvExportRows([second], {}, []), /出力できる問題/);
});

test('preserves metadata and image placement order for saved and pending attachments', () => {
  const row = draft();
  row.csv_source = {
    questions: [{ source: '架空の出典' }],
    answers: { 1: { note: '架空の備考' } },
  };
  row.base_images = {
    problem: [{ image_path: 'images/old.png' }],
    answers: {},
  };
  row.attachments = [
    { galleryId: 'a', target_label: null, image_path: 'images/saved.png' },
    { galleryId: 'b', target_label: null },
    { galleryId: 'b', target_label: '1' },
  ];
  const gallery = [{ id: 'b', file: new File(['dummy'], 'new.png') }];
  const result = csvExportRows([row], {}, gallery)[0];
  assert.equal(result.csv_source, row.csv_source);
  assert.deepEqual(
    result.question.images.map((image) => image.image_path),
    ['images/old.png', 'images/saved.png', 'images/new.png'],
  );
  assert.deepEqual(result.question.blanks[0].images, [
    { image_path: 'images/new.png' },
  ]);
});

test('uses selected format and reports incomplete tabs before requesting export', () => {
  const row = draft();
  row.question.blanks[0].choices = ['架空の模範解答', 'ほかの選択肢'];
  const result = csvExportRows([row], { [row.key]: 'short_answer' }, []);
  assert.equal(result[0].question.blanks[0].choices, null);
  row.question.blanks[0].correct_answer = '';
  assert.throws(() => csvExportRows([row], {}, []), /問題1.*解答記号/);
});

test('does not silently collapse missing images or different pending files sharing a name', () => {
  const first = draft();
  first.attachments = [{ galleryId: 'a', target_label: null }];
  assert.throws(() => csvExportRows([first], {}, []), /画像が見つかりません/);
  const second = draft();
  second.attachments = [{ galleryId: 'b', target_label: null }];
  const gallery = ['a', 'b'].map((id) => ({
    id,
    file: new File([id], 'same.png'),
  }));
  assert.throws(() => csvExportRows([first, second], {}, gallery), /同名/);
});

test('older imported drafts must be reloaded to avoid losing original metadata', () => {
  const row = draft();
  row.key = '1-2023-4';
  assert.throws(() => csvExportRows([row], {}, []), /取り込み直して/);
});

test('save labels are independent of other actions', async () => {
  const { saveButtonLabel } =
    await import('../../src/pages/admin/importWorkspaceExport.ts');
  assert.equal(saveButtonLabel(false, false), 'この問題を保存');
  assert.equal(saveButtonLabel(false, false, true), '保存');
  assert.equal(saveButtonLabel(true, false), '保存中…');
  assert.equal(saveButtonLabel(false, true), '✓ 保存済み');
});

test('downloads question, answer, or both as separate original CSV files', async () => {
  const { csvDownloadFiles } =
    await import('../../src/pages/admin/importWorkspaceExport.ts');
  const data = {
    question_csv: '\ufeff問題,データ',
    answer_csv: '\ufeff答え,データ',
    question_filename: '問題.csv',
    answer_filename: '答え.csv',
  };
  assert.deepEqual(csvDownloadFiles(data, 'question'), [
    { text: data.question_csv, filename: '問題.csv' },
  ]);
  assert.deepEqual(csvDownloadFiles(data, 'answer'), [
    { text: data.answer_csv, filename: '答え.csv' },
  ]);
  assert.deepEqual(csvDownloadFiles(data, 'both'), [
    ...csvDownloadFiles(data, 'question'),
    ...csvDownloadFiles(data, 'answer'),
  ]);
});
