import assert from 'node:assert/strict';
import { File } from 'node:buffer';
import { test } from 'node:test';
import { snapshotFromHistory } from '../../src/pages/admin/workspaceBackup.ts';
test('restore uses the checkpoint gallery and files, never the current gallery', () => {
  const oldFile = new File(['fixture'], 'old.png');
  const snapshot = {
    data: { candidates: [{ attachments: [{ galleryId: 'old' }] }] },
    gallery: [{ id: 'old', file: oldFile }],
    current: 0,
    formats: {},
    mode: 'edit',
  };
  const backup = { current: { ...snapshot, gallery: [{ id: 'new' }] } };
  const restored = snapshotFromHistory(backup, { snapshot });
  assert.equal(restored.gallery[0].file, oldFile);
  assert.equal(restored.gallery[0].id, 'old');
  assert.equal(restored.mode, 'edit');
  assert.throws(
    () =>
      snapshotFromHistory(backup, {
        data: snapshot.data,
        current: 0,
        formats: {},
      }),
    /画像/,
  );
  assert.equal(backup.current.gallery[0].id, 'new');
});
