import assert from 'node:assert/strict';
import { scrollExperiencePreview } from '../../src/experience/previewScroll.ts';
const calls = [];
let rect = { top: 900, height: 100 };
const panel = {
  clientTop: 1,
  scrollTop: 200,
  clientHeight: 400,
  getBoundingClientRect: () => ({ top: 100 }),
  querySelector: (selector) =>
    selector === '[data-experience-preview-id="section-7"]'
      ? { getBoundingClientRect: () => rect }
      : null,
  scrollTo: (options) => calls.push(options),
};
// 下に隠れた項目はプレビュー内部へ移動する。
scrollExperiencePreview(panel, 'section-7');
assert.deepEqual(calls.pop(), { top: 987, behavior: 'smooth' });
// 見えている項目では不要な移動を起こさない。
rect = { top: 150, height: 100 };
scrollExperiencePreview(panel, 'section-7');
assert.equal(calls.length, 0);
// 上に隠れた項目・動きを減らす設定も扱う。
rect = { top: -200, height: 100 };
scrollExperiencePreview(panel, 'section-7', 'auto');
assert.deepEqual(calls.pop(), { top: 0, behavior: 'auto' });
scrollExperiencePreview(panel, 'missing');
assert.equal(calls.length, 0);
