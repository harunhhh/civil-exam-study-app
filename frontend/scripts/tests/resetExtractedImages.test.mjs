import { orderedWorkspaceImages } from '../../src/pages/admin/workspaceImageOrder.ts';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  manualCandidate,
  resetWorkspaceImages,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
import { csvExportRows } from '../../src/pages/admin/importWorkspaceExport.ts';
import { production } from '../ast-test-helpers.mjs';

const page = workspaceProduction('WorkspaceImageGallery');
const apiSource = production('api/importWorkspace.ts');

function fixture() {
  const row = manualCandidate([]);
  row.question.text = '確認用の問題文';
  row.question.sub_questions[0].text = '確認用の設問';
  row.question.blanks[0].correct_answer = '確認用の解答';
  row.explanations['1'] = '確認用の解説';
  row.base_images = {
    problem: [{ image_path: 'images/existing.png' }],
    answers: { 1: [{ image_path: 'images/explanation.png' }] },
  };
  row.attachments = [
    { galleryId: 'pending', target_label: null, sub_question_number: 1 },
    { galleryId: 'pending', target_label: '1' },
    {
      galleryId: 'saved',
      target_label: null,
      sub_question_number: 1,
      image_path: 'images/saved-problem.png',
    },
    {
      galleryId: 'saved',
      target_label: '1',
      purpose: 'alternative',
      image_path: 'images/saved-alternative.png',
    },
  ];
  return {
    candidates: [row],
    fields: [],
    subfields: [],
    warnings: [],
    skipped: [],
    total: 1,
  };
}

test('画像だけをリセットし、本文・解答・解説・既存画像・元の下書きを保持する', () => {
  const data = fixture();
  const original = globalThis.structuredClone(data);
  const result = resetWorkspaceImages(data);
  const row = result.candidates[0];
  assert.deepEqual(data, original);
  assert.equal(row.question, data.candidates[0].question);
  assert.equal(row.explanations, data.candidates[0].explanations);
  assert.deepEqual(row.attachments, []);
  assert.deepEqual(row.base_images.problem, [
    { image_path: 'images/existing.png' },
    { image_path: 'images/saved-problem.png', sub_question_number: 1 },
  ]);
  assert.deepEqual(row.base_images.answers['1'], [
    { image_path: 'images/explanation.png' },
    { image_path: 'images/saved-alternative.png', purpose: 'alternative' },
  ]);
  assert.deepEqual(resetWorkspaceImages(result), result);
  assert.equal(resetWorkspaceImages(null), null);
});

test('一次・二次の全タブと削除済みタブで画像参照を解決し、保存状態を保持する', () => {
  const data = fixture();
  const first = manualCandidate([]);
  first.first_exam = { image_file: 'images/first.png' };
  first.saved_in_workspace = true;
  first.attachments = [
    { galleryId: 'first', target_label: null, image_path: 'images/first.png' },
  ];
  const deleted = manualCandidate([]);
  deleted.deleted = true;
  deleted.attachments = [{ galleryId: 'hidden', target_label: '1' }];
  const untouched = manualCandidate([]);
  data.candidates.push(first, deleted, untouched);
  const result = resetWorkspaceImages(data);
  assert(result.candidates.every((row) => row.attachments.length === 0));
  assert.equal(result.candidates[1].first_exam, first.first_exam);
  assert.equal(result.candidates[1].saved_in_workspace, true);
  assert.equal(
    result.candidates[1].base_images.problem[0].image_path,
    'images/first.png',
  );
  assert.equal(result.candidates[2].deleted, true);
  assert.equal(result.candidates[3], untouched);
});

test('同じ保存画像の二重追加を防ぎ、小問・解説・別解の区別を保つ', () => {
  const data = fixture();
  const row = data.candidates[0];
  row.base_images.problem.push({
    image_path: 'images/saved-problem.png',
    sub_question_number: 1,
  });
  row.attachments.push(
    {
      galleryId: 'saved',
      target_label: null,
      sub_question_number: 2,
      image_path: 'images/saved-problem.png',
    },
    {
      galleryId: 'saved',
      target_label: '1',
      purpose: 'explanation',
      image_path: 'images/saved-alternative.png',
    },
  );
  const next = resetWorkspaceImages(data).candidates[0];
  assert.equal(next.base_images.problem.length, 3);
  assert.deepEqual(
    next.base_images.problem.map((image) => image.sub_question_number ?? null),
    [null, 1, 2],
  );
  assert.deepEqual(
    next.base_images.answers['1'].map(
      (image) => image.purpose ?? 'explanation',
    ),
    ['explanation', 'alternative', 'explanation'],
  );
});

test('リセット後の保存リクエストとCSV出力にも登録済み画像が残る', async () => {
  const row = resetWorkspaceImages(fixture()).candidates[0];
  row.expected_id = 12;
  let request;
  const register = apiSource.fn('registerCandidate', {
    orderedWorkspaceImages,
    api: async (url, options) => {
      request = { url, ...options };
    },
  });
  await register(row, []);
  const payload = JSON.parse(request.body.get('payload'));
  assert.equal(request.url, '/admin/import-workspace/register');
  assert.equal(request.body.getAll('files').length, 0);
  assert.equal(payload.expected_id, 12);
  assert.deepEqual(payload.attachments, []);
  const exported = csvExportRows([row], {}, [])[0].question;
  for (const question of [payload.question, exported]) {
    assert.deepEqual(
      question.images.map((image) => image.image_path),
      ['images/existing.png', 'images/saved-problem.png'],
    );
    assert.deepEqual(
      question.blanks[0].images.map((image) => image.image_path),
      ['images/explanation.png', 'images/saved-alternative.png'],
    );
    assert.equal(question.blanks[0].images[1].purpose, 'alternative');
    assert.equal(question.text, row.question.text);
    assert.equal(
      question.blanks[0].correct_answer,
      row.question.blanks[0].correct_answer,
    );
  }
});

function handlerContext(overrides = {}) {
  const changed = {};
  const events = [];
  const context = {
    working: { current: false },
    busy: '',
    filesReading: 0,
    crop: null,
    gallery: [{ id: 'pending' }],
    pdfReceipt: { count: 1 },
    imageWarnings: ['確認用'],
    window: {
      confirm: () => {
        events.push('confirm');
        return true;
      },
    },
    checkpoint: () => events.push('checkpoint'),
    resetWorkspaceImages,
    revealImage: { current: 'pending' },
    ...overrides,
  };
  for (const name of [
    'Data',
    'Gallery',
    'SelectedImageId',
    'HeldImages',
    'HiddenImages',
    'ImageView',
    'ImageFilter',
    'ImagePage',
    'ImagePreview',
    'PdfReceipt',
    'ImageWarnings',
    'Error',
    'Notice',
  ])
    context[`set${name}`] = (value) => {
      changed[name] = value;
    };
  return { context, changed, events };
}

test('リセット操作は履歴を残し、画像関連状態だけを初期化する', () => {
  const { context, changed, events } = handlerContext();
  page.fn('resetExtractedImages', context)();
  assert.deepEqual(events, ['confirm', 'checkpoint']);
  assert.equal(changed.Data(fixture()).candidates[0].attachments.length, 0);
  for (const name of ['Gallery', 'HeldImages', 'HiddenImages', 'ImageWarnings'])
    assert.deepEqual(changed[name], []);
  for (const name of ['SelectedImageId', 'ImagePreview', 'PdfReceipt'])
    assert.equal(changed[name], null);
  assert.equal(context.revealImage.current, null);
  assert.equal(changed.ImagePage, 1);
  assert.equal(changed.ImageView, 'visible');
  assert.equal(changed.ImageFilter, 'all');
});

test('キャンセル・処理中・読込中・切取中・空の一覧ではリセットしない', () => {
  for (const override of [
    { window: { confirm: () => false } },
    { working: { current: true } },
    { filesReading: 1 },
    { crop: { image: { id: 'pending' } } },
    { gallery: [], pdfReceipt: null, imageWarnings: [] },
  ]) {
    const { context, changed, events } = handlerContext(override);
    page.fn('resetExtractedImages', context)();
    assert.deepEqual(changed, {});
    assert(!events.includes('checkpoint'));
    assert.equal(context.revealImage.current, 'pending');
  }
});

test('専用ボタンは既存スタイルを使い、処理中や空の一覧では無効になる', () => {
  const node = page.nodes.find(
    (node) =>
      page.ts.isJsxElement(node) &&
      node.openingElement.tagName.getText(page.source) === 'WorkspaceButton' &&
      node.children.some(
        (child) =>
          page.ts.isJsxText(child) &&
          child.text.includes('取り出した画像をリセット'),
      ),
  );
  for (const override of [
    {},
    { busy: '読込中' },
    { filesReading: 1 },
    { crop: {} },
    { gallery: [], pdfReceipt: null, imageWarnings: [] },
  ]) {
    const { context } = handlerContext(override);
    const button = page.evaluate(node, {
      ...context,
      React,
      resetExtractedImages() {},
    });
    assert.equal(button.props.disabled, Object.keys(override).length > 0);
    assert.equal(button.props.type, 'button');
    assert.match(renderToStaticMarkup(button), /class="mypage-back"/);
  }
});
