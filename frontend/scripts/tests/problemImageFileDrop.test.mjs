import { workspaceProduction } from '../workspace-test-helpers.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import React from 'react';
import { production } from '../ast-test-helpers.mjs';

const tools = production('pages/admin/ImportImageTools.tsx');
const page = workspaceProduction('WorkspaceImageZone');
const MAX_GALLERY_IMAGES = page.variable('MAX_GALLERY_IMAGES', {});
const MAX_GALLERY_BYTES = page.variable('MAX_GALLERY_BYTES', {});
const IMAGE_TYPE = 'application/x-shiken-import-image';
function zone({ disabled = false, acceptsFiles = true, images = [] } = {}) {
  const placed = [];
  const files = [];
  const Component = tools.fn('ImageDropZone', {
    React,
    IMAGE_TYPE,
    useState: () => [false, () => {}],
  });
  const tree = Component({
    title: '問題文に画像を追加',
    images,
    disabled,
    onPlace: (...args) => placed.push(args),
    onFiles: acceptsFiles ? (value) => files.push(value) : undefined,
  });
  return { tree, placed, files };
}
function event(types, files = [], id = '') {
  const state = { prevented: false, stopped: false };
  return {
    state,
    dataTransfer: {
      types,
      files,
      getData: (type) => (type === IMAGE_TYPE ? id : ''),
      dropEffect: 'none',
    },
    preventDefault() {
      state.prevented = true;
    },
    stopPropagation() {
      state.stopped = true;
    },
  };
}

test('エクスプローラーからの画像ドロップを受け付け、複数ファイルを既存の追加処理へ渡す', () => {
  const { tree, files, placed } = zone();
  const hover = event(['Files']);
  tree.props.onDragOver(hover);
  assert.equal(hover.state.prevented, true);
  assert.equal(hover.dataTransfer.dropEffect, 'copy');
  const selected = [{ name: 'a.png' }, { name: 'b.jpg' }];
  const dropped = event(['Files'], selected);
  tree.props.onDrop(dropped);
  assert.deepEqual(files, [selected]);
  assert.equal(files[0][0], selected[0]);
  assert.deepEqual(placed, []);
  assert.deepEqual(dropped.state, { prevented: true, stopped: true });
});

test('画面内からの画像配置は従来の経路を使う', () => {
  const { tree, placed, files } = zone();
  const dropped = event([IMAGE_TYPE], [], 'gallery-image');
  tree.props.onDragOver(dropped);
  tree.props.onDrop(dropped);
  assert.deepEqual(placed, [['gallery-image', undefined]]);
  assert.deepEqual(files, []);
});

test('無効時・対象外の枠・テキスト・空のドロップでは画像を追加しない', () => {
  for (const [options, dropped] of [
    [{ disabled: true }, event(['Files'], [{ name: 'a.png' }])],
    [{ acceptsFiles: false }, event(['Files'], [{ name: 'a.png' }])],
    [{}, event(['text/plain'])],
    [{}, event(['Files'])],
  ]) {
    const { tree, files, placed } = zone(options);
    tree.props.onDrop(dropped);
    assert.deepEqual(files, []);
    assert.deepEqual(placed, []);
  }
});

test('ファイルの追加先は選択中の共通問題文／小問にし、解答欄には追加しない', () => {
  const node = page.nodes.find(
    (node) =>
      page.ts.isJsxSelfClosingElement(node) &&
      node.tagName.getText(page.source) === 'ImageDropZone',
  );
  const attribute = node.attributes.properties.find(
    (attr) => attr.name?.getText(page.source) === 'onFiles',
  );
  for (const subNumber of [null, 3]) {
    const calls = [];
    const onFiles = page.evaluate(attribute.initializer.expression, {
      target: null,
      activeSub: subNumber,
      purpose: 'explanation',
      addImages: (...args) => calls.push(args),
    });
    const selected = [{ name: 'a.png' }];
    onFiles(selected);
    assert.deepEqual(calls, [
      [selected, { label: null, subNumber, purpose: 'explanation' }],
    ]);
  }
  assert.equal(
    page.evaluate(attribute.initializer.expression, {
      target: '1',
      candidate: null,
    }),
    undefined,
  );
  const calls = [];
  const onExplanationFiles = page.evaluate(attribute.initializer.expression, {
    target: '1',
    candidate: { first_exam: {} },
    purpose: 'explanation',
    addImages: (...args) => calls.push(args),
  });
  const files = [{ name: 'explanation.png' }];
  onExplanationFiles(files);
  assert.deepEqual(calls, [
    [files, { label: '1', subNumber: null, purpose: 'explanation' }],
  ]);
});

test('直接ドロップでも既存の形式・容量・枚数制限を通す', async () => {
  for (const [file, gallery, expected] of [
    [
      { name: 'not-image.pdf', type: 'application/pdf', size: 1 },
      [],
      /画像はPNG・JPEG・GIF・WebP/,
    ],
    [
      { name: 'large.png', type: 'image/png', size: 10 * 1024 * 1024 + 1 },
      [],
      /画像はPNG・JPEG・GIF・WebP/,
    ],
    [
      { name: 'over-limit.png', type: 'image/png', size: 1 },
      Array.from({ length: MAX_GALLERY_IMAGES }, () => ({ file: { size: 1 } })),
      /画像はPNG・JPEG・GIF・WebP/,
    ],
    [
      { name: 'total.png', type: 'image/png', size: 1 },
      Array.from({ length: 11 }, () => ({ file: { size: 10 * 1024 * 1024 } })),
      /合計100MB/,
    ],
  ]) {
    const addImages = page.fn('addImages', {
      gallery,
      MAX_GALLERY_IMAGES,
      MAX_GALLERY_BYTES,
      run: async (_, action) => action(),
    });
    await assert.rejects(
      addImages([file], { label: null, subNumber: null }),
      expected,
    );
  }
});
