import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orderedWorkspaceImages } from '../../src/pages/admin/workspaceImageOrder.ts';
import { prepareFirstExamImages } from '../../src/pages/admin/firstExamImages.ts';

test('保存済み・追加画像が混在する順序と追加後の末尾配置を保持する', async () => {
  const candidate = {
    base_images: {
      problem: [{ image_path: 'images/old.png', workspace_order: 1 }],
      answers: {},
    },
    attachments: [
      { galleryId: 'new', target_label: null, workspace_order: 0 },
      { galleryId: 'last', target_label: null },
    ],
  };
  assert.deepEqual(
    orderedWorkspaceImages(candidate, null).map((row) => row.id),
    ['new', 'stored:images/old.png:0:explanation', 'last'],
  );
  const result = await prepareFirstExamImages(
    candidate,
    [
      { id: 'new', file: 'new' },
      { id: 'last', file: 'last' },
    ],
    async (file) => ({ image_path: `images/${file}.png` }),
  );
  assert.deepEqual(result.paths, [
    'images/new.png',
    'images/old.png',
    'images/last.png',
  ]);
});

test('別の小問・解説・別解は既存の相対順序を保持する', () => {
  const candidate = {
    base_images: {
      problem: [
        { image_path: 'a', sub_question_number: 1 },
        { image_path: 'b', sub_question_number: 2 },
      ],
      answers: {
        1: [
          { image_path: 'explanation' },
          { image_path: 'alternative', purpose: 'alternative' },
        ],
      },
    },
    attachments: [],
  };
  assert.deepEqual(
    orderedWorkspaceImages(candidate, null).map((row) => row.image.image_path),
    ['a', 'b'],
  );
  assert.deepEqual(
    orderedWorkspaceImages(candidate, '1').map((row) => row.image.image_path),
    ['explanation', 'alternative'],
  );
});

test('2次保存は混在順序を挿入位置へ変換し、応答と配置の対応順を変えない', async () => {
  const { production } = await import('../ast-test-helpers.mjs');
  const source = production('api/importWorkspace.ts');
  let sent;
  const register = source.fn('registerCandidate', {
    orderedWorkspaceImages,
    FormData: globalThis.FormData,
    api: async (_url, options) => {
      sent = JSON.parse(options.body.get('payload'));
      return {};
    },
  });
  const candidate = {
    base_images: {
      problem: [{ image_path: 'images/old.png', workspace_order: 1 }],
      answers: {},
    },
    question: { text: '確認', blanks: [{ label: 'イ' }] },
    explanations: {},
    expected_id: 1,
    attachments: [
      { galleryId: 'last', target_label: null, workspace_order: 2 },
      { galleryId: 'first', target_label: null, workspace_order: 0 },
    ],
  };
  await register(candidate, [
    { id: 'first', file: new globalThis.Blob(['first']) },
    { id: 'last', file: new globalThis.Blob(['last']) },
  ]);
  assert.deepEqual(sent.question.images, [{ image_path: 'images/old.png' }]);
  assert.deepEqual(
    sent.attachments.map((item) => [item.file_index, item.position]),
    [
      [0, 2],
      [1, 0],
    ],
  );
  assert.ok(!JSON.stringify(sent).includes('workspace_order'));
});
