import type { DragEvent } from 'react';
import type {
  Candidate,
  ImportBlank,
  ImportImage,
  ImportPreview,
  ImportQuestion,
} from '../../api/importWorkspace';
import { formatEraYear } from '../../utils/era.ts';

export type InputFormat =
  'experience' | 'fill_in' | 'choice' | 'short_answer' | 'correction';
export const formatOf = (question: ImportQuestion): InputFormat =>
  question.question_type === 'experience'
    ? 'experience'
    : question.blanks.some((blank) => blank.choices?.length)
      ? 'choice'
      : (question.question_type as InputFormat);
export function formatForSub(
  question: ImportQuestion,
  sub: number | null,
): InputFormat {
  return (
    (question.editor_state?.formats?.[String(sub ?? 0)] as
      InputFormat | undefined) ??
    (question.blanks.some(
      (blank) =>
        (blank.sub_question_number ?? null) === sub && blank.choices?.length,
    )
      ? 'choice'
      : (question.question_type as InputFormat))
  );
}
export function formatForBlank(
  question: ImportQuestion,
  blank: ImportBlank,
): InputFormat {
  return (
    (question.editor_state?.blank_formats?.[blank.label] as
      InputFormat | undefined) ??
    formatForSub(question, blank.sub_question_number ?? null)
  );
}
export function setBlankFormat(
  candidate: Candidate,
  label: string,
  format: InputFormat,
): Candidate {
  // Snapshot every existing answer's mode before changing just the selected answer.
  const blank_formats = Object.fromEntries(
    candidate.question.blanks.map((blank) => [
      blank.label,
      formatForBlank(candidate.question, blank),
    ]),
  );
  blank_formats[label] = format;
  return {
    ...candidate,
    question: {
      ...candidate.question,
      editor_state: { ...candidate.question.editor_state, blank_formats },
      blanks: candidate.question.blanks.map((blank) =>
        blank.label === label && format === 'choice'
          ? {
              ...blank,
              choices: blank.choices?.length ? blank.choices : ['', ''],
            }
          : blank,
      ),
    },
  };
}
export function setSubFormat(
  candidate: Candidate,
  sub: number | null,
  format: InputFormat,
): Candidate {
  const formats = Object.fromEntries(
    [
      null,
      ...(candidate.question.sub_questions ?? []).map((item) => item.number),
      ...candidate.question.blanks.map(
        (item) => item.sub_question_number ?? null,
      ),
    ].map((number) => [
      String(number ?? 0),
      formatForSub(candidate.question, number),
    ]),
  );
  formats[String(sub ?? 0)] = format;
  return {
    ...candidate,
    question: {
      ...candidate.question,
      editor_state: { ...candidate.question.editor_state, formats },
      blanks: candidate.question.blanks.map((blank) =>
        (blank.sub_question_number ?? null) === sub
          ? {
              ...blank,
              choices:
                format === 'choice'
                  ? blank.choices?.length
                    ? blank.choices
                    : ['', '']
                  : blank.choices,
            }
          : blank,
      ),
    },
  };
}
export function renumberSubQuestions(candidate: Candidate): Candidate {
  const subs = [...(candidate.question.sub_questions ?? [])].sort(
    (a, b) => a.number - b.number,
  );
  const numbers = new Map(subs.map((sub, index) => [sub.number, index + 1]));
  const formats = candidate.question.editor_state?.formats;
  return {
    ...candidate,
    base_images: candidate.base_images
      ? {
          ...candidate.base_images,
          problem: candidate.base_images.problem
            .filter(
              (image) =>
                image.sub_question_number == null ||
                numbers.has(image.sub_question_number),
            )
            .map((image) => ({
              ...image,
              sub_question_number:
                image.sub_question_number == null
                  ? null
                  : numbers.get(image.sub_question_number),
            })),
        }
      : undefined,
    attachments: candidate.attachments
      .filter(
        (item) =>
          item.sub_question_number == null ||
          numbers.has(item.sub_question_number),
      )
      .map((item) => ({
        ...item,
        ...(item.target_label === null && item.sub_question_number != null
          ? {
              sub_question_number:
                item.sub_question_number == null
                  ? null
                  : numbers.get(item.sub_question_number),
            }
          : {}),
      })),
    question: {
      ...candidate.question,
      ...(candidate.question.editor_state?.blank_formats
        ? {
            editor_state: {
              ...candidate.question.editor_state,
              blank_formats: Object.fromEntries(
                candidate.question.blanks.map((blank) => [
                  blank.label,
                  formatForBlank(candidate.question, blank),
                ]),
              ),
            },
          }
        : {}),
      sub_questions: subs.map((sub, index) => ({ ...sub, number: index + 1 })),
      blanks: candidate.question.blanks.map((blank) => ({
        ...blank,
        sub_question_number: blank.sub_question_number
          ? numbers.get(blank.sub_question_number)
          : null,
      })),
      ...(formats
        ? {
            editor_state: {
              ...candidate.question.editor_state,
              ...(candidate.question.editor_state?.blank_formats
                ? {
                    blank_formats: Object.fromEntries(
                      candidate.question.blanks.map((blank) => [
                        blank.label,
                        formatForBlank(candidate.question, blank),
                      ]),
                    ),
                  }
                : {}),
              formats: Object.fromEntries(
                Object.entries(formats)
                  .filter(([key]) => key === '0' || numbers.has(Number(key)))
                  .map(([key, value]) => [
                    key === '0' ? key : String(numbers.get(Number(key))),
                    value,
                  ]),
              ),
            },
          }
        : {}),
    },
    ...(candidate.csv_source
      ? {
          csv_source: {
            questions: candidate.csv_source.questions
              .filter(
                (row) =>
                  row.sub_number === '0' || numbers.has(Number(row.sub_number)),
              )
              .map((row) => ({
                ...row,
                sub_number:
                  row.sub_number === '0'
                    ? '0'
                    : String(numbers.get(Number(row.sub_number))),
              })),
            answers: Object.fromEntries(
              Object.entries(candidate.csv_source.answers)
                .filter(([label]) =>
                  candidate.question.blanks.some(
                    (blank) => blank.label === label,
                  ),
                )
                .map(([label, row]) => [
                  label,
                  {
                    ...row,
                    sub_number:
                      row.sub_number === '0'
                        ? '0'
                        : String(
                            numbers.get(Number(row.sub_number)) ??
                              row.sub_number,
                          ),
                  },
                ]),
            ),
          },
        }
      : {}),
  };
}
export const cleanLines = (values: string[]) =>
  values.map((value) => value.trim()).filter(Boolean);
export function nextBlank(
  blanks: ImportBlank[],
  subNumber: number | null,
): ImportBlank {
  let number = 1;
  while (blanks.some((blank) => blank.label === String(number))) number++;
  return {
    label: String(number),
    correct_answer: '',
    alt_answers: [],
    choices: null,
    sub_question_number: subNumber,
    answer_count: 1,
    key_points: [],
  };
}
export function manualCandidate(candidates: Candidate[]): Candidate {
  const previous = candidates.at(-1)?.question;
  const grade = previous?.grade ?? 2;
  const year = previous?.year ?? new Date().getFullYear();
  const number =
    Math.max(
      0,
      ...candidates
        .filter(
          (row) => row.question.grade === grade && row.question.year === year,
        )
        .map((row) => row.question.number),
    ) + 1;
  return {
    key: `manual:${crypto.randomUUID()}`,
    expected_id: null,
    deleted: false,
    image_hints: [],
    explanations: {},
    attachments: [],
    question: {
      grade,
      year,
      number,
      field_id: null,
      subfield_id: null,
      question_type: 'short_answer',
      exam_section: 'required',
      text: '',
      sub_questions: [{ number: 1, text: '' }],
      blanks: [nextBlank([], 1)],
    },
  };
}
export function placeAttachment(
  candidate: Candidate,
  galleryId: string,
  target: string | null,
  beforeId?: string,
  subNumber: number | null = null,
  purpose: 'explanation' | 'alternative' = 'explanation',
): Candidate['attachments'] {
  if (beforeId === galleryId) return candidate.attachments;
  const remaining = candidate.attachments.filter(
    (item) =>
      !(
        item.galleryId === galleryId &&
        item.target_label === target &&
        (item.sub_question_number ?? null) === subNumber &&
        (item.purpose ?? 'explanation') === purpose
      ),
  );
  const position = beforeId
    ? remaining.findIndex(
        (item) =>
          item.galleryId === beforeId &&
          item.target_label === target &&
          (item.sub_question_number ?? null) === subNumber &&
          (item.purpose ?? 'explanation') === purpose,
      )
    : -1;
  const binding = candidate.attachments.find(
    (item) =>
      item.galleryId === galleryId &&
      item.target_label === target &&
      (item.sub_question_number ?? null) === subNumber &&
      (item.purpose ?? 'explanation') === purpose,
  ) ?? {
    galleryId,
    target_label: target,
    ...(target !== null && purpose === 'alternative' ? { purpose } : {}),
    ...(target === null ? { sub_question_number: subNumber } : {}),
  };
  if (position < 0) return [...remaining, binding];
  return [
    ...remaining.slice(0, position),
    binding,
    ...remaining.slice(position),
  ];
}
export function prepareCandidate(
  candidate: Candidate,
  format: InputFormat,
): Candidate {
  const question = candidate.question;
  if (
    ![1, 2].includes(question.grade) ||
    !Number.isInteger(question.year) ||
    question.year < 2008 ||
    question.year > 9999 ||
    !Number.isInteger(question.number) ||
    question.number < 1
  )
    throw new Error(
      '級・年度（2008以降）・問題番号（1以上の整数）を確認してください。',
    );
  if (!question.text.trim()) throw new Error('問題文を入力してください。');
  if (question.sub_questions?.some((sub) => !sub.text.trim()))
    throw new Error('小問の問題文を入力してください。');
  if (!question.blanks.length)
    throw new Error('解答を1件以上追加してください。');
  const blanks = question.blanks.map((blank) => {
    const mode =
      question.editor_state?.formats || question.editor_state?.blank_formats
        ? formatForBlank(question, blank)
        : format;
    if (
      blank.answer_count != null &&
      (!Number.isInteger(blank.answer_count) ||
        blank.answer_count < 1 ||
        blank.answer_count > 20)
    )
      throw new Error(
        `解答（${blank.label}）の回答数は1〜20の整数にしてください。`,
      );
    if (cleanLines(blank.key_points ?? []).length > 20)
      throw new Error(
        `解答（${blank.label}）の採点ポイントは20件以内にしてください。`,
      );
    const choices = mode === 'choice' ? cleanLines(blank.choices ?? []) : null;
    if (
      choices &&
      (choices.length < 2 ||
        new Set(choices).size !== choices.length ||
        (!!blank.correct_answer.trim() &&
          !choices.includes(blank.correct_answer.trim())))
    )
      throw new Error(
        `解答（${blank.label}）の選択肢は重複しない2件以上とし、正答も含めてください。`,
      );
    return {
      ...blank,
      correct_answer: blank.correct_answer.trim(),
      alt_answers: cleanLines(blank.alt_answers),
      choices,
      key_points: cleanLines(blank.key_points ?? []),
    };
  });
  const allTexts = [
    question.text,
    ...(question.sub_questions ?? []).map((sub) => sub.text),
  ];
  if (question.editor_state?.formats || question.editor_state?.blank_formats) {
    for (const number of new Set(
      blanks.map((blank) => blank.sub_question_number ?? null),
    )) {
      const mode = formatForSub(question, number);
      if (mode === 'short_answer' || mode === 'experience') {
        if (
          !blanks.some(
            (blank) =>
              (blank.sub_question_number ?? null) === number &&
              ['fill_in', 'choice', 'correction'].includes(
                formatForBlank(question, blank),
              ),
          )
        )
          continue;
      }
      const text =
        number === null
          ? question.text
          : (question.sub_questions?.find((sub) => sub.number === number)
              ?.text ?? '');
      const markers = new Set(
        [...text.matchAll(/\{\{([^{}]+)\}\}/g)].map((match) => match[1]),
      );
      const labels = new Set(
        blanks
          .filter(
            (blank) =>
              (blank.sub_question_number ?? null) === number &&
              ['fill_in', 'choice', 'correction'].includes(
                formatForBlank(question, blank),
              ),
          )
          .map((blank) => blank.label),
      );
      if (
        [...labels].some((label) => !markers.has(label)) ||
        [...markers].some(
          (label) => !blanks.some((blank) => blank.label === label),
        )
      )
        throw new Error(
          `小問${number ?? '共通'}の解答記号と {{記号}} を一致させてください。`,
        );
    }
  } else if (format !== 'short_answer' && format !== 'experience') {
    const markers = new Set(
      allTexts.flatMap((text) =>
        [...text.matchAll(/\{\{([^{}]+)\}\}/g)].map((match) => match[1]),
      ),
    );
    const labels = new Set(blanks.map((blank) => blank.label));
    if (
      [...labels].some((label) => !markers.has(label)) ||
      [...markers].some((label) => !labels.has(label))
    )
      throw new Error(
        '問題文・小問の {{記号}} と解答記号を一致させてください。',
      );
  }
  const destinations = new Set(
    candidate.attachments.map((item) =>
      item.target_label === null
        ? `problem:${item.sub_question_number ?? 0}`
        : `answer:${item.target_label}:${item.purpose ?? 'explanation'}`,
    ),
  );
  for (const destination of destinations) {
    const count = candidate.attachments.filter(
      (item) =>
        (item.target_label === null
          ? `problem:${item.sub_question_number ?? 0}`
          : `answer:${item.target_label}:${item.purpose ?? 'explanation'}`) ===
        destination,
    ).length;
    if (count > 20)
      throw new Error('画像は追加先ごとに20枚以内にしてください。');
  }
  if (new Set(candidate.attachments.map((item) => item.galleryId)).size > 40)
    throw new Error('1問に登録する画像ファイルは合計40枚以内にしてください。');
  return {
    ...candidate,
    question: {
      ...question,
      blanks,
      preserve_removed: true,
      ...(question.editor_state?.blank_formats
        ? {
            editor_state: {
              ...question.editor_state,
              blank_formats: Object.fromEntries(
                blanks.map((blank) => [
                  blank.label,
                  formatForBlank(question, blank),
                ]),
              ),
            },
          }
        : {}),
      question_type:
        question.editor_state?.formats || question.editor_state?.blank_formats
          ? question.blanks.some((blank) => {
              const value = formatForBlank(question, blank);
              return value === 'experience' || value === 'short_answer';
            })
            ? 'short_answer'
            : 'fill_in'
          : format === 'experience'
            ? 'short_answer'
            : format === 'choice'
              ? 'fill_in'
              : format,
    },
  };
}

export const IMAGE_TYPE = 'application/x-shiken-import-image';
export function dragImage(event: DragEvent, imageId: string) {
  event.dataTransfer.setData(IMAGE_TYPE, imageId);
  event.dataTransfer.effectAllowed = 'copyMove';
}

export function dragScrollSpeed(y: number, height: number): number {
  if (height <= 0 || y < 0 || y > height) return 0;
  const edge = Math.min(110, height / 4);
  if (y < edge) return -Math.ceil(18 * (1 - y / edge));
  if (y > height - edge) return Math.ceil(18 * (1 - (height - y) / edge));
  return 0;
}
export function validateImportFiles(
  files: File[],
  extension: string,
  label: string,
) {
  if (files.some((file) => !file.name.toLowerCase().endsWith(extension)))
    throw new Error(
      `${label}には${extension}ファイルを選んでください。以前の選択内容は保持しています。`,
    );
}
export function summarizeCsvMismatch(message: string): string {
  const matches = [
    ...message.matchAll(/問題 CSV に (\d+)級 (\d+) 問題(\d+) がありません。/g),
  ];
  if (!matches.length) return message;
  const groups = new Map<string, Set<number>>();
  for (const match of matches) {
    const key = `${match[1]}級・${formatEraYear(Number(match[2]))}`;
    if (!groups.has(key)) groups.set(key, new Set());
    groups.get(key)!.add(Number(match[3]));
  }
  return (
    '問題CSVと答えCSVの対応が一致していません。\n' +
    [...groups]
      .map(
        ([key, numbers]) =>
          `${key}の問題${[...numbers].sort((a, b) => a - b).join('・')}が問題CSVにありません。`,
      )
      .join('\n') +
    '\n同じ級・年度の問題CSVと答えCSVを選び直してください。行ごとの詳細も確認できます。'
  );
}

export function acceptSavedCandidate(
  candidate: Candidate,
  saved: import('../../api/importWorkspace').SavedImport,
): Candidate {
  let index = 0;
  const attachments = candidate.attachments.map((attachment) => {
    if (attachment.image_path) return attachment;
    const path = saved.import_attachments[index++];
    if (
      !path ||
      path.target_label !== attachment.target_label ||
      (path.purpose ?? 'explanation') !==
        (attachment.purpose ?? 'explanation') ||
      (path.sub_question_number ?? null) !==
        (attachment.sub_question_number ?? null)
    )
      throw new Error(
        '保存画像の対応を取得できませんでした。画面を開き直して確認してください。',
      );
    return { ...attachment, image_path: path.image_path };
  });
  return {
    ...candidate,
    explanations: saved.blanks
      ? Object.fromEntries(
          saved.blanks.map((blank) => [blank.label, blank.explanation ?? '']),
        )
      : candidate.explanations,
    saved_in_workspace: true,
    base_images: candidate.base_images ?? { problem: [], answers: {} },
    expected_id: saved.question_id,
    deleted: false,
    question: {
      ...candidate.question,
      version: saved.version,
      sub_questions: saved.sub_questions ?? candidate.question.sub_questions,
      blanks: candidate.question.blanks.map((blank) => ({
        ...blank,
        blank_id:
          saved.blanks?.find((item) => item.label === blank.label)?.blank_id ??
          blank.blank_id,
      })),
    },
    attachments,
    protected_labels: [
      ...new Set([
        ...(candidate.protected_labels ?? []),
        ...candidate.question.blanks.map((blank) => blank.label),
      ]),
    ],
    protected_sub_numbers: (candidate.question.sub_questions ?? []).map(
      (sub) => sub.number,
    ),
  };
}

export function resetWorkspaceImages(
  data: ImportPreview | null,
): ImportPreview | null {
  if (!data) return null;
  return {
    ...data,
    candidates: data.candidates.map((candidate) => {
      if (!candidate.attachments.length) return candidate;
      const base = candidate.base_images ?? { problem: [], answers: {} };
      const problem = [...base.problem];
      const answers = { ...base.answers };
      for (const attachment of candidate.attachments) {
        if (!attachment.image_path) continue;
        const image: ImportImage = {
          image_path: attachment.image_path,
          ...(attachment.workspace_order === undefined
            ? {}
            : { workspace_order: attachment.workspace_order }),
          ...(attachment.target_label === null
            ? { sub_question_number: attachment.sub_question_number ?? null }
            : { purpose: attachment.purpose ?? 'explanation' }),
        };
        const target =
          attachment.target_label === null
            ? problem
            : (answers[attachment.target_label] = [
                ...(answers[attachment.target_label] ?? []),
              ]);
        if (
          !target.some(
            (stored) =>
              stored.image_path === image.image_path &&
              (stored.sub_question_number ?? null) ===
                (image.sub_question_number ?? null) &&
              (stored.purpose ?? 'explanation') ===
                (image.purpose ?? 'explanation'),
          )
        )
          target.push(image);
      }
      return {
        ...candidate,
        base_images: { problem, answers },
        attachments: [],
      };
    }),
  };
}

export function removeDraftParts(
  candidate: Candidate,
  labels: string[],
  subNumber?: number,
): Candidate {
  const blanks = candidate.question.blanks.filter(
    (blank) => !labels.includes(blank.label),
  );
  const strip = (text: string) =>
    labels.reduce((value, label) => value.split(`{{${label}}}`).join(''), text);
  return renumberSubQuestions({
    ...candidate,
    question: {
      ...candidate.question,
      text: strip(candidate.question.text),
      blanks,
      sub_questions: candidate.question.sub_questions
        ?.filter((sub) => sub.number !== subNumber)
        .map((sub) => ({ ...sub, text: strip(sub.text) })),
    },
    explanations: Object.fromEntries(
      Object.entries(candidate.explanations).filter(
        ([label]) => !labels.includes(label),
      ),
    ),
    attachments: candidate.attachments.filter(
      (attachment) =>
        attachment.target_label === null ||
        !labels.includes(attachment.target_label),
    ),
  });
}

export async function retainImportFiles(
  files: File[],
  extension: string,
  label: string,
): Promise<File[]> {
  validateImportFiles(files, extension, label);
  const limit = extension === '.csv' ? 10 : 20;
  if (
    extension === '.pdf' &&
    (files.length > 8 ||
      files.reduce((sum, file) => sum + file.size, 0) > 20 * 1024 * 1024)
  )
    throw new Error(
      `${label}は8ファイル・合計20MB以内にしてください。以前の選択内容は保持しています。`,
    );
  if (files.some((file) => file.size > limit * 1024 * 1024))
    throw new Error(
      `${label}は1ファイル${limit}MB以内にしてください。以前の選択内容は保持しています。`,
    );
  return Promise.all(
    files.map(
      async (file) =>
        new File([await file.arrayBuffer()], file.name, {
          type: file.type,
          lastModified: file.lastModified,
        }),
    ),
  );
}
export function filterImageGallery<T extends { id: string }>(
  images: T[],
  hiddenIds: string[],
  view: 'visible' | 'hidden',
  onlyUnused: boolean,
  usedIds: Set<string>,
): T[] {
  return images.filter(
    (image) =>
      hiddenIds.includes(image.id) === (view === 'hidden') &&
      (!onlyUnused || !usedIds.has(image.id)),
  );
}

export function canRemoveDraftQuestion(candidate: Candidate): boolean {
  return (
    !candidate.expected_id &&
    !candidate.saved_in_workspace &&
    !candidate.deleted
  );
}
export function removeDraftQuestion(
  candidates: Candidate[],
  key: string,
  current: number,
) {
  const index = candidates.findIndex((candidate) => candidate.key === key);
  if (index < 0 || !canRemoveDraftQuestion(candidates[index]))
    throw new Error('取り消せるのは未保存の問題だけです。');
  const next = candidates.filter((candidate) => candidate.key !== key);
  const activeKey = candidates[current]?.key;
  const preserved = next.findIndex((candidate) => candidate.key === activeKey);
  return {
    candidates: next,
    current:
      preserved >= 0
        ? preserved
        : Math.max(0, Math.min(index, next.length - 1)),
  };
}

export type ImageFilter = 'all' | 'used' | 'held' | 'unused';
export function filterWorkspaceImages<T extends { id: string }>(
  images: T[],
  hiddenIds: string[],
  view: 'visible' | 'hidden',
  filter: ImageFilter,
  usedIds: Set<string>,
  heldIds: Set<string>,
): T[] {
  return filterImageGallery(images, hiddenIds, view, false, usedIds).filter(
    (image) =>
      filter === 'all' ||
      (filter === 'used'
        ? usedIds.has(image.id)
        : filter === 'held'
          ? heldIds.has(image.id)
          : !usedIds.has(image.id)),
  );
}
export function imageGalleryPage<T>(
  items: T[],
  requestedPage: number,
  size = 10,
) {
  const totalPages = Math.max(1, Math.ceil(items.length / size));
  const page = Math.max(1, Math.min(requestedPage, totalPages));
  const start = (page - 1) * size;
  return {
    items: items.slice(start, start + size),
    page,
    totalPages,
    total: items.length,
    from: items.length ? start + 1 : 0,
    to: Math.min(start + size, items.length),
  };
}

// Keep open drafts, saved IDs, attachments, and local edits when adding another CSV.
export function appendCsvCandidates(
  existing: Candidate[],
  incoming: Candidate[],
) {
  const rows = [...existing];
  let skipped = 0;
  for (const row of incoming) {
    if (
      rows.some(
        (old) =>
          old.key === row.key ||
          (old.expected_id != null &&
            old.expected_id === row.expected_id &&
            Boolean(old.first_exam) === Boolean(row.first_exam)) ||
          (Boolean(old.first_exam) === Boolean(row.first_exam) &&
            (old.first_exam?.period ?? null) ===
              (row.first_exam?.period ?? null) &&
            old.question.grade === row.question.grade &&
            old.question.year === row.question.year &&
            old.question.number === row.question.number),
      )
    ) {
      skipped++;
      continue;
    }
    rows.push({ ...row, origin: 'csv' });
  }
  return { candidates: rows, skipped };
}

// Keep existing labels stable and place each crop beside its source.
export function insertCroppedImage(
  gallery: import('../../api/importWorkspace').GalleryImage[],
  source: import('../../api/importWorkspace').GalleryImage,
  cropped: import('../../api/importWorkspace').GalleryImage,
) {
  const rows = gallery.map((image, index) => ({
    ...image,
    displayName: image.displayName ?? `画像${index + 1}`,
  }));
  const sourceIndex = rows.findIndex((image) => image.id === source.id);
  const sourceName = (
    rows[sourceIndex]?.displayName ??
    source.displayName ??
    '登録済み画像'
  ).replace(/（切取\d+）$/, '');
  let number = 1;
  while (
    rows.some((image) => image.displayName === `${sourceName}（切取${number}）`)
  )
    number++;
  const added = { ...cropped, displayName: `${sourceName}（切取${number}）` };
  rows.splice(sourceIndex < 0 ? rows.length : sourceIndex + 1, 0, added);
  return rows;
}

// Append saved records without replacing open edits, including matching CSV/manual drafts.
export function appendRecordCandidates(
  existing: Candidate[],
  incoming: Candidate[],
) {
  const candidates = [...existing];
  const addedKeys: string[] = [];
  let skipped = 0;
  let firstIndex = -1;
  for (const row of incoming) {
    if (row.deleted) {
      skipped++;
      continue;
    }
    const index = candidates.findIndex(
      (old) =>
        old.key === row.key ||
        (old.expected_id != null &&
          old.expected_id === row.expected_id &&
          Boolean(old.first_exam) === Boolean(row.first_exam)) ||
        (Boolean(old.first_exam) === Boolean(row.first_exam) &&
          (old.first_exam?.period ?? null) ===
            (row.first_exam?.period ?? null) &&
          old.question.grade === row.question.grade &&
          old.question.year === row.question.year &&
          old.question.number === row.question.number),
    );
    if (index >= 0) {
      skipped++;
      if (firstIndex < 0 && !candidates[index].deleted) firstIndex = index;
      continue;
    }
    if (candidates.length >= 500)
      throw new Error(
        '作業中の問題は500問以内にしてください。不要なタブを閉じてから追加してください。',
      );
    if (firstIndex < 0) firstIndex = candidates.length;
    candidates.push(row);
    addedKeys.push(row.key);
  }
  return { candidates, addedKeys, skipped, firstIndex };
}

// Closing a tab removes only its local workspace row, regardless of DB save status.
export function closeWorkspaceTab(
  candidates: Candidate[],
  key: string,
  current: number,
) {
  const index = candidates.findIndex((row) => row.key === key);
  if (index < 0) return { candidates, current };
  const next = candidates.filter((row) => row.key !== key);
  const activeKey = candidates[current]?.key;
  const preserved = next.findIndex(
    (row) => row.key === activeKey && !row.deleted,
  );
  const active = next.flatMap((row, i) => (row.deleted ? [] : [i]));
  return {
    candidates: next,
    current:
      preserved >= 0
        ? preserved
        : (active.find((i) => i >= index) ?? active.at(-1) ?? 0),
  };
}
