import type { Candidate, GalleryImage } from '../../api/importWorkspace';
import { formatEraYear } from '../../utils/era.ts';

function questionKey(candidate: Candidate) {
  return `${candidate.first_exam ? 'first' : 'second'}:${candidate.expected_id}`;
}

export function rememberSavedImageUsage(
  gallery: GalleryImage[],
  candidate: Candidate,
): GalleryImage[] {
  if (candidate.expected_id == null) return gallery;
  const key = questionKey(candidate);
  const bindings = [
    ...(candidate.base_images?.problem ?? []).map((image) => ({
      ...image,
      target_label: null,
    })),
    ...Object.entries(candidate.base_images?.answers ?? {}).flatMap(
      ([target_label, images]) =>
        images.map((image) => ({ ...image, target_label })),
    ),
    ...candidate.attachments,
  ];
  return gallery.map((image) => {
    const previous = image.saved_usages ?? [];
    const retained = previous
      .filter(
        (usage) =>
          usage.question_key !== key ||
          bindings.some(
            (binding) =>
              binding.image_path === usage.image_path &&
              binding.target_label === usage.target_label &&
              (binding.sub_question_number ?? null) ===
                (usage.sub_question_number ?? null) &&
              (binding.purpose ?? 'explanation') ===
                (usage.purpose ?? 'explanation'),
          ),
      )
      .map((usage) =>
        usage.question_key === key
          ? {
              ...usage,
              grade: candidate.question.grade,
              year: candidate.question.year,
              number: candidate.question.number,
            }
          : usage,
      );
    const additions = candidate.attachments.flatMap((attachment) =>
      attachment.galleryId === image.id && attachment.image_path
        ? [
            {
              question_key: key,
              grade: candidate.question.grade,
              year: candidate.question.year,
              number: candidate.question.number,
              target_label: attachment.target_label,
              sub_question_number: attachment.sub_question_number,
              purpose: attachment.purpose,
              image_path: attachment.image_path,
            },
          ]
        : [],
    );
    const usages = [
      ...new Map(
        [...retained, ...additions].map((usage) => [
          `${usage.question_key}:${usage.image_path}:${usage.target_label}:${usage.sub_question_number ?? ''}:${usage.purpose ?? 'explanation'}`,
          usage,
        ]),
      ).values(),
    ];
    return { ...image, saved_usages: usages };
  });
}

export function workspaceImageUsages(
  image: GalleryImage,
  candidates: Candidate[],
  saved: string[],
) {
  const live = candidates.flatMap((row) =>
    row.attachments
      .filter((item) => item.galleryId === image.id)
      .map((item) => ({
        ...item,
        question_key: questionKey(row),
        key: row.key,
        ...row.question,
        saved: saved.includes(row.key),
        deleted: row.deleted,
      })),
  );
  const stored = (image.saved_usages ?? [])
    .filter(
      (usage) =>
        !live.some(
          (item) =>
            item.question_key === usage.question_key &&
            item.image_path === usage.image_path &&
            item.target_label === usage.target_label &&
            (item.sub_question_number ?? null) ===
              (usage.sub_question_number ?? null) &&
            (item.purpose ?? 'explanation') ===
              (usage.purpose ?? 'explanation'),
        ),
    )
    .map((usage) => ({
      ...usage,
      key: usage.question_key,
      saved: true,
      deleted: false,
    }));
  return [...live, ...stored].map((usage) => {
    const target =
      usage.target_label === null
        ? usage.sub_question_number == null
          ? '共通の問題文'
          : `小問${usage.sub_question_number}`
        : /^choice:[1-4]$/.test(usage.target_label)
          ? `選択肢${usage.target_label.split(':')[1]}`
          : `${usage.purpose === 'alternative' ? '別解' : '解説'}（${usage.target_label}）`;
    return {
      key: usage.key,
      target: usage.target_label,
      shortTitle: `問題${usage.number}／${target}${usage.deleted ? '（削除済み）' : usage.saved ? ' ✓' : ''}`,
      title: `${usage.grade}級・${formatEraYear(usage.year)}・問題${usage.number}／${target}${usage.saved ? '［保存済み］' : ''}`,
    };
  });
}
