import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  classificationBranches,
  classificationPlacement,
  classificationLabel,
} from '../../src/components/classificationFilterModel.ts';
const fields = [
  { id: 1, name: '施工管理' },
  { id: 2, name: '土工' },
  { id: 3, name: '空の大分類' },
];
const subfields = [
  { id: 11, field_id: 1, name: '工程管理' },
  { id: 12, field_id: 1, name: '品質管理' },
  { id: 21, field_id: 2, name: '盛土 A' },
];
test('大分類名一致で配下すべて、小分類名一致で所属枝とその小分類だけを出す', () => {
  assert.deepEqual(
    classificationBranches(fields, subfields, '施工管理').map((row) =>
      row.children.map((child) => child.id),
    ),
    [[11, 12]],
  );
  assert.deepEqual(
    classificationBranches(fields, subfields, '品質').map((row) => ({
      id: row.id,
      children: row.children.map((child) => child.id),
    })),
    [{ id: 1, children: [12] }],
  );
  assert.deepEqual(
    classificationBranches(fields, subfields, ' 盛土 Ａ ').map((row) => row.id),
    [2],
  );
  assert.deepEqual(
    classificationBranches(fields, subfields, '存在しない分類'),
    [],
  );
  assert.equal(
    classificationBranches(fields, subfields, '')[2].children.length,
    0,
  );
  assert.equal(subfields.length, 3);
});
test('親全体・小分類・未設定・未分類・明示したすべてを区別して表示する', () => {
  const label = (field, subfield) =>
    classificationLabel({ field, subfield }, fields, subfields);
  assert.equal(label('', ''), 'ーーー');
  assert.equal(label('all', 'all'), 'すべての分類');
  assert.equal(label('1', 'all'), '施工管理すべて');
  assert.equal(label('1', '12'), '施工管理 ＞ 品質管理');
  assert.equal(label('1', 'unclassified'), '施工管理 ＞ 小分類未設定');
  assert.equal(label('all', 'unclassified'), 'すべての大分類 ＞ 小分類未設定');
  assert.equal(label('unclassified', ''), '未分類（大分類なし）');
});
test('取得できないIDや異なる親の小分類を、すべてや別分類と誤表示しない', () => {
  assert.match(
    classificationLabel({ field: '99', subfield: '' }, fields, subfields),
    /取得できない/,
  );
  assert.match(
    classificationLabel({ field: '1', subfield: '99' }, fields, subfields),
    /取得できない小分類/,
  );
  assert.match(
    classificationLabel({ field: '1', subfield: '21' }, fields, subfields),
    /選び直し/,
  );
});

test('狭い画面と下端の選択欄でもメニューを画面内へ配置する', () => {
  for (const [width, height, rect] of [
    [1440, 900, { left: 1200, top: 100, bottom: 150, width: 200 }],
    [320, 568, { left: 40, top: 400, bottom: 450, width: 240 }],
  ]) {
    const position = classificationPlacement(rect, width, height);
    const top =
      typeof position.top === 'number'
        ? position.top
        : height - position.bottom - position.maxHeight;
    assert.ok(position.left >= 0 && position.left + position.width <= width);
    assert.ok(top >= 0 && top + position.maxHeight <= height);
  }
});

test('メニューは内容に合わせて伸縮し、480pxを超えても画面内なら全体を表示する', () => {
  const rect = { left: 100, top: 300, bottom: 332, width: 250 };
  assert.equal(classificationPlacement(rect, 1440, 1000, 120).maxHeight, 120);
  assert.equal(classificationPlacement(rect, 1440, 1000, 800).maxHeight, 800);
  const long = classificationPlacement(rect, 1440, 1000, 2000);
  assert.equal(long.maxHeight, 976);
  assert.ok(long.top + long.maxHeight <= 1000);
});

test('ダイアログの枠の内側を渡すと、ポップアップはその範囲からはみ出さない', () => {
  const rect = { left: 40, top: 100, bottom: 140, width: 300 };
  // 390px の画面で、枠が 19〜356 のとき（内側 8px で 27〜348）
  const placed = classificationPlacement(rect, 390, 640, 300, 720, {
    left: 27,
    right: 348,
  });
  assert.equal(placed.left, 27);
  assert.equal(placed.width, 321);
  // 範囲が十分広ければ、希望の幅のまま
  const wide = classificationPlacement(rect, 1536, 640, 300, 720, {
    left: 378,
    right: 1142,
  });
  assert.equal(wide.width, 720);
  assert.equal(wide.left, 378);
});

test('ダイアログの枠の上下を渡すと、上に開いても枠の上の端を越えない', () => {
  // 枠の内側が 24〜596、ボタンが下のほう（420〜460）、中身が 500px
  const rect = { left: 40, top: 420, bottom: 460, width: 300 };
  const bounds = { left: 27, right: 348, top: 24, bottom: 596 };
  const placed = classificationPlacement(rect, 390, 620, 500, 720, bounds);
  assert.ok(placed.top >= 24);
  assert.ok(placed.top + placed.maxHeight <= 596);
  // 中身が上に収まるときは、ボタンのすぐ上に開く
  const small = classificationPlacement(rect, 390, 620, 200, 720, bounds);
  assert.equal(small.top, 420 - 200 - 4);
});
