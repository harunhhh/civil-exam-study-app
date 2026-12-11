import { orderedWorkspaceImages } from '../../workspaceImageOrder';
import { type GalleryImage } from '../../../../api/importWorkspace';
import {
  insertCroppedImage,
  placeAttachment,
  resetWorkspaceImages,
} from '../../importWorkspaceDraft';

import { MAX_GALLERY_BYTES, MAX_GALLERY_IMAGES } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function resetExtractedImages(workspace: WorkspaceController) {
  const {
    checkpoint,
    crop,
    filesReading,
    gallery,
    imageWarnings,
    pdfReceipt,
    revealImage,
    setData,
    setError,
    setGallery,
    setHeldImages,
    setHiddenImages,
    setImageFilter,
    setImagePage,
    setImagePreview,
    setImageView,
    setImageWarnings,
    setNotice,
    setPdfReceipt,
    setSelectedImageId,
    working,
  } = workspace;

  if (
    working.current ||
    filesReading > 0 ||
    crop ||
    (!gallery.length && !pdfReceipt && !imageWarnings.length)
  )
    return;
  if (
    !window.confirm(
      '取り出した画像の一覧（直接追加・トリミングした画像を含む）をリセットしますか？未保存の画像配置も解除します。問題文・解答・登録済み画像・選択したPDFとCSVは残します。',
    )
  )
    return;
  checkpoint();
  setData((previous) => resetWorkspaceImages(previous));
  setGallery([]);
  setSelectedImageId(null);
  setHeldImages([]);
  setHiddenImages([]);
  setImageView('visible');
  setImageFilter('all');
  setImagePage(1);
  setImagePreview(null);
  revealImage.current = null;
  setPdfReceipt(null);
  setImageWarnings([]);
  setError('');
  setNotice(
    '取り出した画像と未保存の画像配置をリセットしました。問題文・解答・登録済み画像・選択ファイルは残しています。PDFから再度取り出せます。',
  );
}

export function toggleHeldImage(workspace: WorkspaceController, id: string) {
  const { setHeldImages } = workspace;

  setHeldImages((rows) =>
    rows.includes(id) ? rows.filter((value) => value !== id) : [...rows, id],
  );
}

export async function addImages(
  workspace: WorkspaceController,
  files: File[],
  destination?: {
    label: string | null;
    subNumber: number | null;
    purpose?: 'explanation' | 'alternative';
  },
) {
  const {
    candidate,
    checkGallery,
    gallery,
    run,
    setGallery,
    setNotice,
    update,
  } = workspace;

  if (!files.length) return;
  return run('画像を追加しています…', async () => {
    if (
      gallery.length + files.length > MAX_GALLERY_IMAGES ||
      files.some(
        (file) =>
          file.size > 10 * 1024 * 1024 ||
          !['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(
            file.type,
          ),
      )
    )
      throw new Error(
        `画像はPNG・JPEG・GIF・WebP、1枚10MB以内、候補は合計${MAX_GALLERY_IMAGES}枚以内にしてください。`,
      );
    if (
      gallery.reduce((sum, image) => sum + image.file.size, 0) +
        files.reduce((sum, file) => sum + file.size, 0) >
      MAX_GALLERY_BYTES
    )
      throw new Error('画像候補は合計100MB以内にしてください。');
    const images = await Promise.all(
      files.map(
        (file) =>
          new Promise<GalleryImage>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () =>
              resolve({
                id: crypto.randomUUID(),
                name: file.name,
                source: '追加画像',
                url: String(reader.result),
                file,
              });
            reader.onerror = () =>
              reject(new Error('画像を読み込めませんでした。'));
            reader.readAsDataURL(file);
          }),
      ),
    );
    checkGallery([...gallery, ...images]);
    if (destination && candidate) {
      const count =
        (candidate.base_images?.problem ?? []).filter(
          (image) =>
            destination.label === null &&
            (image.sub_question_number ?? null) === destination.subNumber,
        ).length +
        (destination.label === null
          ? 0
          : (candidate.base_images?.answers[destination.label] ?? []).filter(
              (image) =>
                (image.purpose ?? 'explanation') ===
                (destination.purpose ?? 'explanation'),
            ).length) +
        candidate.attachments.filter(
          (item) =>
            item.target_label === destination.label &&
            (destination.label === null ||
              (item.purpose ?? 'explanation') ===
                (destination.purpose ?? 'explanation')) &&
            (destination.label !== null ||
              (item.sub_question_number ?? null) === destination.subNumber),
        ).length;
      if (count + images.length > 20)
        throw new Error('画像は追加先ごとに20枚以内にしてください。');
      update(
        {
          attachments: [
            ...candidate.attachments,
            ...images.map((image) => ({
              galleryId: image.id,
              target_label: destination.label,
              ...(destination.label !== null
                ? { purpose: destination.purpose }
                : {}),
              ...(destination.label === null
                ? { sub_question_number: destination.subNumber }
                : {}),
            })),
          ],
        },
        true,
      );
    }
    setGallery((rows) => [...rows, ...images]);
    setNotice(
      destination
        ? `✓ 画像${images.length}枚を選択した追加先へ配置しました。`
        : `✓ 画像${images.length}枚を追加しました。画像をドラッグするか、選んで追加してください。`,
    );
  });
}

export function placeImage(
  workspace: WorkspaceController,
  id: string,
  target: string | null,
  beforeId?: string,
  purpose: 'explanation' | 'alternative' = 'explanation',
) {
  const {
    activeSub,
    candidate,
    gallery,
    numberedGallery,
    question,
    setError,
    setHiddenImages,
    setNotice,
    update,
    working,
  } = workspace;

  if (
    !candidate ||
    working.current ||
    candidate.deleted ||
    !gallery.some((image) => image.id === id)
  )
    return;
  const bindings = placeAttachment(
    candidate,
    id,
    target,
    beforeId,
    target === null ? activeSub : null,
    purpose,
  );
  if (
    bindings.filter(
      (item) =>
        item.target_label === target &&
        (target === null || (item.purpose ?? 'explanation') === purpose) &&
        (target !== null || (item.sub_question_number ?? null) === activeSub),
    ).length +
      (target === null
        ? (candidate.base_images?.problem ?? []).filter(
            (image) => (image.sub_question_number ?? null) === activeSub,
          ).length
        : (candidate.base_images?.answers[target] ?? []).filter(
            (image) => (image.purpose ?? 'explanation') === purpose,
          ).length) >
    20
  ) {
    setError('画像は追加先ごとに20枚以内にしてください。');
    return;
  }
  const ordered = orderedWorkspaceImages(candidate, target);
  const before = ordered.find((row) => row.id === beforeId);
  const order = before
    ? before.order - 0.5
    : Math.max(-1, ...ordered.map((row) => row.order)) + 1;
  update({
    attachments: bindings.map((item) =>
      item.galleryId === id &&
      item.target_label === target &&
      (item.sub_question_number ?? null) ===
        (target === null ? activeSub : null) &&
      (item.purpose ?? 'explanation') === purpose
        ? { ...item, workspace_order: order }
        : item,
    ),
  });
  setHiddenImages((rows) => rows.filter((imageId) => imageId !== id));
  setNotice(
    `${numberedGallery.find((image) => image.id === id)?.displayName}を問題${question?.number}の${target === null ? (activeSub === null ? '共通の問題文' : `小問${activeSub}`) : `${purpose === 'alternative' ? '別解' : '解説'}（${target}）`}に配置しました。`,
  );
}

export function hideImage(workspace: WorkspaceController, id: string) {
  const {
    heldIds,
    selectedImageId,
    setHiddenImages,
    setSelectedImageId,
    usedImages,
  } = workspace;

  if (usedImages.has(id) || heldIds.has(id)) return;
  setHiddenImages((rows) => [...new Set([...rows, id])]);
  if (selectedImageId === id) setSelectedImageId(null);
}

export async function saveCrop(
  workspace: WorkspaceController,
  image: GalleryImage,
) {
  const {
    candidate,
    checkGallery,
    crop,
    gallery,
    hiddenImages,
    setGallery,
    setImageFilter,
    setImagePage,
    setImageView,
    setNotice,
    setSelectedImageId,
    update,
    revealImage: revealImageRef,
  } = workspace;

  if (!crop) return;
  const nextGallery = insertCroppedImage(gallery, crop.image, image);
  checkGallery(nextGallery);
  if (crop.target && candidate) {
    const destination = crop.target;
    const ordered = orderedWorkspaceImages(candidate, destination.label);
    const replaced = ordered.find((row) =>
      destination.storedPath
        ? row.image?.image_path === destination.storedPath &&
          (row.image.sub_question_number ?? null) === destination.subNumber &&
          (destination.label === null ||
            (row.image.purpose ?? 'explanation') ===
              (destination.purpose ?? 'explanation'))
        : row.attachment?.galleryId === destination.galleryId &&
          (row.attachment?.sub_question_number ?? null) ===
            destination.subNumber &&
          (row.attachment?.purpose ?? 'explanation') ===
            (destination.purpose ?? 'explanation'),
    );

    const originalBase = candidate.base_images ?? { problem: [], answers: {} };
    const group = ordered.filter((row) => {
      const item = row.image ?? row.attachment!;
      return destination.label === null
        ? (item.sub_question_number ?? null) === destination.subNumber
        : (item.purpose ?? 'explanation') ===
            (destination.purpose ?? 'explanation');
    });
    const rankStored = (item: (typeof originalBase.problem)[number]) => {
      const row = group.find((row) => row.image === item);
      return row ? { ...item, workspace_order: row.order } : item;
    };
    const base = {
      problem:
        destination.label === null
          ? originalBase.problem.map(rankStored)
          : originalBase.problem,
      answers: Object.fromEntries(
        Object.entries(originalBase.answers).map(([label, images]) => [
          label,
          label === destination.label ? images.map(rankStored) : images,
        ]),
      ),
    };

    const attachments = candidate.attachments.filter(
      (item) =>
        !(
          item.galleryId === destination.galleryId &&
          item.target_label === destination.label &&
          (destination.label === null ||
            (item.purpose ?? 'explanation') ===
              (destination.purpose ?? 'explanation')) &&
          (item.sub_question_number ?? null) === destination.subNumber
        ),
    );
    update({
      attachments: [
        ...attachments.map((item) => {
          const row = group.find((row) => row.attachment === item);
          return row ? { ...item, workspace_order: row.order } : item;
        }),
        {
          workspace_order: replaced?.order,
          galleryId: image.id,
          target_label: destination.label,
          ...(destination.label !== null
            ? { purpose: destination.purpose }
            : {}),
          ...(destination.label === null
            ? { sub_question_number: destination.subNumber }
            : {}),
        },
      ],
      base_images: destination.storedPath
        ? destination.label === null
          ? {
              ...base,
              problem: base.problem.filter(
                (row) =>
                  !(
                    row.image_path === destination.storedPath &&
                    (row.sub_question_number ?? null) === destination.subNumber
                  ),
              ),
            }
          : {
              ...base,
              answers: {
                ...base.answers,
                [destination.label]: (
                  base.answers[destination.label] ?? []
                ).filter(
                  (row) =>
                    row.image_path !== destination.storedPath ||
                    (row.purpose ?? 'explanation') !==
                      (destination.purpose ?? 'explanation'),
                ),
              },
            }
        : base,
    });
  }
  setGallery(nextGallery);
  setSelectedImageId(image.id);
  setImageView('visible');
  setImageFilter('all');
  const visible = nextGallery.filter((row) => !hiddenImages.includes(row.id));
  setImagePage(
    Math.floor(visible.findIndex((row) => row.id === image.id) / 10) + 1,
  );
  revealImageRef.current = image.id;
  setNotice(
    crop.target
      ? 'この配置の画像をトリミングしました。問題を保存すると反映されます。'
      : `${nextGallery.find((row) => row.id === image.id)?.displayName}を元画像の隣に追加し、選択しました。配置先を選んでください。`,
  );
}
