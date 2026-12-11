import assert from 'node:assert/strict';
import { test } from 'node:test';
import { production } from '../ast-test-helpers.mjs';

const cropDialog = production('pages/admin/ImageCropDialog.tsx');

test('ImageCropDialog にドラッグ中のオートスクロール（自動追尾）ロジックが存在すること', () => {
  const code = cropDialog.source.text;
  assert.ok(
    code.includes('updateScrollVelocity'),
    'updateScrollVelocity 関数が存在すること',
  );
  assert.ok(
    code.includes('scrollLoop'),
    'scrollLoop（オートスクロールループ）が存在すること',
  );
  assert.ok(
    code.includes('requestAnimationFrame'),
    'requestAnimationFrame によるアニメーション追従が存在すること',
  );
  assert.ok(
    code.includes('EDGE_ZONE'),
    '端付近の判定領域（EDGE_ZONE）が定義されていること',
  );
});
