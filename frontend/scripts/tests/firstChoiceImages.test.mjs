import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  prepareFirstExamImages,
  firstChoicePreviewImages,
} from '../../src/pages/admin/firstExamImages.ts';

const fixture = () => ({
  base_images: {
    problem: [{ image_path: 'images/problem.png' }],
    answers: { 'choice:2': [{ image_path: 'images/existing.png' }] },
  },
  attachments: [
    { galleryId: 'a', target_label: 'choice:1' },
    { galleryId: 'b', target_label: 'choice:2' },
  ],
});

test('選択肢ごとに画像を保存し、問題画像と既存画像を維持する', async () => {
  const candidate = fixture();
  const gallery = ['a', 'b'].map((id) => ({
    id,
    file: new globalThis.File(['fixture'], `${id}.png`),
    url: `data:${id}`,
  }));
  const result = await prepareFirstExamImages(
    candidate,
    gallery,
    async (file) => ({ image_path: `images/${file.name}` }),
  );
  assert.deepEqual(result.paths, ['images/problem.png']);
  assert.deepEqual(result.choiceImages, {
    1: ['images/a.png'],
    2: ['images/existing.png', 'images/b.png'],
    3: [],
    4: [],
  });
  assert.equal(candidate.attachments[0].image_path, undefined);
  const saved = { ...candidate, attachments: result.savedAttachments };
  const repeated = await prepareFirstExamImages(saved, [], () => {
    throw new Error('再アップロードしない');
  });
  assert.deepEqual(repeated.choiceImages, result.choiceImages);
  assert.deepEqual(
    firstChoicePreviewImages(candidate, gallery, 1).map((image) => image.url),
    ['data:a'],
  );
  assert.deepEqual(
    firstChoicePreviewImages(candidate, gallery, 2).map((image) => image.url),
    ['/api/admin/import-workspace/image?path=images%2Fexisting.png', 'data:b'],
  );
});

test('選択肢ごとの上限を超えたらアップロード前に拒否する', async () => {
  const candidate = fixture();
  candidate.base_images.answers['choice:1'] = Array.from(
    { length: 20 },
    (_, i) => ({ image_path: `images/${i}.png` }),
  );
  await assert.rejects(
    prepareFirstExamImages(candidate, [], () => {
      throw new Error('アップロードしない');
    }),
    /20枚/,
  );
});
