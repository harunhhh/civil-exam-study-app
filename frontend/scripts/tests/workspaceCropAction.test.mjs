import { orderedWorkspaceImages } from '../../src/pages/admin/workspaceImageOrder.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
import { insertCroppedImage } from '../../src/pages/admin/importWorkspaceDraft.ts';
const source = workspaceProduction();
test('切り取り結果を元画像の隣へ追加し、対象小問だけの配置を置き換える', async () => {
  const original = {
    id: 'source',
    name: '元画像',
    url: 'source-url',
    file: {},
    displayName: '元画像',
  };
  const cropped = {
    id: 'crop',
    name: '切り取り',
    url: 'crop-url',
    file: {},
    displayName: '切り取り',
  };
  const other = {
    galleryId: 'other',
    target_label: null,
    sub_question_number: 1,
  };
  const existing = { image_path: 'saved.png', sub_question_number: 2 };
  const state = {};
  const action = source.fn('saveCrop', {
    orderedWorkspaceImages,
    candidate: {
      attachments: [other],
      base_images: { problem: [existing], answers: {} },
    },
    crop: {
      image: original,
      target: { label: null, subNumber: 2, storedPath: 'saved.png' },
    },
    gallery: [original],
    numberedGallery: [original],
    hiddenImages: [],
    insertCroppedImage,
    checkGallery: (images) => assert.equal(images.length, 2),
    update: (change) => (state.change = change),
    setGallery: (images) => (state.gallery = images),
    setSelectedImageId: (id) => (state.selected = id),
    setImageView() {},
    setImageFilter() {},
    setImagePage: (page) => (state.page = page),
    revealImage: { current: null },
    setNotice: (message) => (state.notice = message),
  });
  await action(cropped);
  assert.deepEqual(
    state.gallery.map((image) => image.id),
    ['source', 'crop'],
  );
  assert.equal(state.selected, 'crop');
  assert.equal(state.page, 1);
  assert.equal(state.change.attachments[0], other);
  assert.deepEqual(state.change.attachments[1], {
    workspace_order: 0,
    galleryId: 'crop',
    target_label: null,
    sub_question_number: 2,
  });
  assert.deepEqual(state.change.base_images.problem, []);
  assert.match(state.notice, /トリミング/);
});
test('閉じた切り取り画面からの古い操作は編集状態を変更しない', async () => {
  const action = source.fn('saveCrop', { crop: null });
  await action({ id: 'ignored' });
});

test('後ろの保存済み画像をトリミングしても混在順序の先頭に移動しない', async () => {
  let candidate = {
    attachments: [],
    base_images: {
      problem: [{ image_path: 'first.png' }, { image_path: 'last.png' }],
      answers: {},
    },
  };
  const original = { id: 'original', name: '元', url: 'source', file: {} };
  const cropped = { id: 'cropped', name: '切取', url: 'cropped', file: {} };
  const action = source.fn('saveCrop', {
    orderedWorkspaceImages,
    candidate,
    crop: {
      image: original,
      target: { label: null, subNumber: null, storedPath: 'last.png' },
    },
    gallery: [original],
    hiddenImages: [],
    numberedGallery: [],
    insertCroppedImage,
    checkGallery() {},
    update: (patch) => {
      candidate = { ...candidate, ...patch };
    },
    setGallery() {},
    setSelectedImageId() {},
    setImageView() {},
    setImageFilter() {},
    setImagePage() {},
    revealImage: { current: null },
    setNotice() {},
  });
  await action(cropped);
  assert.deepEqual(
    orderedWorkspaceImages(candidate, null).map(
      (row) => row.image?.image_path ?? row.attachment.galleryId,
    ),
    ['first.png', 'cropped'],
  );
});
