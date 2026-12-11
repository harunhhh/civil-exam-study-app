import type { Candidate, ImportImage } from '../../api/importWorkspace';

// Stable fallback preserves the historical order until the user moves an image.
export function orderedWorkspaceImages(
  candidate: Candidate,
  target: string | null,
) {
  const stored =
    target === null
      ? (candidate.base_images?.problem ?? [])
      : (candidate.base_images?.answers[target] ?? []);
  const fallback =
    Math.max(
      -1,
      ...stored.map((image) => image.workspace_order ?? -1),
      ...candidate.attachments
        .filter((item) => item.target_label === target)
        .map((item) => item.workspace_order ?? -1),
    ) + 1;
  return [
    ...stored.map((image, index) => ({
      id: `stored:${image.image_path}:${image.sub_question_number ?? 0}:${image.purpose ?? 'explanation'}`,
      image,
      attachment: null,
      order: image.workspace_order ?? fallback + index,
    })),
    ...candidate.attachments
      .filter((item) => item.target_label === target)
      .map((attachment, index) => ({
        id: attachment.galleryId,
        image: null as ImportImage | null,
        attachment,
        order: attachment.workspace_order ?? fallback + stored.length + index,
      })),
  ].sort((a, b) => a.order - b.order);
}
