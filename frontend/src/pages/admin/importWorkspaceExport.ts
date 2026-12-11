import type { Candidate, GalleryImage } from '../../api/importWorkspace';
import {
  formatOf,
  prepareCandidate,
  type InputFormat,
} from './importWorkspaceDraft.ts';
import { formatEraYear } from '../../utils/era.ts';

// DBの保存状態を変えず、非表示の画像も「配置されているか」で出力する。
export function csvExportRows(
  candidates: Candidate[],
  formats: Record<string, InputFormat>,
  gallery: GalleryImage[],
) {
  const active = candidates.filter((row) => !row.deleted);
  if (!active.length) throw new Error('出力できる問題がありません。');
  const named = new Map<string, string>();
  return active.map((row) => {
    if (
      !row.key.startsWith('manual:') &&
      !row.key.startsWith('db:') &&
      !row.csv_source
    )
      throw new Error(
        '元CSVの補足情報を保持するため、CSVを取り込み直してから出力してください。',
      );
    let prepared: Candidate;
    try {
      prepared = prepareCandidate(
        row,
        formats[row.key] ?? formatOf(row.question),
      );
    } catch (error) {
      throw new Error(
        `${row.question.grade}級・${formatEraYear(row.question.year)}・問題${row.question.number}：${error instanceof Error ? error.message : '入力内容を確認してください。'}`,
        { cause: error },
      );
    }
    const images = (target: string | null) =>
      [
        ...(target === null
          ? (row.base_images?.problem ?? [])
          : (row.base_images?.answers[target] ?? [])),
        ...row.attachments
          .filter((attachment) => attachment.target_label === target)
          .map((attachment) => {
            if (attachment.image_path)
              return {
                image_path: attachment.image_path,
                sub_question_number: attachment.sub_question_number,
                purpose: attachment.purpose,
              };
            const image = gallery.find(
              (item) => item.id === attachment.galleryId,
            );
            if (!image)
              throw new Error(
                '配置した画像が見つかりません。選び直してください。',
              );
            return {
              image_path: `images/${image.file.name}`,
              sub_question_number: attachment.sub_question_number,
              purpose: attachment.purpose,
            };
          }),
      ].map(({ image_path, sub_question_number, purpose }) => ({
        image_path,
        ...(target === null
          ? { sub_question_number }
          : purpose === 'alternative'
            ? { purpose }
            : {}),
      }));
    // 同名の未保存画像を別ファイルとして配置してもCSVでは区別できない。
    for (const binding of row.attachments.filter((item) => !item.image_path)) {
      const image = gallery.find((item) => item.id === binding.galleryId);
      if (!image) continue;
      if (named.has(image.file.name) && named.get(image.file.name) !== image.id)
        throw new Error(
          '同名で異なる画像があります。問題を保存してからCSVを出力してください。',
        );
      named.set(image.file.name, image.id);
    }
    return {
      question: {
        ...prepared.question,
        exam_section: prepared.question.exam_section ?? 'required',
        images: images(null),
        blanks: prepared.question.blanks.map((blank) => ({
          ...blank,
          images: images(blank.label),
        })),
      },
      explanations: prepared.explanations,
      csv_source: prepared.csv_source,
    };
  });
}

export function saveButtonLabel(
  saving: boolean,
  registered: boolean,
  compact = false,
) {
  if (saving) return '保存中…';
  if (registered) return '✓ 保存済み';
  return compact ? '保存' : 'この問題を保存';
}

export function downloadCsv(text: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([text], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  // ブラウザがダウンロードを開始するまでURLを保持する。
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type CsvDownloadMode = 'question' | 'answer' | 'both';
export function csvDownloadFiles(
  data: import('../../api/importWorkspace').CsvExport,
  mode: CsvDownloadMode,
) {
  return [
    ...(mode !== 'answer'
      ? [{ text: data.question_csv, filename: data.question_filename }]
      : []),
    ...(mode !== 'question'
      ? [{ text: data.answer_csv, filename: data.answer_filename }]
      : []),
  ];
}
export function downloadCsvFiles(
  data: import('../../api/importWorkspace').CsvExport,
  mode: CsvDownloadMode,
) {
  for (const file of csvDownloadFiles(data, mode))
    downloadCsv(file.text, file.filename);
}
