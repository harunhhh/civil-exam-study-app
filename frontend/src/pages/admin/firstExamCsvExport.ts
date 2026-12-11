import type {
  Candidate,
  CsvExport,
  ImportPreview,
} from '../../api/importWorkspace';
import { prepareFirstExamImages } from './firstExamImages.ts';

const questionColumns = [
  'grade',
  'year',
  'period',
  'number',
  'exam_section',
  'field',
  'subfield',
  'text',
  'choice_1',
  'choice_2',
  'choice_3',
  'choice_4',
  'correct_choice',
  'alt_choices',
  'explanation',
  'image_file',
  'image_files',
  'choice_images',
  'explanation_images',
];
const answerColumns = [
  'grade',
  'year',
  'period',
  'number',
  'correct_choice',
  'alt_choices',
  'explanation',
];

function csv(columns: string[], rows: Record<string, unknown>[]) {
  const cell = (value: unknown) => {
    const text =
      value == null
        ? ''
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return (
    '\uFEFF' +
    [
      columns.join(','),
      ...rows.map((row) => columns.map((key) => cell(row[key])).join(',')),
    ].join('\r\n') +
    '\r\n'
  );
}

// 一次は期と正答番号を持つ専用形式。二次の空欄・選択肢文字列の検証に通さない。
export async function exportFirstExamCsv(
  candidates: Candidate[],
  metadata: Pick<ImportPreview, 'fields' | 'subfields'>,
): Promise<CsvExport> {
  const active = candidates.filter((row) => !row.deleted);
  if (!active.length) throw new Error('出力できる問題がありません。');
  if (active.some((row) => !row.first_exam))
    throw new Error(
      '1次と2次はCSV形式が異なります。タブを分けて出力してください。',
    );
  const seen = new Set<string>();
  const imageFiles = new Set<string>();
  const warnings = new Set<string>();
  const rows: Record<string, unknown>[] = [];
  for (const candidate of active) {
    const fe = candidate.first_exam!;
    const title = `${fe.grade}級・${fe.year}年度・${fe.period || '通年'}・問題${fe.number}`;
    const key = JSON.stringify([fe.grade, fe.year, fe.period || '', fe.number]);
    if (seen.has(key)) throw new Error(`${title}：同じ問題が重複しています。`);
    seen.add(key);
    if (
      ![1, 2].includes(fe.grade) ||
      !Number.isInteger(fe.year) ||
      fe.year < 2000 ||
      fe.year > 2100 ||
      !Number.isInteger(fe.number) ||
      fe.number < 1 ||
      fe.number > 200 ||
      ![1, 2, 3, 4].includes(fe.correct_choice)
    )
      throw new Error(
        `${title}：級・年度・問題番号・正答番号を確認してください。`,
      );
    if (candidate.attachments.some((image) => !image.image_path))
      throw new Error(
        '未保存の画像があります。問題を保存してからCSVを出力してください。',
      );
    const images = await prepareFirstExamImages(candidate, [], async () => {
      throw new Error(
        '未保存の画像があります。問題を保存してからCSVを出力してください。',
      );
    });
    if (!fe.text.trim() && !images.paths.length)
      throw new Error(`${title}：問題文または問題画像を追加してください。`);
    const choices = [fe.choice_1, fe.choice_2, fe.choice_3, fe.choice_4];
    // 問題画像に本文と4択をまとめた保存形式では、個別の選択肢はすべて空になる。
    const combinedImage =
      images.paths.length > 0 &&
      choices.every((text) => !text.trim()) &&
      Object.values(images.choiceImages).every((paths) => !paths.length);
    if (
      !combinedImage &&
      choices.some(
        (text, index) =>
          !text.trim() && !images.choiceImages[String(index + 1)]?.length,
      )
    )
      throw new Error(
        `${title}：選択肢1〜4を入力するか、選択肢画像を追加してください。`,
      );
    const field = metadata.fields.find((item) => item.id === fe.field_id);
    const subfield = metadata.subfields.find(
      (item) => item.id === fe.subfield_id && item.field_id === fe.field_id,
    );
    if (
      (fe.field_id != null && !field) ||
      (fe.subfield_id != null && !subfield)
    )
      throw new Error(`${title}：分野情報の読み込み後に出力してください。`);
    for (const path of [
      ...images.paths,
      ...Object.values(images.choiceImages).flat(),
      ...images.explanationImages,
    ])
      imageFiles.add(path);
    if (
      images.paths.length > 1 ||
      images.explanationImages.length ||
      Object.values(images.choiceImages).some((paths) => paths.length)
    )
      warnings.add(
        '追加の問題画像・選択肢画像・解説画像の参照はJSON列に記録しています。現行のCSV取り込みはこれらの列を復元しないため、再取り込み時は画像を別途配置してください。',
      );
    if (choices.some((text) => !text.trim()))
      warnings.add(
        '画像のみの選択肢があります。現行のCSV取り込みは選択肢1〜4の文章が必要です。',
      );
    rows.push({
      ...fe,
      field: field?.name ?? '',
      subfield: subfield?.name ?? '',
      image_file: images.paths[0] ?? '',
      image_files: images.paths,
      choice_images: images.choiceImages,
      explanation_images: images.explanationImages,
    });
  }
  return {
    question_csv: csv(questionColumns, rows),
    answer_csv: csv(answerColumns, rows),
    question_filename: '1次_編集済み_問題.csv',
    answer_filename: '1次_編集済み_答え.csv',
    question_count: rows.length,
    answer_count: rows.length,
    image_files: [...imageFiles].sort(),
    warnings: [...warnings],
  };
}
