import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';

const userPageSource = fs.readFileSync(
  new URL('../../src/pages/admin/A02UserManagementPage.tsx', import.meta.url),
  'utf8',
);
const csvImportSource = fs.readFileSync(
  new URL('../../src/pages/admin/UserCsvImport.tsx', import.meta.url),
  'utf8',
);

test('A02UserManagementPage は共通UI基盤（components/ui）から必要な部品をインポートして利用する', () => {
  // 共通UIからのインポートを確認
  assert.match(
    userPageSource,
    /import\s*\{[^}]*Button[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*Dialog[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*DialogHeader[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*Field[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*Input[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*SearchInput[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    userPageSource,
    /import\s*\{[^}]*Select[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );

  // ユーザ選択ダイアログで Dialog と DialogHeader を利用
  assert.match(userPageSource, /<Dialog[\s\S]*?ref=\{listDialog\}/);
  assert.match(userPageSource, /<DialogHeader[\s\S]*?title="ユーザを選ぶ"/);
  assert.match(
    userPageSource,
    /<DialogHeader[\s\S]*?closeLabel="利用者一覧を閉じる"/,
  );

  // 検索バーで SearchInput を利用
  assert.match(
    userPageSource,
    /<SearchInput[\s\S]*?aria-label="メールアドレス・氏名で検索"/,
  );

  // 絞り込みフィルターで Select を利用
  assert.match(userPageSource, /<Select[\s\S]*?label="権限"/);
  assert.match(userPageSource, /<Select[\s\S]*?label="学習状況"/);
  assert.match(userPageSource, /<Select[\s\S]*?label="受ける級"/);

  // 一括操作で Select と Button を利用
  assert.match(userPageSource, /<Select[\s\S]*?label="一括で設定する級"/);
  assert.match(userPageSource, /まとめて学習中にする/);
  assert.match(userPageSource, /まとめて学習中から外す/);
  assert.match(userPageSource, /選択した人の級を変更/);

  // 新規登録・編集フォームで Field, Input, Select, Button(submit) を利用
  assert.match(
    userPageSource,
    /<Button[^>]*?type="submit"[^>]*?variant="primary"[^>]*?>[\s\S]*?追加/,
  );
  assert.match(
    userPageSource,
    /<Button[^>]*?type="submit"[^>]*?variant="primary"[^>]*?>[\s\S]*?保存/,
  );
});

test('UserCsvImport は共通UIの FileInput と Button を利用し、ファイル未選択時は確認不可とする', () => {
  // 共通UIからのインポートを確認
  assert.match(
    csvImportSource,
    /import\s*\{[^}]*Button[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    csvImportSource,
    /import\s*\{[^}]*FileInput[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );

  // FileInput を利用
  assert.match(csvImportSource, /<FileInput[\s\S]*?accept="\.csv,text\/csv"/);
  assert.match(csvImportSource, /<FileInput[\s\S]*?aria-label="CSVファイル"/);

  // Button を利用
  assert.match(
    csvImportSource,
    /<Button[\s\S]*?variant="primary"[\s\S]*?>[\s\S]*?内容を確認/,
  );
  assert.match(
    csvImportSource,
    /<Button[\s\S]*?variant="primary"[\s\S]*?>[\s\S]*?一括登録する/,
  );

  // コンポーネント実行テスト（初期状態で「内容を確認」ボタンが無効であること）
  const CsvImport = production('pages/admin/UserCsvImport.tsx').fn(
    'UserCsvImport',
    {
      React,
      useRef: () => ({ current: null }),
      useState: (initial) => [initial, () => {}],
      Button: (props) => React.createElement('button', props),
      FileInput: (props) =>
        React.createElement('input', { type: 'file', ...props }),
      importUsersCsv: async () => [],
      previewUsersCsv: async () => [],
    },
  );

  const rendered = CsvImport({
    live: true,
    locked: false,
    perform: async () => {},
    onImported: () => {},
  });

  const html = renderToStaticMarkup(rendered);
  assert.match(html, /CSVファイル/);
  assert.match(html, /内容を確認/);
  // file === null のため disabled
  assert.match(html, /<button[^>]*?disabled=""[^>]*?>内容を確認<\/button>/);
});
