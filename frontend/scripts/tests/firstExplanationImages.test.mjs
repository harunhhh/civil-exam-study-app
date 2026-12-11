import assert from 'node:assert/strict';
import { test } from 'node:test';
import { prepareFirstExamImages } from '../../src/pages/admin/firstExamImages.ts';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
const source = workspaceProduction();
test('解説画像を問題・選択肢画像と分け、保存済みの参照と表示順を保つ', async () => {
  const candidate = {
    base_images: {
      problem: [{ image_path: 'images/problem.png' }],
      answers: {
        'choice:1': [{ image_path: 'images/choice.png' }],
        1: [{ image_path: 'images/existing.png' }],
      },
    },
    attachments: [
      { galleryId: 'added', target_label: '1', purpose: 'explanation' },
    ],
  };
  let uploads = 0;
  const result = await prepareFirstExamImages(
    candidate,
    [{ id: 'added', file: { name: 'added.png' } }],
    async () => {
      uploads++;
      return { image_path: 'images/added.png' };
    },
  );
  assert.deepEqual(result.paths, ['images/problem.png']);
  assert.deepEqual(result.choiceImages['1'], ['images/choice.png']);
  assert.deepEqual(result.explanationImages, [
    'images/existing.png',
    'images/added.png',
  ]);
  const repeated = await prepareFirstExamImages(
    { ...candidate, attachments: result.savedAttachments },
    [],
    () => assert.fail('再アップロードした'),
  );
  assert.equal(uploads, 1);
  assert.deepEqual(repeated.explanationImages, result.explanationImages);
});
test('解説画像の参照切れと枚数超過を黙って保存しない', async () => {
  const candidate = {
    base_images: { problem: [], answers: {} },
    attachments: [{ galleryId: 'missing', target_label: '1' }],
  };
  await assert.rejects(
    prepareFirstExamImages(candidate, [], () => assert.fail()),
    /画像が見つかりません/,
  );
  candidate.base_images.answers['1'] = Array.from({ length: 20 }, (_, i) => ({
    image_path: `images/${i}.png`,
  }));
  await assert.rejects(
    prepareFirstExamImages(candidate, [], () => assert.fail()),
    /解説画像は20枚/,
  );
});
test('取得した解説画像を編集・プレビューの参照に復元する', () => {
  const convert = source.fn('candidateFromFirstExam', {
    firstExamAnswer: () => ({
      choices: [],
      correct_answer: '',
      alt_answers: [],
    }),
    firstExamImagePaths: () => [],
  });
  const value = convert({
    id: 1,
    grade: 2,
    year: 2026,
    number: 1,
    text: '確認',
    explanation_images: ['images/e.png'],
  });
  assert.equal(value.base_images.answers['1'][0].image_path, 'images/e.png');
});
