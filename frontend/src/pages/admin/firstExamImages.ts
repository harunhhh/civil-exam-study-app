import { orderedWorkspaceImages } from './workspaceImageOrder.ts';
import type { Candidate, GalleryImage } from '../../api/importWorkspace';

export function firstExamImagePaths(item: {
  image_file: string | null;
  image_files?: string[];
}) {
  const paths = item.image_files ?? (item.image_file ? [item.image_file] : []);
  return [
    ...new Set(
      paths
        .filter(Boolean)
        .map((path) => (path.startsWith('images/') ? path : `images/${path}`)),
    ),
  ];
}

export async function prepareFirstExamImages(
  candidate: Candidate,
  gallery: GalleryImage[],
  upload: (file: File) => Promise<{ image_path: string }>,
) {
  const stored = (candidate.base_images?.problem ?? []).map(
    (image) => image.image_path,
  );
  const pending = candidate.attachments.filter(
    (attachment) =>
      attachment.target_label === null ||
      /^choice:[1-4]$/.test(attachment.target_label) ||
      (attachment.target_label === '1' &&
        (attachment.purpose ?? 'explanation') === 'explanation'),
  );
  const choiceImages = Object.fromEntries(
    [1, 2, 3, 4].map((number) => [
      String(number),
      (candidate.base_images?.answers[`choice:${number}`] ?? []).map(
        (image) => image.image_path,
      ),
    ]),
  );
  if (
    stored.length +
      pending.filter((image) => image.target_label === null).length >
      20 ||
    [1, 2, 3, 4].some(
      (number) =>
        choiceImages[String(number)].length +
          pending.filter((image) => image.target_label === `choice:${number}`)
            .length >
        20,
    )
  )
    throw new Error('問題画像は20枚以内にしてください。');
  const explanationImages = (candidate.base_images?.answers['1'] ?? [])
    .filter((image) => (image.purpose ?? 'explanation') === 'explanation')
    .map((image) => image.image_path);
  if (
    explanationImages.length +
      pending.filter((image) => image.target_label === '1').length >
    20
  )
    throw new Error('解説画像は20枚以内にしてください。');
  const savedAttachments: Candidate['attachments'] = [];
  for (const attachment of pending) {
    if (attachment.image_path) {
      savedAttachments.push(attachment);
      continue;
    }
    const image = gallery.find((row) => row.id === attachment.galleryId);
    if (!image)
      throw new Error(
        '配置した画像が見つかりません。もう一度配置してください。',
      );
    const result = await upload(image.file);
    savedAttachments.push({ ...attachment, image_path: result.image_path });
  }
  const pathsFor = (target: string | null) => [
    ...new Set(
      orderedWorkspaceImages(candidate, target)
        .map(
          (row) =>
            row.image?.image_path ??
            savedAttachments.find(
              (item) =>
                item.galleryId === row.attachment?.galleryId &&
                item.target_label === target,
            )?.image_path,
        )
        .filter((path): path is string => Boolean(path)),
    ),
  ];
  return {
    paths: pathsFor(null),
    savedAttachments,
    explanationImages: pathsFor('1'),
    choiceImages: Object.fromEntries(
      [1, 2, 3, 4].map((number) => [
        String(number),
        pathsFor(`choice:${number}`),
      ]),
    ),
  };
}

export function firstChoicePreviewImages(
  candidate: Candidate,
  gallery: GalleryImage[],
  number: number,
) {
  const target = `choice:${number}`;
  return orderedWorkspaceImages(candidate, target).flatMap((row) => {
    const url = row.image
      ? `/api/admin/import-workspace/image?path=${encodeURIComponent(row.image.image_path)}`
      : gallery.find((image) => image.id === row.attachment?.galleryId)?.url;
    return url ? [{ label: `選択肢${number}の図`, url }] : [];
  });
}
