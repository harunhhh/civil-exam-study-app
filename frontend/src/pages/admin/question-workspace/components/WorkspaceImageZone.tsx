import { orderedWorkspaceImages } from '../../workspaceImageOrder';
import { ImageDropZone } from '../../ImportImageTools';
import WorkspaceSelect from '../../WorkspaceSelect';
import { WorkspaceField } from './WorkspaceControls';
import WorkspaceImageFilePicker from './WorkspaceImageFilePicker';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceImageZone({
  workspace,
  target,
  title,
  purpose = 'explanation',
}: {
  workspace: Pick<
    WorkspaceController,
    | 'activeSub'
    | 'addImages'
    | 'busy'
    | 'candidate'
    | 'numberedGallery'
    | 'placeImage'
    | 'question'
    | 'selectedImage'
    | 'setCrop'
    | 'setImagePreview'
    | 'update'
  >;
  target: string | null;
  title: string;
  purpose?: 'explanation' | 'alternative';
}) {
  const {
    activeSub,
    addImages,
    busy,
    candidate,
    numberedGallery,
    placeImage,
    question,
    selectedImage,
    setCrop,
    setImagePreview,
    update,
  } = workspace;

  const matches = (item: {
    target_label: string | null;
    sub_question_number?: number | null;
    purpose?: 'explanation' | 'alternative';
  }) =>
    item.target_label === target &&
    (target === null || (item.purpose ?? 'explanation') === purpose) &&
    (target !== null || (item.sub_question_number ?? null) === activeSub);
  const rows = candidate
    ? orderedWorkspaceImages(candidate, target).filter((row) =>
        matches(row.attachment ?? { ...row.image!, target_label: target }),
      )
    : [];
  const images = rows.flatMap((row, index) => {
    const image = row.image
      ? {
          id: row.id,
          name: row.image.image_path,
          source: '登録済み',
          url: `/api/admin/import-workspace/image?path=${encodeURIComponent(row.image.image_path)}`,
          file: new File([], 'stored.png'),
        }
      : numberedGallery.find((image) => image.id === row.attachment?.galleryId);
    return image
      ? [
          {
            ...image,
            displayName: `画像${index + 1}${row.image || row.attachment?.image_path ? '（登録済み）' : '（追加）'}`,
          },
        ]
      : [];
  });
  const stored = rows.flatMap((row) => (row.image ? [row.image] : []));
  const setStored = (next: typeof stored) => {
    if (!candidate) return;
    const base = candidate.base_images ?? { problem: [], answers: {} };
    update({
      ...(candidate.first_exam && target === null
        ? {
            first_exam: {
              ...candidate.first_exam,
              image_file: next[0]?.image_path ?? null,
              image_files: next.map((image) => image.image_path),
            },
          }
        : {}),
      base_images:
        target === null
          ? {
              ...base,
              problem: [
                ...base.problem.filter(
                  (image) => (image.sub_question_number ?? null) !== activeSub,
                ),
                ...next,
              ],
            }
          : {
              ...base,
              answers: {
                ...base.answers,
                [target]: [
                  ...(base.answers[target] ?? []).filter(
                    (image) => (image.purpose ?? 'explanation') !== purpose,
                  ),
                  ...next,
                ],
              },
            },
    });
  };
  const reorder = (ids: string[]) => {
    if (!candidate) return;
    const next = rows.map((row) => ({ ...row, order: ids.indexOf(row.id) }));
    const orderFor = (image: (typeof stored)[number]) =>
      next.find((row) => row.image === image)?.order ?? image.workspace_order;
    const base = candidate.base_images ?? { problem: [], answers: {} };
    update({
      base_images: {
        problem: base.problem.map((image) => ({
          ...image,
          workspace_order:
            target === null ? orderFor(image) : image.workspace_order,
        })),
        answers: Object.fromEntries(
          Object.entries(base.answers).map(([label, images]) => [
            label,
            images.map((image) => ({
              ...image,
              workspace_order:
                label === target ? orderFor(image) : image.workspace_order,
            })),
          ]),
        ),
      },
      attachments: candidate.attachments.map((item) => ({
        ...item,
        workspace_order:
          next.find((row) => row.attachment === item)?.order ??
          item.workspace_order,
      })),
    });
  };
  return (
    <div className="workspace-image-zone">
      <details
        className="workspace-image-addition"
        key={`${candidate?.key}:${target}:${activeSub}:${purpose}`}
      >
        <summary>
          {title}（{images.length}枚・ファイル選択・ドラッグ＆ドロップ）
        </summary>
        <WorkspaceImageFilePicker
          label={`${title}：ファイルから直接追加`}
          disabled={Boolean(busy) || Boolean(candidate?.deleted)}
          onAdd={(files) =>
            addImages(files, {
              label: target,
              subNumber: target === null ? activeSub : null,
              purpose,
            })
          }
        />
        <ImageDropZone
          title={title}
          images={images}
          selected={selectedImage}
          disabled={Boolean(busy) || Boolean(candidate?.deleted)}
          onPlace={(id, beforeId) => {
            if (!rows.some((row) => row.id === id)) {
              placeImage(id, target, beforeId, purpose);
              return;
            }
            const ids = rows
              .map((row) => row.id)
              .filter((value) => value !== id);
            const index = beforeId ? ids.indexOf(beforeId) : ids.length;
            ids.splice(index < 0 ? ids.length : index, 0, id);
            reorder(ids);
          }}
          onFiles={
            target === null ||
            ((/^choice:[1-4]$/.test(target) || target === '1') &&
              candidate?.first_exam)
              ? (files) =>
                  void addImages(files, {
                    label: target,
                    subNumber: target === null ? activeSub : null,
                    purpose,
                  })
              : undefined
          }
          onRemove={(id) => {
            const row = rows.find((row) => row.id === id);
            if (!candidate || !row) return;
            if (row.image)
              setStored(stored.filter((image) => image !== row.image));
            else
              update({
                attachments: candidate.attachments.filter(
                  (item) => item !== row.attachment,
                ),
              });
          }}
          onMove={(id, direction) => {
            const ids = rows.map((row) => row.id);
            const index = ids.indexOf(id),
              other = index + direction;
            if (index < 0 || other < 0 || other >= ids.length) return;
            [ids[index], ids[other]] = [ids[other], ids[index]];
            reorder(ids);
          }}
          onCrop={(image) => {
            const row = rows.find((row) => row.id === image.id);
            setCrop({
              image,
              target: {
                label: target,
                subNumber: target === null ? activeSub : null,
                purpose,
                ...(row?.image
                  ? { storedPath: row.image.image_path }
                  : { galleryId: image.id }),
              },
            });
          }}
          renderDetails={(image) => {
            const storedImage = rows.find((row) => row.id === image.id)?.image;
            if (!storedImage || target !== null || candidate?.first_exam)
              return null;
            return (
              <WorkspaceField as="div" className="workspace-image-destination">
                画像の表示先
                <WorkspaceSelect
                  label="画像の表示先"
                  disabled={Boolean(busy) || Boolean(candidate?.deleted)}
                  value={storedImage.sub_question_number ?? 0}
                  onValueChange={(value) => {
                    const base = candidate?.base_images;
                    if (base)
                      update({
                        base_images: {
                          ...base,
                          problem: base.problem.map((row) =>
                            row === storedImage
                              ? {
                                  ...row,
                                  sub_question_number: Number(value) || null,
                                }
                              : row,
                          ),
                        },
                      });
                  }}
                >
                  <option value={0}>共通</option>
                  {question?.sub_questions?.map((sub) => (
                    <option key={sub.number} value={sub.number}>
                      小問{sub.number}
                    </option>
                  ))}
                </WorkspaceSelect>
              </WorkspaceField>
            );
          }}
          onPreview={setImagePreview}
        />
      </details>
    </div>
  );
}
