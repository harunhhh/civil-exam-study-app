import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { URL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { production } from '../ast-test-helpers.mjs';
import {
  filterGradeUsers,
  selectShownGradeUsers,
  toggleGradeUser,
} from '../../src/pages/admin/gradeUserSelection.ts';
import { targetGradeLabel } from '../../src/pages/admin/userManagementPreview.ts';
import { hasMissingExplanation } from '../../src/pages/admin/questionEditPreview.ts';

function readSource(relativePath) {
  return fs.readFileSync(
    new URL(`../../src/${relativePath}`, import.meta.url),
    'utf8',
  );
}

test('管理メニュー・試験日設定画面群（A01, A06, ExamDateGrades）は共通UI部品を適用し、日付入力制約を維持する', () => {
  const menuSource = readSource('pages/admin/A01AdminMenuPage.tsx');
  const examDatesSource = readSource('pages/admin/A06ExamDatesPage.tsx');
  const examDateGradesSource = readSource('pages/admin/ExamDateGrades.tsx');

  // A01AdminMenuPage: 戻るボタンに Button を適用し、メニューカードは維持
  assert.match(
    menuSource,
    /import\s*\{[^}]*Button[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(menuSource, /<Button[\s\S]*?← 学習ホームへ/);
  assert.match(menuSource, /className="admin-menu-card"/);

  // A06ExamDatesPage: Button, Field, Input, Select を利用し、日付入力（type="date", min, max）を維持
  assert.match(
    examDatesSource,
    /import\s*\{[^}]*Button[^}]*Field[^}]*Input[^}]*Select[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(examDatesSource, /<Select[\s\S]*?label="対象の級"/);
  assert.match(
    examDatesSource,
    /<Input[\s\S]*?type="date"[\s\S]*?min="2000-01-01"[\s\S]*?max="9999-12-31"/,
  );
  assert.match(
    examDatesSource,
    /<Button[\s\S]*?type="submit"[\s\S]*?variant="primary"/,
  );

  // ExamDateGrades: 再読み込みに Button を利用し、試験日選択の checkbox は維持
  assert.match(
    examDateGradesSource,
    /import\s*\{[^}]*Button[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(examDateGradesSource, /type="checkbox"/);
});

test('成績確認・回答履歴画面群（A08, GradeUserPicker, AdminAnswerHistory）は共通UI部品を適用する', () => {
  const gradesSource = readSource('pages/admin/A08GradesPage.tsx');
  const pickerSource = readSource('pages/admin/GradeUserPicker.tsx');
  const historySource = readSource('pages/admin/AdminAnswerHistory.tsx');

  // A08GradesPage: Button, Field, FilterSelect, Select, groupFilterYears を components/ui からインポート
  assert.match(
    gradesSource,
    /import\s*\{[\s\S]*?Button[\s\S]*?Field[\s\S]*?FilterSelect[\s\S]*?Select[\s\S]*?groupFilterYears[\s\S]*?\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(gradesSource, /<Select[\s\S]*?label="表示対象"/);
  assert.match(gradesSource, /<Select[\s\S]*?label="試験種別"/);
  assert.match(gradesSource, /<Select[\s\S]*?label="級"/);
  assert.match(gradesSource, /<Select[\s\S]*?label="区分"/);
  assert.match(gradesSource, /<FilterSelect[\s\S]*?label="問題の年度"/);
  assert.match(gradesSource, /<FilterSelect[\s\S]*?label="分野"/);
  assert.match(
    gradesSource,
    /<Select[\s\S]*?label="記述問題の答えを見るユーザ"/,
  );

  // GradeUserPicker: SearchInput, Field, Button を利用し、絞り込み・一括選択が動作する
  assert.match(
    pickerSource,
    /import\s*\{[^}]*Button[^}]*Field[^}]*SearchInput[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  const Picker = production('pages/admin/GradeUserPicker.tsx').fn(
    'GradeUserPicker',
    {
      React,
      useState: (initial) => [initial, () => {}],
      Button: (props) => React.createElement('button', props),
      Field: ({ as: Tag = 'label', ...props }) =>
        React.createElement(Tag, props),
      SearchInput: (props) =>
        React.createElement('input', { type: 'search', ...props }),
      filterGradeUsers,
      selectShownGradeUsers,
      toggleGradeUser,
      targetGradeLabel,
    },
  );
  const pickerHtml = renderToStaticMarkup(
    Picker({
      users: [
        {
          id: 1,
          name: '山田太郎',
          loginId: 'yamada@example.com',
          role: 'learner',
          targetGrade: '1',
          isStudying: true,
        },
      ],
      selected: [1],
      onChange: () => {},
    }),
  );
  assert.match(pickerHtml, /type="search"/);
  assert.match(pickerHtml, /全員を選ぶ/);
  assert.match(pickerHtml, /選択をすべて外す/);

  // AdminAnswerHistory: 再読み込みとページ送りに Button を利用
  assert.match(
    historySource,
    /import\s*\{[^}]*Button[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(historySource, /← 新しい記録/);
  assert.match(historySource, /古い記録 →/);
});

test('分類・分野編集画面群（ClassificationEditorPage, FieldManagementPanel, FieldOrderDialog）と報告一覧（A12）は共通UI部品を適用する', () => {
  const classificationSource = readSource(
    'pages/admin/ClassificationEditorPage.tsx',
  );
  const fieldPanelSource = readSource('pages/admin/FieldManagementPanel.tsx');
  const fieldOrderSource = readSource('pages/admin/FieldOrderDialog.tsx');
  const reportListSource = readSource('pages/admin/A12ReportListPage.tsx');

  // ClassificationEditorPage: Dialog, DialogHeader, Field, Input, Button を利用しつつ DnD ハンドルを維持
  assert.match(
    classificationSource,
    /import\s*\{[\s\S]*?Button[\s\S]*?Dialog[\s\S]*?DialogHeader[\s\S]*?Field[\s\S]*?Input[\s\S]*?\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    classificationSource,
    /<DialogHeader[\s\S]*?titleId="classification-name-title"/,
  );
  assert.match(classificationSource, /classification-drag-handle/);

  // FieldManagementPanel & FieldOrderDialog
  assert.match(
    fieldPanelSource,
    /import\s*\{[^}]*Button[^}]*Field[^}]*Input[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    fieldOrderSource,
    /import\s*\{[^}]*Button[^}]*Dialog[^}]*DialogHeader[^}]*\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(
    fieldOrderSource,
    /<DialogHeader[\s\S]*?title="分野の表示順を変更"/,
  );

  // A12ReportListPage: Button, Field, Select を components/ui からインポートして利用
  assert.match(
    reportListSource,
    /import\s*\{[\s\S]*?Button[\s\S]*?Field[\s\S]*?Select[\s\S]*?\}\s*from\s*['"]\.\.\/\.\.\/components\/ui['"]/,
  );
  assert.match(reportListSource, /<Select[\s\S]*?label="対応状況"/);
  assert.match(reportListSource, /<Select[\s\S]*?label="試験区分"/);
});

test('解説が画像のみの場合でも未登録と誤判定せず、テキストまたは解説画像があれば解説ありと判定する', () => {
  // 1. テキスト解説あり・画像なし -> 解説あり (hasMissingExplanation = false)
  assert.equal(
    hasMissingExplanation({
      id: 1,
      grade: '2',
      year: '2026',
      number: '1',
      field: '土工',
      fieldId: 1,
      diagram: false,
      image: null,
      deletedAt: null,
      text: '問題文',
      blanks: [
        {
          id: 1,
          label: 'イ',
          answer: '1',
          alternatives: '',
          choices: '',
          explanation: '解説テキストです',
        },
      ],
    }),
    false,
  );

  // 2. テキスト解説なし・解説画像あり -> 解説あり (hasMissingExplanation = false)
  assert.equal(
    hasMissingExplanation({
      id: 2,
      grade: '2',
      year: '2026',
      number: '1',
      field: '土工',
      fieldId: 1,
      diagram: false,
      image: null,
      deletedAt: null,
      text: '問題文',
      blanks: [
        {
          id: 1,
          label: 'イ',
          answer: '1',
          alternatives: '',
          choices: '',
          explanation: '',
          images: [{ image_path: 'images/exp1.png', purpose: 'explanation' }],
        },
      ],
    }),
    false,
  );

  // 3. テキスト解説なし・解説画像なし -> 未登録あり (hasMissingExplanation = true)
  assert.equal(
    hasMissingExplanation({
      id: 3,
      grade: '2',
      year: '2026',
      number: '1',
      field: '土工',
      fieldId: 1,
      diagram: false,
      image: null,
      deletedAt: null,
      text: '問題文',
      blanks: [
        {
          id: 1,
          label: 'イ',
          answer: '1',
          alternatives: '',
          choices: '',
          explanation: '',
        },
      ],
    }),
    true,
  );
});
