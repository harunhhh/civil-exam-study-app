import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  manualCandidate,
  closeWorkspaceTab,
  filterWorkspaceImages,
} from '../../src/pages/admin/importWorkspaceDraft.ts';
import {
  rememberSavedImageUsage,
  workspaceImageUsages,
} from '../../src/pages/admin/workspaceImageUsage.ts';

function fixture(first = true) {
  const row = manualCandidate([]);
  row.expected_id = 7;
  if (first) row.first_exam = { id: 7 };
  row.attachments = [
    { galleryId: 'used', target_label: null, image_path: 'images/saved.png' },
  ];
  return row;
}

test('保存成功後にタブを閉じても使用中・使用先を保持し、未使用には戻さない', () => {
  const row = fixture();
  const original = [{ id: 'used' }, { id: 'unused' }];
  const gallery = rememberSavedImageUsage(original, row);
  const closed = closeWorkspaceTab([row], row.key, 0);
  assert.equal(original[0].saved_usages, undefined);
  const usages = workspaceImageUsages(gallery[0], closed.candidates, []);
  assert.equal(usages.length, 1);
  assert.match(usages[0].title, /保存済み/);
  const used = new Set(
    gallery
      .filter(
        (image) => workspaceImageUsages(image, closed.candidates, []).length,
      )
      .map((image) => image.id),
  );
  assert.deepEqual(
    filterWorkspaceImages(
      gallery,
      [],
      'visible',
      'unused',
      used,
      new Set(),
    ).map((image) => image.id),
    ['unused'],
  );
  assert.deepEqual(
    filterWorkspaceImages(gallery, [], 'visible', 'used', used, new Set()).map(
      (image) => image.id,
    ),
    ['used'],
  );
  const restored = globalThis.structuredClone(gallery);
  assert.equal(workspaceImageUsages(restored[0], [], []).length, 1);
});

test('未保存配置はタブを閉じると未使用に戻り、保存失敗の画像を使用済みにしない', () => {
  const row = fixture();
  delete row.attachments[0].image_path;
  const gallery = rememberSavedImageUsage([{ id: 'used' }], row);
  assert.equal(workspaceImageUsages(gallery[0], [row], []).length, 1);
  assert.equal(workspaceImageUsages(gallery[0], [], []).length, 0);
});

test('再保存で外した使用先だけを解除し、同じ数値IDの別試験の使用先を保持する', () => {
  const first = fixture();
  const second = fixture(false);
  let gallery = rememberSavedImageUsage([{ id: 'used' }], first);
  gallery = rememberSavedImageUsage(gallery, second);
  assert.equal(gallery[0].saved_usages.length, 2);
  const changed = { ...first, attachments: [] };
  gallery = rememberSavedImageUsage(gallery, changed);
  assert.deepEqual(
    gallery[0].saved_usages.map((row) => row.question_key),
    ['second:7'],
  );
});

test('保存した配置を重複表示せず、再読込で既存画像へ移った参照も維持する', () => {
  const row = fixture();
  const gallery = rememberSavedImageUsage([{ id: 'used' }], row);
  assert.equal(workspaceImageUsages(gallery[0], [row], [row.key]).length, 1);
  const reopened = {
    ...row,
    attachments: [],
    base_images: { problem: [{ image_path: 'images/saved.png' }], answers: {} },
  };
  assert.equal(
    rememberSavedImageUsage(gallery, reopened)[0].saved_usages.length,
    1,
  );
});
