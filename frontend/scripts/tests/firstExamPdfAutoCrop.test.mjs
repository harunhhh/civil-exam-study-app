import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

const page = workspaceProduction('WorkspaceImportDialog');
const csvUtils = production('utils/firstExamAnswerCsv.ts');
const parseFirstExamAnswerCsv = csvUtils.fn('parseFirstExamAnswerCsv', {});

test('一次試験PDFから画像抽出時、該当する問題番号のタブに自動配置される', async () => {
  let state = {
    candidates: [
      {
        key: 'first-1',
        first_exam: {
          number: 1,
          text: '',
          choice_1: '1',
          choice_2: '2',
          choice_3: '3',
          choice_4: '4',
        },
        question: { number: 1 },
        attachments: [],
      },
      {
        key: 'first-2',
        first_exam: {
          number: 2,
          text: '',
          choice_1: '1',
          choice_2: '2',
          choice_3: '3',
          choice_4: '4',
        },
        question: { number: 2 },
        attachments: [],
      },
    ],
  };

  const images = [
    { id: 'img-1', name: 'R3_No001.png', question_number: 1, source: 'R3.pdf' },
    { id: 'img-2', name: 'R3_No002.png', question_number: 2, source: 'R3.pdf' },
  ];

  let noticeMessage = '';
  const extract = page.fn('extract', {
    problemPdfs: [{ name: 'R3.pdf' }],
    answerPdfs: [],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({
      images,
      warnings: [],
    }),
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    setData: (fn) => {
      state = fn(state);
    },
    setNotice: (msg) => {
      noticeMessage = msg;
    },
    candidateFromFirstExam: (fe) => ({
      question: fe,
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();

  assert.ok(noticeMessage.includes('自動セット'));
  assert.equal(state.candidates[0].attachments[0].galleryId, 'img-1');
  assert.equal(state.candidates[0].attachments[0].target_label, null);
  assert.equal(state.candidates[1].attachments[0].galleryId, 'img-2');
  assert.equal(state.candidates[1].attachments[0].target_label, null);
});

test('タブが未作成の状態で一次試験PDFを抽出した場合、自動で問題タブが生成されて画像がセットされる', async () => {
  let state = null;

  const images = [
    {
      id: 'img-1',
      name: 'R3_No001.png',
      question_number: 1,
      source: 'R3.pdf',
      grade: 1,
      year: 2021,
      period: 'A',
    },
  ];

  let noticeMessage = '';
  const extract = page.fn('extract', {
    problemPdfs: [{ name: 'R3.pdf' }],
    answerPdfs: [],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({
      images,
      warnings: [],
    }),
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    setData: (fn) => {
      state = fn(state);
    },
    setNotice: (msg) => {
      noticeMessage = msg;
    },
    candidateFromFirstExam: (fe) => ({
      question: { number: fe.number },
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();

  assert.ok(noticeMessage.includes('自動セット'));
  assert.equal(state.candidates.length, 1);
  assert.equal(state.candidates[0].first_exam.number, 1);
  assert.equal(state.candidates[0].first_exam.year, 2021);
  assert.equal(state.candidates[0].first_exam.period, 'A');
  assert.equal(state.candidates[0].first_exam.choice_1, '');
  assert.equal(state.candidates[0].first_exam.choice_2, '');
  assert.equal(state.candidates[0].first_exam.choice_3, '');
  assert.equal(state.candidates[0].first_exam.choice_4, '');
  assert.equal(state.candidates[0].attachments[0].galleryId, 'img-1');
  assert.equal(state.candidates[0].attachments[0].target_label, null);
});

test('問題PDFと正答PDFを同時に抽出した場合、正答表の正解番号が自動セットされる', async () => {
  let state = null;

  const images = [
    {
      id: 'img-1',
      name: 'R6_A_No001.png',
      question_number: 1,
      source: 'R6問題A.pdf',
      grade: 1,
      year: 2024,
      period: 'A',
    },
    {
      id: 'ans-img-1',
      name: 'R6_正答表.png',
      kind: '一次試験正答表',
      source: 'R6回答.pdf',
      answers: { 1: 4 },
    },
  ];

  let noticeMessage = '';
  const extract = page.fn('extract', {
    problemPdfs: [{ name: 'R6問題A.pdf' }],
    answerPdfs: [{ name: 'R6回答.pdf' }],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({
      images,
      warnings: [],
    }),
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    setData: (fn) => {
      state = fn(state);
    },
    setNotice: (msg) => {
      noticeMessage = msg;
    },
    candidateFromFirstExam: (fe) => ({
      question: { number: fe.number },
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();

  assert.ok(noticeMessage.includes('正解番号を自動反映'));
  assert.equal(state.candidates.length, 1);
  assert.equal(state.candidates[0].first_exam.number, 1);
  assert.equal(state.candidates[0].first_exam.correct_choice, 4);
  assert.equal(state.candidates[0].attachments[0].galleryId, 'img-1');
});

test('問題文画像および選択肢1〜4の画像がそれぞれのスロットに自動セットされる', async () => {
  let state = null;

  const images = [
    {
      id: 'img-p1',
      name: 'R6_A_No001_問題.png',
      question_number: 1,
      target_label: null,
      source: 'R6問題A.pdf',
      grade: 1,
      year: 2024,
      period: 'A',
    },
    {
      id: 'img-c1',
      name: 'R6_A_No001_選択肢1.png',
      question_number: 1,
      target_label: 'choice:1',
      source: 'R6問題A.pdf',
    },
    {
      id: 'img-c2',
      name: 'R6_A_No001_選択肢2.png',
      question_number: 1,
      target_label: 'choice:2',
      source: 'R6問題A.pdf',
    },
    {
      id: 'img-c3',
      name: 'R6_A_No001_選択肢3.png',
      question_number: 1,
      target_label: 'choice:3',
      source: 'R6問題A.pdf',
    },
    {
      id: 'img-c4',
      name: 'R6_A_No001_選択肢4.png',
      question_number: 1,
      target_label: 'choice:4',
      source: 'R6問題A.pdf',
    },
  ];

  let noticeMessage = '';
  const extract = page.fn('extract', {
    problemPdfs: [{ name: 'R6問題A.pdf' }],
    answerPdfs: [],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({
      images,
      warnings: [],
    }),
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    setData: (fn) => {
      state = fn(state);
    },
    setNotice: (msg) => {
      noticeMessage = msg;
    },
    candidateFromFirstExam: (fe) => ({
      question: { number: fe.number },
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();

  assert.ok(noticeMessage.includes('問題1枚＋選択肢4枚'));
  assert.equal(state.candidates.length, 1);
  const attachments = state.candidates[0].attachments;
  assert.equal(attachments.length, 5);
  assert.equal(
    attachments.find((a) => a.target_label === null)?.galleryId,
    'img-p1',
  );
  assert.equal(
    attachments.find((a) => a.target_label === 'choice:1')?.galleryId,
    'img-c1',
  );
  assert.equal(
    attachments.find((a) => a.target_label === 'choice:4')?.galleryId,
    'img-c4',
  );
});

test('既存の問題タブがある状態で答えCSVのみを照合した場合、正解番号・解説が一括反映される', async () => {
  let state = {
    candidates: [
      {
        key: 'cand-1',
        first_exam: {
          number: 1,
          choice_1: '1',
          choice_2: '2',
          choice_3: '3',
          choice_4: '4',
          correct_choice: 1,
          explanation: '',
        },
        question: { number: 1 },
        attachments: [],
      },
      {
        key: 'cand-2',
        first_exam: {
          number: 2,
          choice_1: '1',
          choice_2: '2',
          choice_3: '3',
          choice_4: '4',
          correct_choice: 1,
          explanation: '',
        },
        question: { number: 2 },
        attachments: [],
      },
    ],
  };

  let noticeMessage = '';
  const loadCsv = page.fn('loadCsv', {
    questionFile: null,
    answerFile: {
      name: 'answers.csv',
    },
    checkpoint() {},
    run: async (_, fn) => fn(),
    setCsvErrorDetails() {},
    data: state,
    metadata: { fields: [], subfields: [] },
    parseFirstExamAnswerCsv,
    readFileAsText: async () => '1,4,No1解説\n2,2,No2解説',
    setData: (fn) => {
      state = typeof fn === 'function' ? fn(state) : fn;
    },
    setCsvReceipt() {},
    setNotice: (msg) => {
      noticeMessage = msg;
    },
  });

  await loadCsv();

  assert.ok(
    noticeMessage.includes('2問の正解番号・解説を問題タブに反映しました'),
  );
  assert.equal(state.candidates[0].first_exam.correct_choice, 4);
  assert.equal(state.candidates[0].first_exam.explanation, 'No1解説');
  assert.equal(state.candidates[1].first_exam.correct_choice, 2);
  assert.equal(state.candidates[1].first_exam.explanation, 'No2解説');
});

test('取り込みダイアログに1次試験・2次試験の切り替えタブと専用ビューが存在する', () => {
  const code = page.source.text;
  assert.ok(
    code.includes('import-stage-nav'),
    'import-stage-nav が含まれていること',
  );
  assert.ok(
    code.includes('1次試験（四肢択一）'),
    '1次試験タブボタンが含まれていること',
  );
  assert.ok(
    code.includes('2次試験（記述・穴埋め）'),
    '2次試験タブボタンが含まれていること',
  );
  assert.ok(
    code.includes('paired-files-first-exam'),
    '1次試験専用の取り込みセクションが含まれていること',
  );
  assert.ok(
    code.includes('1次試験の問題と解答を取り込む'),
    '1次試験用の一括取り込みボタンが含まれていること',
  );
});

test('firstExamAnswer は選択肢本文が空でも正答番号を返す', () => {
  const ansFn = page.fn('firstExamAnswer', {});
  const res1 = ansFn({
    correct_choice: 3,
    choice_1: '',
    choice_2: '',
    choice_3: '',
    choice_4: '',
    alt_choices: null,
  });
  assert.equal(res1.correct_answer, '3');

  const res2 = ansFn({
    correct_choice: 3,
    choice_1: '',
    choice_2: '',
    choice_3: '21日',
    choice_4: '',
    alt_choices: null,
  });
  assert.equal(res2.correct_answer, '3. 21日');
});

test('プレビューの正答・解説表示に一次試験の正解選択肢画像が含まれる', () => {
  const tools = production('components/question/QuestionPreview.tsx');
  const code = tools.source.text;
  assert.ok(
    code.includes('candidate.first_exam.correct_choice'),
    '正解選択肢番号が含まれていること',
  );
  assert.ok(
    code.includes('firstChoicePreviewImages'),
    '正解選択肢画像の取得が含まれていること',
  );
});

test('問題編集画面（mode === edit）ではPDF取り込み時に自動タブ生成を行わないこと', async () => {
  let state = { candidates: [] };
  let gallery = [];
  const images = [
    { id: 'img-1', name: 'R3_No001.png', question_number: 1, source: 'R3.pdf' },
  ];

  let noticeMessage = '';
  const extract = page.fn('extract', {
    mode: 'edit',
    problemPdfs: [{ name: 'R3.pdf' }],
    answerPdfs: [],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({
      images,
      warnings: [],
    }),
    checkGallery() {},
    setGallery: (fn) => {
      gallery = fn(gallery);
    },
    gallery,
    setPdfReceipt() {},
    setImageWarnings() {},
    setData: (fn) => {
      state = fn(state);
    },
    setNotice: (msg) => {
      noticeMessage = msg;
    },
    candidateFromFirstExam: (fe) => ({
      question: fe,
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();

  // ギャラリーには追加される
  assert.equal(gallery.length, 1);
  assert.equal(gallery[0].id, 'img-1');
  // candidates（タブ）には自動追加されない
  assert.equal(state.candidates.length, 0);
  assert.ok(noticeMessage.includes('画像一覧から配置してください'));
});

test('問題編集画面（mode === edit）での一次PDF抽出時に mode が extractPdfImages に渡されること', async () => {
  let passedMode = null;
  const extract = page.fn('extract', {
    mode: 'edit',
    problemPdfs: [{ name: 'R3.pdf' }],
    answerPdfs: [],
    answerFile: null,
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async (_pdfs, mode) => {
      passedMode = mode;
      return { images: [], warnings: [] };
    },
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    setData() {},
    setNotice() {},
    candidateFromFirstExam: () => ({ attachments: [] }),
    metadata: { fields: [], subfields: [] },
  });

  await extract();
  assert.equal(passedMode, 'edit');
});

// 「1次試験（四肢択一）」タブで、問題PDFと一緒に答えCSVを読み込んだとき
function extractWithAnswerCsv(csvText, onState) {
  let state = null;
  const images = [
    {
      id: 'img-1',
      name: 'R12_No001.png',
      question_number: 1,
      source: 'R12.pdf',
      grade: 2,
      year: 2030,
      period: '前期',
    },
  ];
  return page.fn('extract', {
    problemPdfs: [{ name: 'R12.pdf' }],
    answerPdfs: [],
    answerFile: { name: 'answers.csv' },
    pdfChanged: true,
    pdfReceipt: null,
    run: async (_, fn) => fn(),
    extractPdfImages: async () => ({ images, warnings: [] }),
    checkGallery() {},
    setGallery() {},
    gallery: [],
    setPdfReceipt() {},
    setImageWarnings() {},
    readFileAsText: async () => csvText,
    parseFirstExamAnswerCsv,
    setData: (fn) => {
      state = fn(state);
      onState(state);
    },
    setNotice() {},
    candidateFromFirstExam: (fe) => ({
      question: { number: fe.number },
      first_exam: fe,
      attachments: [],
    }),
    metadata: { fields: [], subfields: [] },
  });
}

test('1次タブで、プロンプトが作った答えCSV（correct_answer）の正答をタブに入れる', async () => {
  let state = null;
  const extract = extractWithAnswerCsv(
    'grade,year,number,sub_number,label,correct_answer,alt_answers,underlined,answer_count,key_points,explanation,source,note\n2,2030,1,0,,3,,,1,,（ダミー）解説,ダミー.pdf,',
    (next) => {
      state = next;
    },
  );
  await extract();
  assert.equal(state.candidates[0].first_exam.correct_choice, 3);
  assert.equal(state.candidates[0].first_exam.explanation, '（ダミー）解説');
});

test('1次タブで、答えCSVから正答を読めないときは、正答「1」のタブを作らずに止める', async () => {
  let state = null;
  const extract = extractWithAnswerCsv(
    'grade,year,number,unknown_answer\n2,2030,1,3',
    (next) => {
      state = next;
    },
  );
  await assert.rejects(extract(), /正解番号を読み取れませんでした/);
  assert.equal(state, null);
});
