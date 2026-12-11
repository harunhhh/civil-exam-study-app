import { orderedWorkspaceImages } from '../../src/pages/admin/workspaceImageOrder.ts';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { File } from 'node:buffer';
import {
  firstExamImagePaths,
  prepareFirstExamImages,
} from '../../src/pages/admin/firstExamImages.ts';
import { placeAttachment } from '../../src/pages/admin/importWorkspaceDraft.ts';
const page = workspaceProduction('WorkspaceRecordsDialog');
const firstExamAnswer = page.fn('firstExamAnswer', {});
const candidateFromFirstExam = page.fn('candidateFromFirstExam', {
  firstExamImagePaths,
  firstExamAnswer,
});
const item = {
  id: 1,
  grade: 2,
  year: 2026,
  number: 1,
  period: '',
  field_id: null,
  subfield_id: null,
  text: '確認用',
  choice_1: 'A',
  choice_2: 'B',
  choice_3: 'C',
  choice_4: 'D',
  correct_choice: 2,
  image_file: 'images/old.png',
  image_files: ['images/old.png'],
  updated_at: 'original',
};

test('旧1枚形式と複数形式を読み、明示的な画像なしを尊重する', () => {
  assert.deepEqual(firstExamImagePaths({ image_file: 'old.png' }), [
    'images/old.png',
  ]);
  assert.deepEqual(
    firstExamImagePaths({
      ...item,
      image_files: ['images/a.png', 'images/b.png'],
    }),
    ['images/a.png', 'images/b.png'],
  );
  assert.deepEqual(firstExamImagePaths({ ...item, image_files: [] }), []);
  assert.deepEqual(
    candidateFromFirstExam({
      ...item,
      image_files: ['images/a.png', 'images/b.png'],
    }).base_images.problem.map((image) => image.image_path),
    ['images/a.png', 'images/b.png'],
  );
});

test('2枚目の配置で1枚目を消さず、並べ替えも維持する', () => {
  const gallery = [{ id: 'a' }, { id: 'b' }];
  const context = {
    candidate: candidateFromFirstExam(item),
    gallery,
    numberedGallery: gallery,
    question: { number: 1 },
    working: { current: false },
    activeSub: null,
    placeAttachment,
    orderedWorkspaceImages,
    update: (patch) => {
      context.candidate = { ...context.candidate, ...patch };
    },
    setHiddenImages() {},
    setNotice() {},
    setError(message) {
      throw new Error(message);
    },
  };
  const place = page.fn('placeImage', context);
  place('a', null);
  place('b', null);
  assert.deepEqual(
    context.candidate.attachments.map((row) => row.galleryId),
    ['a', 'b'],
  );
  place('b', null, 'a');
  assert.deepEqual(
    context.candidate.attachments.map((row) => row.galleryId),
    ['b', 'a'],
  );
});

test('既存画像を保ち、未保存の全画像を選択順でアップロードする', async () => {
  const candidate = candidateFromFirstExam(item);
  candidate.attachments = [
    { galleryId: 'a', target_label: null },
    { galleryId: 'b', target_label: null },
  ];
  const gallery = [
    { id: 'a', file: new File(['fixture'], 'a.png') },
    { id: 'b', file: new File(['fixture'], 'b.png') },
  ];
  const uploads = [];
  const result = await prepareFirstExamImages(
    candidate,
    gallery,
    async (file) => {
      uploads.push(file.name);
      return { image_path: `images/${file.name}` };
    },
  );
  assert.deepEqual(uploads, ['a.png', 'b.png']);
  assert.deepEqual(result.paths, [
    'images/old.png',
    'images/a.png',
    'images/b.png',
  ]);
  assert.equal(result.savedAttachments.length, 2);
  assert(candidate.attachments.every((row) => !row.image_path));
  const next = await prepareFirstExamImages(
    { ...candidate, attachments: result.savedAttachments },
    [],
    async () => {
      throw new Error('再アップロード不要');
    },
  );
  assert.deepEqual(next.paths, result.paths);
});

test('実際の保存処理で全画像を送信し、保存後も配置と既存画像を保持する', async () => {
  const candidate = candidateFromFirstExam(item);
  candidate.attachments = [
    { galleryId: 'a', target_label: null },
    { galleryId: 'b', target_label: null },
  ];
  const gallery = [
    { id: 'a', file: new File(['fixture'], 'a.png') },
    { id: 'b', file: new File(['fixture'], 'b.png') },
  ];
  let state = { candidates: [candidate] };
  let payload;
  const register = page.fn('register', {
    candidate,
    registered: false,
    firstExamRecords: [],
    gallery,
    selectedIndex: 0,
    data: state,
    saved: [],
    window: { confirm: () => true },
    run: async (_, action) => action(),
    SAVE_MESSAGE: '保存',
    prepareFirstExamImages,
    candidateFromFirstExam,
    formatEraYear: String,
    uploadFirstExamImage: async (file) => ({
      image_path: `images/${file.name}`,
    }),
    updateFirstExamQuestion: async (_, value) => {
      payload = value;
      return { ...item, ...value };
    },
    reloadFirstExamRecords: async () => {},
    finishSavedTab(next) {
      state = { candidates: [next] };
    },
    setData: (value) => {
      state = value(state);
    },
    setGallery() {},
    setSaved() {},
    setNotice() {},
  });
  await register();
  assert.deepEqual(payload.image_files, [
    'images/old.png',
    'images/a.png',
    'images/b.png',
  ]);
  assert.equal(payload.image_file, 'images/old.png');
  assert.deepEqual(
    state.candidates[0].base_images.problem.map((image) => image.image_path),
    ['images/old.png'],
  );
  assert.deepEqual(
    state.candidates[0].attachments.map((row) => row.image_path),
    ['images/a.png', 'images/b.png'],
  );
});

test('先頭のファイル名編集でも、保存済みの追加画像と未保存配置を保持する', () => {
  const candidate = candidateFromFirstExam(item);
  candidate.base_images.problem = [];
  candidate.attachments = [
    { galleryId: 'a', target_label: null, image_path: 'images/a.png' },
    { galleryId: 'b', target_label: null, image_path: 'images/b.png' },
    { galleryId: 'pending', target_label: null },
  ];
  const context = {
    candidate,
    candidateFromFirstExam,
    update: (patch) => {
      context.candidate = { ...context.candidate, ...patch };
    },
  };
  page.fn('updateFirstExamCandidate', context)({ image_file: null });
  assert.deepEqual(
    context.candidate.base_images.problem.map((image) => image.image_path),
    ['images/b.png'],
  );
  assert.deepEqual(
    context.candidate.attachments.map((row) => row.galleryId),
    ['pending'],
  );
  assert.equal(context.candidate.first_exam.image_file, 'images/b.png');
});

test('上限の画像数や参照切れは黙って落とさずエラーにする', async () => {
  const candidate = candidateFromFirstExam(item);
  candidate.attachments = [{ galleryId: 'missing', target_label: null }];
  await assert.rejects(
    prepareFirstExamImages(candidate, [], async () => {}),
    /画像が見つかりません/,
  );
  candidate.attachments = Array.from({ length: 20 }, (_, index) => ({
    galleryId: String(index),
    target_label: null,
  }));
  await assert.rejects(
    prepareFirstExamImages(candidate, [], async () => {}),
    /20枚以内/,
  );
});

test('一次試験は問題文が空でも画像があれば保存でき、両方空ならエラーになる', async () => {
  let errorMessage = '';
  let savedPayload = null;

  const candidateWithImage = candidateFromFirstExam({
    ...item,
    text: '',
    image_file: 'images/sample.png',
  });
  candidateWithImage.attachments = [];

  const registerWithImage = page.fn('register', {
    candidate: candidateWithImage,
    registered: false,
    firstExamRecords: [],
    gallery: [],
    selectedIndex: 0,
    data: { candidates: [candidateWithImage] },
    saved: [],
    window: { confirm: () => true },
    run: async (_, fn) => fn(),
    SAVE_MESSAGE: '',
    prepareFirstExamImages: async () => ({
      paths: ['images/sample.png'],
      savedAttachments: [],
      choiceImages: {},
    }),
    uploadFirstExamImage: async () => ({ image_path: 'images/sample.png' }),
    createFirstExamQuestion: async (payload) => {
      savedPayload = payload;
      return { ...item, ...payload, id: 99 };
    },
    updateFirstExamQuestion: async (_, payload) => {
      savedPayload = payload;
      return { ...item, ...payload };
    },
    candidateFromFirstExam,
    formatEraYear: String,
    reloadFirstExamRecords: async () => {},
    finishSavedTab() {},
    setData() {},
    setGallery() {},
    setSaved() {},
    setNotice() {},
    setError: (msg) => {
      errorMessage = msg;
    },
  });

  await registerWithImage();
  assert.equal(errorMessage, '');
  assert.ok(savedPayload);
  assert.equal(savedPayload.text, '');
  assert.equal(savedPayload.image_file, 'images/sample.png');

  // 問題文も画像も空の場合はエラー
  const candidateWithoutImageOrText = candidateFromFirstExam({
    ...item,
    text: '',
    image_file: null,
    image_files: [],
  });
  candidateWithoutImageOrText.base_images = { problem: [], answers: {} };
  candidateWithoutImageOrText.attachments = [];

  const registerWithoutBoth = page.fn('register', {
    candidate: candidateWithoutImageOrText,
    registered: false,
    firstExamRecords: [],
    gallery: [],
    selectedIndex: 0,
    data: { candidates: [candidateWithoutImageOrText] },
    saved: [],
    setError: (msg) => {
      errorMessage = msg;
    },
  });

  await registerWithoutBoth();
  assert.equal(errorMessage, '問題文を入力するか、画像を追加してください。');
});
