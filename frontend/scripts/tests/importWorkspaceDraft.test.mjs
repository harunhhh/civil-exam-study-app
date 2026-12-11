import { File } from 'node:buffer';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  manualCandidate,
  nextBlank,
  placeAttachment,
  prepareCandidate,
  formatOf,
} from '../../src/pages/admin/importWorkspaceDraft.ts';

function draft() {
  const row = manualCandidate([]);
  row.question.text = '架空のコンクリート施工の問題';
  row.question.sub_questions[0].text = '目的を記述しなさい';
  row.question.blanks[0].correct_answer = '架空の模範解答';
  return row;
}
test('manual creation preserves grade/year and assigns a free next question/answer number', () => {
  const first = draft();
  first.question.grade = 1;
  first.question.year = 2025;
  first.question.number = 5;
  const second = manualCandidate([first]);
  assert.deepEqual(
    [second.question.grade, second.question.year, second.question.number],
    [1, 2025, 6],
  );
  assert.notEqual(first.key, second.key);
  assert.equal(second.question.blanks[0].sub_question_number, 1);
  assert.equal(
    nextBlank([...first.question.blanks, { label: '2' }], 2).label,
    '3',
  );
});
test('two problem images and the same image on two explanation targets remain independent', () => {
  const row = draft();
  row.attachments = placeAttachment(row, 'a', null);
  row.attachments = placeAttachment(row, 'b', null);
  row.attachments = placeAttachment(row, 'a', '1');
  row.attachments = placeAttachment(row, 'a', '2');
  assert.equal(row.attachments.length, 4);
  row.attachments = placeAttachment(row, 'a', '1');
  assert.equal(row.attachments.length, 4);
  assert.equal(
    row.attachments.filter((item) => item.target_label === null).length,
    2,
  );
});
test('drag ordering changes only the destination and dropping onto itself does nothing', () => {
  const row = draft();
  row.attachments = [
    { galleryId: 'a', target_label: null },
    { galleryId: 'c', target_label: '1' },
    { galleryId: 'b', target_label: null },
  ];
  row.attachments = placeAttachment(row, 'b', null, 'a');
  assert.deepEqual(
    row.attachments
      .filter((item) => item.target_label === null)
      .map((item) => item.galleryId),
    ['b', 'a'],
  );
  assert.deepEqual(
    row.attachments.filter((item) => item.target_label === '1'),
    [{ galleryId: 'c', target_label: '1' }],
  );
  assert.deepEqual(placeAttachment(row, 'b', null, 'b'), row.attachments);
});
test('choice mode preserves API compatibility and requires a correct choice', () => {
  const row = draft();
  row.question.sub_questions[0].text = '適切なものは{{1}}';
  row.question.blanks[0].choices = ['架空の模範解答', '別の選択肢'];
  assert.equal(formatOf(row.question), 'choice');
  const prepared = prepareCandidate(row, 'choice');
  assert.equal(prepared.question.question_type, 'fill_in');
  assert.equal(prepared.question.blanks[0].choices.length, 2);
  row.question.blanks[0].choices = ['無関係', '別の選択肢'];
  assert.throws(() => prepareCandidate(row, 'choice'), /正答も含め/);
});
test('fill-in hides/removes choices while preserving draft data', () => {
  const row = draft();
  row.question.sub_questions[0].text = '{{1}}';
  row.question.blanks[0].choices = ['架空の模範解答', '別解'];
  const prepared = prepareCandidate(row, 'fill_in');
  assert.equal(prepared.question.blanks[0].choices, null);
  assert.equal(row.question.blanks[0].choices.length, 2);
});
test('invalid markers and duplicate choices fail, while empty model answers can be saved', () => {
  const row = draft();
  assert.throws(() => prepareCandidate(row, 'fill_in'), /解答記号/);
  row.question.sub_questions[0].text = '{{1}}';
  row.question.blanks[0].choices = ['架空の模範解答', '架空の模範解答'];
  assert.throws(() => prepareCandidate(row, 'choice'), /重複/);
  row.question.blanks[0].correct_answer = '  ';
  assert.equal(
    prepareCandidate(row, 'short_answer').question.blanks[0].correct_answer,
    '',
  );
});
test('text normalization on save retains multiple alternatives and removes only empty lines', () => {
  const row = draft();
  row.question.blanks[0].alt_answers = [' 別解1 ', '', '別解2'];
  row.question.blanks[0].key_points = ['ポイント1', '', 'ポイント2'];
  const prepared = prepareCandidate(row, 'short_answer');
  assert.deepEqual(prepared.question.blanks[0].alt_answers, ['別解1', '別解2']);
  assert.deepEqual(prepared.question.blanks[0].key_points, [
    'ポイント1',
    'ポイント2',
  ]);
  assert.equal(row.question.blanks[0].alt_answers.length, 3);
});
test('image limits apply independently to problem/explanation targets and unique files', () => {
  const row = draft();
  row.attachments = Array.from({ length: 21 }, (_, i) => ({
    galleryId: String(i),
    target_label: null,
  }));
  assert.throws(() => prepareCandidate(row, 'short_answer'), /20枚/);
  row.attachments = Array.from({ length: 20 }, (_, i) => ({
    galleryId: String(i),
    target_label: null,
  }));
  row.attachments.push(
    ...Array.from({ length: 20 }, (_, i) => ({
      galleryId: String(i),
      target_label: '1',
    })),
  );
  assert.equal(prepareCandidate(row, 'short_answer').attachments.length, 40);
  row.question.blanks.push({ ...row.question.blanks[0], label: '2' });
  row.attachments = Array.from({ length: 41 }, (_, i) => ({
    galleryId: String(i),
    target_label: i < 20 ? null : i < 40 ? '1' : '2',
  }));
  assert.throws(() => prepareCandidate(row, 'short_answer'), /40枚/);
});

test('drag scroll follows the viewport edge, stops in the middle, and ignores off-screen coordinates', async () => {
  const { dragScrollSpeed } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  assert.ok(dragScrollSpeed(10, 800) < 0);
  assert.ok(dragScrollSpeed(790, 800) > 0);
  assert.equal(dragScrollSpeed(400, 800), 0);
  assert.equal(dragScrollSpeed(-1, 800), 0);
  assert.equal(dragScrollSpeed(801, 800), 0);
  assert.equal(dragScrollSpeed(1, 0), 0);
});
test('a PDF cannot overwrite a CSV picker and uppercase extensions are accepted', async () => {
  const { validateImportFiles } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  assert.throws(
    () =>
      validateImportFiles(
        [new File(['pdf'], 'problem.pdf')],
        '.csv',
        '問題CSV',
      ),
    /以前の選択内容は保持/,
  );
  assert.doesNotThrow(() =>
    validateImportFiles([new File(['csv'], 'QUESTION.CSV')], '.csv', '問題CSV'),
  );
});
test('CSV mismatch summary deduplicates answer rows while retaining grade/year and question numbers', async () => {
  const { summarizeCsvMismatch } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const error =
    'CSVの対応を確認してください。\n答え.csv:2: 問題 CSV に 1級 2020 問題2 がありません。\n答え.csv:3: 問題 CSV に 1級 2020 問題2 がありません。\n答え.csv:4: 問題 CSV に 1級 2020 問題3 がありません。';
  const summary = summarizeCsvMismatch(error);
  assert.match(summary, /1級・令和2年度（2020）の問題2・3/);
  assert.equal(summary.includes('答え.csv:3'), false);
  assert.match(summary, /同じ級・年度/);
  assert.equal(summarizeCsvMismatch('接続エラー'), '接続エラー');
});

test('saving retains ID/version and image paths for later edits and image reordering', async () => {
  const { acceptSavedCandidate } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.attachments = [
    { galleryId: 'a', target_label: null },
    { galleryId: 'b', target_label: null },
  ];
  const saved = acceptSavedCandidate(row, {
    question_id: 51,
    version: 2,
    import_attachments: [
      { target_label: null, image_path: 'images/a.png' },
      { target_label: null, image_path: 'images/b.png' },
    ],
  });
  assert.equal(saved.expected_id, 51);
  assert.equal(saved.question.version, 2);
  assert.equal(saved.saved_in_workspace, true);
  saved.attachments = placeAttachment(saved, 'b', null, 'a');
  assert.equal(saved.attachments[0].image_path, 'images/b.png');
  saved.question.text += '修正';
  const resaved = acceptSavedCandidate(saved, {
    question_id: 51,
    version: 3,
    import_attachments: [],
  });
  assert.equal(resaved.attachments.length, 2);
  assert.equal(resaved.question.version, 3);
});
test('deleting an added answer removes only its marker, explanation and image bindings', async () => {
  const { removeDraftParts } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.question.blanks.push({ ...row.question.blanks[0], label: 'イ' });
  row.question.sub_questions[0].text = '答えは{{1}}と{{イ}}';
  row.explanations = { 1: '残す解説', イ: '消す解説' };
  row.attachments = [
    { galleryId: 'a', target_label: 'イ' },
    { galleryId: 'a', target_label: null },
  ];
  const next = removeDraftParts(row, ['イ']);
  assert.equal(next.question.blanks.length, 1);
  assert.equal(next.question.sub_questions[0].text, '答えは{{1}}と');
  assert.deepEqual(next.explanations, { 1: '残す解説' });
  assert.deepEqual(next.attachments, [{ galleryId: 'a', target_label: null }]);
});
test('imported or saved subquestions can be removed from a draft without mutating the original', async () => {
  const { removeDraftParts } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.question.sub_questions.push({ number: 2, text: '{{2}}' });
  row.question.blanks.push({
    ...row.question.blanks[0],
    label: '2',
    sub_question_number: 2,
  });
  const next = removeDraftParts(row, ['2'], 2);
  assert.equal(next.question.sub_questions.length, 1);
  assert.equal(next.question.blanks.length, 1);
  assert.equal(removeDraftParts(next, ['1']).question.blanks.length, 0);
  row.protected_labels = ['2'];
  assert.equal(removeDraftParts(row, ['2'], 2).question.blanks.length, 1);
  assert.equal(row.question.blanks.length, 2);
});

test('retained CSV files keep their bytes and identity when PDF files are subsequently selected', async () => {
  const { retainImportFiles } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const question = new File(['grade,year\n1,2020'], 'question.csv', {
    type: 'text/csv',
  });
  const answer = new File(['grade,year\n1,2020'], 'answer.csv', {
    type: 'text/csv',
  });
  const questionFiles = await retainImportFiles([question], '.csv', '問題CSV');
  const answerFiles = await retainImportFiles([answer], '.csv', '答えCSV');
  const savedQuestion = questionFiles[0];
  const savedAnswer = answerFiles[0];
  const pdfFiles = await retainImportFiles(
    [new File(['%PDF dummy'], 'problem.pdf')],
    '.pdf',
    '問題PDF',
  );
  assert.notEqual(savedQuestion, question);
  assert.equal(questionFiles[0], savedQuestion);
  assert.equal(answerFiles[0], savedAnswer);
  assert.equal(await savedQuestion.text(), 'grade,year\n1,2020');
  assert.equal(await savedAnswer.text(), 'grade,year\n1,2020');
  assert.equal(await pdfFiles[0].text(), '%PDF dummy');
  await assert.rejects(
    () => retainImportFiles(pdfFiles, '.csv', '問題CSV'),
    /以前の選択内容は保持/,
  );
  assert.equal(questionFiles[0], savedQuestion);
});
test('hidden gallery is an exclusive view and restoring removes the image from it', async () => {
  const { filterImageGallery } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const images = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const used = new Set(['c']);
  assert.deepEqual(filterImageGallery(images, ['b'], 'visible', false, used), [
    { id: 'a' },
    { id: 'c' },
  ]);
  assert.deepEqual(filterImageGallery(images, ['b'], 'hidden', false, used), [
    { id: 'b' },
  ]);
  assert.deepEqual(filterImageGallery(images, ['b'], 'visible', true, used), [
    { id: 'a' },
  ]);
  assert.deepEqual(filterImageGallery(images, [], 'hidden', false, used), []);
  assert.deepEqual(
    filterImageGallery(images, [], 'visible', false, used),
    images,
  );
});

test('removing an added problem preserves other edits and the currently selected problem', async () => {
  const { removeDraftQuestion } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const rows = [draft(), draft(), draft()];
  rows[2].question.text = '編集中の問題';
  const next = removeDraftQuestion(rows, rows[0].key, 2);
  assert.equal(next.current, 1);
  assert.equal(next.candidates[1], rows[2]);
  assert.equal(next.candidates[1].question.text, '編集中の問題');
  assert.equal(rows.length, 3);
});
test('removing the active problem selects its neighbor and permits removing the last draft', async () => {
  const { removeDraftQuestion } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const rows = [draft(), draft(), draft()];
  const middle = removeDraftQuestion(rows, rows[1].key, 1);
  assert.equal(middle.candidates[middle.current], rows[2]);
  const last = removeDraftQuestion(rows, rows[2].key, 2);
  assert.equal(last.candidates[last.current], rows[1]);
  assert.deepEqual(removeDraftQuestion([rows[0]], rows[0].key, 0), {
    candidates: [],
    current: 0,
  });
});
test('saved problems are protected while unsaved CSV imports can be removed from the workspace', async () => {
  const { canRemoveDraftQuestion, removeDraftQuestion } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.expected_id = 7;
  assert.equal(canRemoveDraftQuestion(row), false);
  assert.throws(
    () => removeDraftQuestion([row], row.key, 0),
    /未保存の問題だけ/,
  );
  row.expected_id = null;
  row.saved_in_workspace = true;
  assert.equal(canRemoveDraftQuestion(row), false);
  row.saved_in_workspace = false;
  row.key = '1-2020-2';
  assert.equal(canRemoveDraftQuestion(row), true);
  assert.deepEqual(removeDraftQuestion([row], row.key, 0).candidates, []);
  row.deleted = true;
  assert.equal(canRemoveDraftQuestion(row), false);
});

test('image pagination shows ten items and clamps the page after filtering', async () => {
  const { imageGalleryPage } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const items = Array.from({ length: 25 }, (_, index) => index + 1);
  const first = imageGalleryPage(items, 1);
  assert.deepEqual(first.items, items.slice(0, 10));
  assert.deepEqual(
    [first.page, first.totalPages, first.from, first.to],
    [1, 3, 1, 10],
  );
  const last = imageGalleryPage(items, 3);
  assert.deepEqual(last.items, [21, 22, 23, 24, 25]);
  assert.deepEqual([last.from, last.to], [21, 25]);
  assert.equal(imageGalleryPage(items.slice(0, 2), 3).page, 1);
  assert.deepEqual(imageGalleryPage([], 4).items, []);
  assert.equal(imageGalleryPage([], 4).from, 0);
});
test('held/used/unused filters keep their meaning across visible and hidden views', async () => {
  const { filterWorkspaceImages } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const images = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  const used = new Set(['a']);
  const held = new Set(['b']);
  assert.deepEqual(
    filterWorkspaceImages(images, ['d'], 'visible', 'held', used, held),
    [{ id: 'b' }],
  );
  assert.deepEqual(
    filterWorkspaceImages(images, ['d'], 'visible', 'used', used, held),
    [{ id: 'a' }],
  );
  assert.deepEqual(
    filterWorkspaceImages(images, ['d'], 'visible', 'unused', used, held),
    [{ id: 'b' }, { id: 'c' }],
  );
  assert.deepEqual(
    filterWorkspaceImages(images, ['d'], 'hidden', 'all', used, held),
    [{ id: 'd' }],
  );
  assert.deepEqual(
    filterWorkspaceImages(images, ['d'], 'visible', 'held', used, new Set()),
    [],
  );
});

test('saving refreshes explanation text from the server instead of retaining a stale empty draft', async () => {
  const { acceptSavedCandidate } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.explanations = { 1: '' };
  const saved = acceptSavedCandidate(row, {
    question_id: 42,
    version: 2,
    import_attachments: [],
    blanks: [{ label: '1', explanation: '保持された登録済み解説' }],
  });
  assert.equal(saved.explanations['1'], '保持された登録済み解説');
});

test('renumbering a removed middle subquestion preserves answer IDs, formats and CSV ownership', async () => {
  const { removeDraftParts } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.question.sub_questions = [1, 2, 3, 4].map((number) => ({
    number,
    text: `小問${number}`,
    sub_question_id: number + 100,
  }));
  row.question.blanks = [1, 2, 3, 4].map((number) => ({
    ...row.question.blanks[0],
    label: String(number),
    blank_id: number + 200,
    sub_question_number: number,
  }));
  row.question.editor_state = {
    formats: {
      1: 'short_answer',
      2: 'experience',
      3: 'fill_in',
      4: 'short_answer',
    },
  };
  row.csv_source = {
    questions: [0, 1, 2, 3, 4].map((n) => ({
      sub_number: String(n),
      source: `出典${n}`,
    })),
    answers: Object.fromEntries(
      [1, 2, 3, 4].map((n) => [String(n), { sub_number: String(n) }]),
    ),
  };
  const next = removeDraftParts(row, ['3'], 3);
  assert.deepEqual(
    next.question.sub_questions.map((sub) => [sub.number, sub.sub_question_id]),
    [
      [1, 101],
      [2, 102],
      [3, 104],
    ],
  );
  assert.equal(next.question.blanks[2].blank_id, 204);
  assert.equal(next.question.blanks[2].sub_question_number, 3);
  assert.equal(next.csv_source.answers['4'].sub_number, '3');
  assert.equal(next.question.editor_state.formats['3'], 'short_answer');
});
test('formats are selected per subquestion and experience can omit a model answer', async () => {
  const { setSubFormat, prepareCandidate, formatForSub } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  let row = draft();
  row.question.sub_questions.push({ number: 2, text: '経験を述べる' });
  row.question.blanks.push({
    ...row.question.blanks[0],
    label: '2',
    sub_question_number: 2,
    correct_answer: '',
  });
  row = setSubFormat(row, 2, 'experience');
  assert.equal(formatForSub(row.question, 1), 'short_answer');
  assert.equal(formatForSub(row.question, 2), 'experience');
  const prepared = prepareCandidate(row, 'short_answer');
  assert.equal(prepared.question.blanks[1].correct_answer, '');
  assert.equal(prepared.question.preserve_removed, true);
});

test('an unused common format cannot hide a fill-in-only problem from normal learning', async () => {
  const { setSubFormat, prepareCandidate } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const row = draft();
  row.question.sub_questions[0].text = '{{1}}';
  const changed = setSubFormat(row, 1, 'fill_in');
  assert.equal(changed.question.editor_state.formats['0'], 'short_answer');
  assert.equal(
    prepareCandidate(changed, 'fill_in').question.question_type,
    'fill_in',
  );
});

test('changing a format preserves answer-only subquestion formats across parent type changes', async () => {
  const { setSubFormat, formatForSub } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  let row = draft();
  row.question.blanks.push({
    ...row.question.blanks[0],
    label: '2',
    sub_question_number: 2,
  });
  row = setSubFormat(row, 2, 'fill_in');
  row.question.question_type = 'fill_in';
  row = setSubFormat(row, 1, 'experience');
  assert.equal(formatForSub(row.question, 1), 'experience');
  assert.equal(formatForSub(row.question, 2), 'fill_in');
  row = setSubFormat(row, 1, 'short_answer');
  assert.equal(formatForSub(row.question, 2), 'fill_in');
});

test('answer labels in the same subquestion keep independent formats and validation', async () => {
  const { setBlankFormat, formatForBlank } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  let row = draft();
  row.question.sub_questions[0].text = '語句{{1}}と経験を述べる';
  row.question.blanks.push({
    ...row.question.blanks[0],
    label: 'ロ',
    correct_answer: '',
  });
  row = setBlankFormat(row, 'ロ', 'experience');
  row = setBlankFormat(row, '1', 'fill_in');
  assert.equal(formatForBlank(row.question, row.question.blanks[0]), 'fill_in');
  assert.equal(
    formatForBlank(row.question, row.question.blanks[1]),
    'experience',
  );
  assert.equal(
    prepareCandidate(row, 'fill_in').question.blanks[1].correct_answer,
    '',
  );
  row = setBlankFormat(row, 'ロ', 'short_answer');
  assert.equal(
    prepareCandidate(row, 'fill_in').question.blanks[1].correct_answer,
    '',
  );
  assert.equal(formatForBlank(row.question, row.question.blanks[0]), 'fill_in');
});

test('adding CSV preserves existing edits, attachments and skips duplicate identities', async () => {
  const { appendCsvCandidates } =
    await import('../../src/pages/admin/importWorkspaceDraft.ts');
  const existing = draft();
  existing.expected_id = 42;
  existing.origin = 'record';
  existing.attachments = [{ galleryId: 'kept', target_label: null }];
  const sameId = { ...draft(), key: 'csv:same-id', expected_id: 42 };
  const sameIdentity = { ...draft(), key: 'csv:same-identity' };
  sameIdentity.question = { ...existing.question };
  const added = draft();
  added.question.year = existing.question.year - 1;
  const result = appendCsvCandidates(
    [existing],
    [sameId, sameIdentity, added, added],
  );
  assert.equal(result.skipped, 3);
  assert.equal(result.candidates.length, 2);
  assert.equal(result.candidates[0], existing);
  assert.equal(result.candidates[0].attachments[0].galleryId, 'kept');
  assert.equal(result.candidates[1].origin, 'csv');
});
