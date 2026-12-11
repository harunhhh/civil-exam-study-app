import { orderedWorkspaceImages } from '../pages/admin/workspaceImageOrder.ts';
import { api } from './client';

export type ImportImage = {
  workspace_order?: number;
  purpose?: 'explanation' | 'alternative';
  sub_question_number?: number | null;
  image_path: string;
  label?: string | null;
  image_id?: number;
};
export type SavedImport = {
  question_id: number;
  version: number;
  blanks?: { blank_id?: number; label: string; explanation: string | null }[];
  sub_questions?: { number: number; text: string; sub_question_id?: number }[];
  import_attachments: {
    target_label: string | null;
    purpose?: 'explanation' | 'alternative';
    image_path: string;
    sub_question_number?: number | null;
  }[];
};
export type ImportBlank = {
  blank_id?: number;
  label: string;
  correct_answer: string;
  alt_answers: string[];
  choices?: string[] | null;
  choice_images?: Record<string, { label: string | null; url: string }[]>;
  sub_question_number?: number | null;
  answer_count?: number | null;
  key_points?: string[] | null;
  images?: ImportImage[];
};
export type ImportQuestion = {
  grade: number;
  year: number;
  number: number;
  field_id: number | null;
  subfield_id?: number | null;
  question_type: string;
  text: string;
  sub_questions?: { number: number; text: string; sub_question_id?: number }[];
  blanks: ImportBlank[];
  version?: number;
  classification_status?: string;
  classification_note?: string | null;
  source?: string | null;
  exam_section?: string | null;
  editor_state?: {
    formats?: Record<string, string>;
    blank_formats?: Record<string, string>;
    csv_source?: Candidate['csv_source'];
  } | null;
  preserve_removed?: boolean;
  images?: ImportImage[];
};
export type Candidate = {
  origin?: 'record' | 'csv' | 'manual';
  key: string;
  question: ImportQuestion;
  expected_id: number | null;
  deleted: boolean;
  explanations: Record<string, string>;
  image_hints: string[];
  first_exam?: import('./firstExam').FirstExamQuestion;
  csv_source?: {
    questions: Record<string, string>[];
    answers: Record<string, Record<string, string>>;
  };
  base_images?: {
    problem: ImportImage[];
    answers: Record<string, ImportImage[]>;
  };
  saved_in_workspace?: boolean;
  protected_labels?: string[];
  protected_sub_numbers?: number[];
  attachments: {
    workspace_order?: number;
    sub_question_number?: number | null;
    purpose?: 'explanation' | 'alternative';
    galleryId: string;
    target_label: string | null;
    image_path?: string;
  }[];
};
export type ImportPreview = {
  candidates: Candidate[];
  total: number;
  warnings: string[];
  skipped: string[];
  fields: { id: number; name: string }[];
  subfields: { id: number; field_id: number; name: string }[];
};
export type GalleryImage = {
  id: string;
  saved_usages?: {
    question_key: string;
    grade: number;
    year: number;
    number: number;
    target_label: string | null;
    sub_question_number?: number | null;
    purpose?: 'explanation' | 'alternative';
    image_path: string;
  }[];
  displayName?: string;
  name: string;
  source: string;
  page?: number;
  kind?: string;
  question_number?: number;
  target_label?: string | null;
  period?: string | null;
  answers?: Record<string, number>;
  url: string;
  file: File;
};
export type CsvExport = {
  question_csv: string;
  answer_csv: string;
  question_filename: string;
  answer_filename: string;
  question_count: number;
  answer_count: number;
  warnings: string[];
  image_files: string[];
};
export const exportWorkspaceCsv = (
  candidates: Pick<Candidate, 'question' | 'explanations' | 'csv_source'>[],
) =>
  api<CsvExport>('/admin/import-workspace/csv-export', {
    method: 'POST',
    body: JSON.stringify({ candidates }),
  });
export async function previewCsvPair(question: File, answer: File) {
  const form = new FormData();
  form.append('question_file', question);
  form.append('answer_file', answer);
  const result = await api<ImportPreview>(
    '/admin/import-workspace/csv-preview',
    { method: 'POST', body: form },
  );
  return {
    ...result,
    candidates: result.candidates.map((candidate) => ({
      ...candidate,
      origin: 'csv' as const,
      attachments: [],
      protected_labels:
        candidate.protected_labels ??
        (candidate.expected_id
          ? candidate.question.blanks.map((blank) => blank.label)
          : []),
      protected_sub_numbers: candidate.expected_id
        ? (candidate.question.sub_questions ?? []).map((sub) => sub.number)
        : [],
    })),
  };
}
export async function extractPdfImages(
  files: File[],
  mode: 'add' | 'edit' = 'add',
): Promise<{ images: GalleryImage[]; warnings: string[] }> {
  const form = new FormData();
  files.forEach((file) => form.append('files', file));
  const query = mode ? `?mode=${encodeURIComponent(mode)}` : '';
  const result = await api<{
    images: {
      name: string;
      source: string;
      page: number;
      kind: string;
      question_number?: number;
      target_label?: string | null;
      period?: string | null;
      answers?: Record<string, number>;
      data_url: string;
    }[];
    warnings: string[];
  }>(`/admin/import-workspace/pdf-images${query}`, {
    method: 'POST',
    body: form,
  });
  return {
    warnings: result.warnings,
    images: result.images.map((item) => {
      const bytes = Uint8Array.from(atob(item.data_url.split(',')[1]), (char) =>
        char.charCodeAt(0),
      );
      return {
        ...item,
        id: crypto.randomUUID(),
        url: item.data_url,
        file: new File([bytes], item.name, { type: 'image/png' }),
      };
    }),
  };
}
export async function registerCandidate(
  candidate: Candidate,
  gallery: GalleryImage[],
) {
  if (candidate.expected_id && !candidate.base_images)
    throw new Error(
      '既存画像を保持するため、画面を再読み込みしてCSVを取り込み直してください。',
    );
  const pending = candidate.attachments.filter(
    (attachment) => !attachment.image_path,
  );
  const selected = [
    ...new Set(pending.map((attachment) => attachment.galleryId)),
  ];
  const ordered = (target: string | null) =>
    orderedWorkspaceImages(candidate, target);
  const savedImages = (target: string | null) =>
    ordered(target).flatMap((row) => {
      const image =
        row.image ??
        (row.attachment?.image_path
          ? { ...row.attachment, image_path: row.attachment.image_path }
          : null);
      if (!image) return [];
      return [
        {
          image_path: image.image_path,
          label: 'label' in image ? image.label : undefined,
          ...(target === null
            ? { sub_question_number: image.sub_question_number }
            : { purpose: image.purpose }),
        },
      ];
    });
  const orderedPending = [
    null,
    ...candidate.question.blanks.map((blank) => blank.label),
  ].flatMap((target) =>
    ordered(target).flatMap((row, position) =>
      row.attachment && !row.attachment.image_path
        ? [{ ...row.attachment, position }]
        : [],
    ),
  );
  const question = {
    ...candidate.question,
    preserve_removed: true,
    editor_state: {
      ...candidate.question.editor_state,
      csv_source: candidate.csv_source,
    },
    images: savedImages(null),
    blanks: candidate.question.blanks.map((blank) => ({
      ...blank,
      images: savedImages(blank.label),
    })),
  };
  const form = new FormData();
  for (const id of selected) {
    const image = gallery.find((item) => item.id === id);
    if (!image)
      throw new Error(
        '選択した画像が見つかりません。画像を選び直してください。',
      );
    form.append('files', image.file);
  }
  form.append(
    'payload',
    JSON.stringify({
      question,
      replace_images: true,
      expected_id: candidate.expected_id,
      explanations: candidate.explanations,
      attachments: pending.map((attachment) => ({
        position: orderedPending.find(
          (item) =>
            item.galleryId === attachment.galleryId &&
            item.target_label === attachment.target_label &&
            item.sub_question_number === attachment.sub_question_number &&
            item.purpose === attachment.purpose,
        )?.position,
        file_index: selected.indexOf(attachment.galleryId),
        target_label: attachment.target_label,
        purpose: attachment.purpose,
        sub_question_number: attachment.sub_question_number,
      })),
    }),
  );
  return api<SavedImport>('/admin/import-workspace/register', {
    method: 'POST',
    body: form,
  });
}

// 手入力で新規作成するときも、既存の分類を選択できるようにする。
export async function getImportClassifications() {
  async function all<T>(path: string): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const result = await api<{ items: T[]; total: number }>(
        `${path}?page=${page}&per_page=100`,
      );
      items.push(...result.items);
      if (items.length >= result.total || !result.items.length) return items;
    }
  }
  const [fields, subfields] = await Promise.all([
    all<{ field_id: number; name: string }>('/admin/fields'),
    all<{ subfield_id: number; field_id: number; name: string }>(
      '/admin/subfields',
    ),
  ]);
  return {
    fields: fields.map((field) => ({ id: field.field_id, name: field.name })),
    subfields: subfields.map((field) => ({
      id: field.subfield_id,
      field_id: field.field_id,
      name: field.name,
    })),
  };
}

export const deleteImportQuestion = (id: number) =>
  api<void>(`/admin/questions/${id}`, { method: 'DELETE' });
export const restoreImportQuestion = (id: number) =>
  api<{ question_id: number; version: number }>(
    `/admin/questions/${id}/restore`,
    { method: 'POST' },
  );

export type WorkspaceRecord = Omit<ImportQuestion, 'blanks'> & {
  // 模試選択の表示用。一次問題は専用テーブルから変換したレコード。
  exam_type?: 'first' | 'second';
  first_exam_question_id?: number;
  period?: string;
  question_id: number;
  version: number;
  deleted_at: string | null;
  created_at?: string | null;
  reserved_labels?: string[];
  blanks: (ImportBlank & { explanation?: string | null })[];
};
export function candidateFromRecord(record: WorkspaceRecord): Candidate {
  const { question_id, deleted_at, blanks, images, ...question } = record;
  // 管理APIの表示専用フィールドを登録APIへ送り返さない。
  const prepared: ImportQuestion = {
    grade: question.grade,
    year: question.year,
    number: question.number,
    field_id: question.field_id,
    subfield_id: question.subfield_id,
    text: question.text,
    question_type: question.question_type,
    classification_status: question.classification_status,
    classification_note: question.classification_note,
    exam_section: question.exam_section,
    source: question.source,
    version: question.version,
    sub_questions: question.sub_questions,
    editor_state: question.editor_state,
    blanks: blanks.map((blank) => ({
      blank_id: blank.blank_id,
      label: blank.label,
      correct_answer: blank.correct_answer,
      alt_answers: blank.alt_answers,
      choices: blank.choices,
      choice_images: blank.choice_images,
      sub_question_number: blank.sub_question_number,
      answer_count: blank.answer_count,
      key_points: blank.key_points,
    })),
  };
  return {
    origin: 'record',
    key: `db:${question_id}`,
    expected_id: question_id,
    deleted: Boolean(deleted_at),
    question: prepared,
    explanations: Object.fromEntries(
      blanks.map((blank) => [blank.label, blank.explanation ?? '']),
    ),
    csv_source: question.editor_state?.csv_source,
    image_hints: [],
    protected_labels:
      record.reserved_labels ?? blanks.map((blank) => blank.label),
    attachments: [],
    base_images: {
      problem: (images ?? []).map(
        ({ image_path, label, image_id, sub_question_number }) => ({
          sub_question_number,
          image_path,
          label,
          image_id,
        }),
      ),
      answers: Object.fromEntries(
        blanks.map((blank) => [
          blank.label,
          (blank.images ?? []).map(({ image_path, label, purpose }) => ({
            image_path,
            label,
            purpose,
          })),
        ]),
      ),
    },
  };
}
export async function getWorkspaceRecords(deleted: boolean) {
  const records: WorkspaceRecord[] = [];
  for (let page = 1; ; page++) {
    const result = await api<{ items: WorkspaceRecord[]; total: number }>(
      `/admin/import-workspace/records?deleted=${deleted}&page=${page}&per_page=100`,
    );
    records.push(...result.items);
    if (records.length >= result.total || !result.items.length) return records;
  }
}
export type WorkspaceHistory = {
  id: number;
  operation: string;
  created_at: string;
  snapshot: WorkspaceRecord;
};
export const getWorkspaceHistory = (id: number) =>
  api<WorkspaceHistory[]>(`/admin/import-workspace/history/${id}`);
