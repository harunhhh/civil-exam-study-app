import assert from 'node:assert/strict';
import { test } from 'node:test';
import { workspaceProduction } from '../workspace-test-helpers.mjs';
import { firstExamImagePaths } from '../../src/pages/admin/firstExamImages.ts';
import { exportFirstExamCsv } from '../../src/pages/admin/firstExamCsvExport.ts';

const page = workspaceProduction();
const convert = page.fn('candidateFromFirstExam', {
  firstExamImagePaths,
  firstExamAnswer: page.fn('firstExamAnswer', {}),
});
const metadata = { fields: [{ id: 1, name: '分野' }], subfields: [] };
function draft(patch = {}) {
  return convert({
    id: 1,
    grade: 2,
    year: 2016,
    period: '前期',
    number: 1,
    text: '架空の問題\n"引用",カンマ',
    choice_1: 'A',
    choice_2: 'B',
    choice_3: 'C',
    choice_4: 'D',
    correct_choice: 1,
    alt_choices: '2',
    explanation: '解説\n続き',
    image_file: null,
    field_id: 1,
    subfield_id: null,
    ...patch,
  });
}

test('一次は空欄記号を要求せず、期・正答番号・改行・引用符を専用CSVに保持する', async () => {
  const candidates = ['前期', '後期', 'A', 'B'].map((period, index) =>
    draft({ id: index + 1, period, correct_choice: index + 1 }),
  );
  const before = globalThis.structuredClone(candidates);
  const result = await exportFirstExamCsv(candidates, metadata);
  assert.equal(result.question_count, 4);
  assert.equal(result.answer_count, 4);
  assert.ok(result.question_csv.startsWith('\uFEFFgrade,year,period,number'));
  assert.ok(result.question_csv.includes('"架空の問題\n""引用"",カンマ"'));
  assert.ok(result.answer_csv.includes('2,2016,B,1,4,2,"解説\n続き"'));
  assert.ok(!result.question_csv.includes('{{1}}'));
  assert.deepEqual(candidates, before);
});

test('同文の選択肢も番号を保ち、削除タブを出力せず、重複と混在は止める', async () => {
  const candidate = draft({ choice_2: 'A' });
  const removed = draft();
  removed.deleted = true;
  assert.equal(
    (await exportFirstExamCsv([candidate, removed], metadata)).question_count,
    1,
  );
  await assert.rejects(
    exportFirstExamCsv([candidate, candidate], metadata),
    /重複/,
  );
  const second = globalThis.structuredClone(candidate);
  delete second.first_exam;
  await assert.rejects(
    exportFirstExamCsv([candidate, second], metadata),
    /1次と2次/,
  );
  await assert.rejects(
    exportFirstExamCsv([removed], metadata),
    /出力できる問題/,
  );
});

test('配置順と画像参照を保持し、現行取り込みの制限を明示する。画像アップロードはしない', async () => {
  const candidate = draft({
    image_files: ['images/b.png', 'images/a.png'],
    choice_images: { 2: ['images/choice.png'] },
    explanation_images: ['images/explain.png'],
  });
  const result = await exportFirstExamCsv([candidate], metadata);
  assert.deepEqual(result.image_files, [
    'images/a.png',
    'images/b.png',
    'images/choice.png',
    'images/explain.png',
  ]);
  assert.ok(
    result.question_csv.includes('[""images/b.png"",""images/a.png""]'),
  );
  assert.match(result.warnings.join('\n'), /復元しない/);
  candidate.attachments.push({ galleryId: 'pending', target_label: null });
  await assert.rejects(
    exportFirstExamCsv([candidate], metadata),
    /未保存の画像/,
  );
});

test('一次CSV出力は専用処理を使い、二次のCSV APIへ送信しない', async () => {
  const candidates = [draft()];
  let exported;
  let opened = 0;
  await page.fn('prepareCsvExport', {
    data: { candidates },
    metadata,
    formats: {},
    gallery: [],
    run: async (_, action) => action(),
    exportFirstExamCsv,
    exportWorkspaceCsv: () => {
      throw new Error('二次APIを呼んだ');
    },
    setCsvExport: (value) => {
      exported = value;
    },
    setExportYear() {},
    exportDialog: {
      current: {
        showModal: () => {
          opened++;
        },
      },
    },
  })();
  assert.equal(exported.question_count, 1);
  assert.equal(opened, 1);
});

test('問題・選択肢一体型の画像も一括出力でき、参照・正答番号・取り込み制限を保持する', async () => {
  const combined = draft({
    text: '',
    choice_1: '',
    choice_2: '',
    choice_3: '',
    choice_4: '',
    correct_choice: 3,
    image_file: 'images/whole-question.png',
  });
  const before = globalThis.structuredClone(combined);
  const result = await exportFirstExamCsv(
    [combined, draft({ id: 2, number: 2 })],
    metadata,
  );
  assert.equal(result.question_count, 2);
  assert.equal(result.answer_count, 2);
  assert.deepEqual(result.image_files, ['images/whole-question.png']);
  assert.ok(result.question_csv.includes('images/whole-question.png'));
  assert.ok(result.question_csv.includes(',3,2,'));
  assert.ok(result.answer_csv.includes('2,2016,前期,1,3,2,'));
  assert.match(
    result.warnings.join('\n'),
    /CSV取り込みは選択肢1〜4の文章が必要/,
  );
  assert.deepEqual(combined, before);
});

test('一体型画像の例外でも、画像なし・一部だけ欠けた選択肢・未保存画像は拒否する', async () => {
  const emptyChoices = {
    choice_1: '',
    choice_2: '',
    choice_3: '',
    choice_4: '',
  };
  await assert.rejects(
    exportFirstExamCsv([draft(emptyChoices)], metadata),
    /選択肢1〜4/,
  );
  await assert.rejects(
    exportFirstExamCsv(
      [draft({ image_file: 'images/diagram.png', choice_4: '' })],
      metadata,
    ),
    /選択肢1〜4/,
  );
  const pending = draft({
    ...emptyChoices,
    image_file: 'images/whole-question.png',
  });
  pending.attachments.push({ galleryId: 'pending', target_label: null });
  await assert.rejects(exportFirstExamCsv([pending], metadata), /未保存の画像/);
});
