import { QuestionPreview } from '../../components/question/QuestionPreview';
import type { ComponentProps } from 'react';
import { DialogHeader } from '../../components/ui';
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type DragEvent,
} from 'react';
import type { GalleryImage } from '../../api/importWorkspace';

import { IMAGE_TYPE, dragImage } from './importWorkspaceDraft';

export function ImageDropZone({
  title,
  images,
  selected,
  disabled,
  onPlace,
  onFiles,
  onRemove,
  onMove,
  onPreview,
  onCrop,
  renderDetails,
}: {
  title: string;
  images: GalleryImage[];
  selected?: GalleryImage;
  disabled: boolean;
  onPlace: (id: string, beforeId?: string) => void;
  onFiles?: (files: File[]) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: number) => void;
  onPreview: (image: GalleryImage) => void;
  onCrop: (image: GalleryImage) => void;
  renderDetails?: (image: GalleryImage) => ReactNode;
}) {
  const [over, setOver] = useState(false);
  function accept(event: DragEvent) {
    if (
      disabled ||
      (!event.dataTransfer.types.includes(IMAGE_TYPE) &&
        !(onFiles && event.dataTransfer.types.includes('Files')))
    )
      return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setOver(true);
  }
  function drop(event: DragEvent, beforeId?: string) {
    event.preventDefault();
    event.stopPropagation();
    setOver(false);
    if (disabled) return;
    const id = event.dataTransfer.getData(IMAGE_TYPE);
    if (id) onPlace(id, beforeId);
    else if (onFiles && event.dataTransfer.files.length)
      onFiles(Array.from(event.dataTransfer.files));
  }
  return (
    <section
      className={`import-dropzone ${over ? 'is-over' : ''}`}
      aria-label={title}
      onDragOver={accept}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(event) => drop(event)}
    >
      <div className="import-drop-heading">
        <strong>{title}</strong>
        <span>{images.length} / 20枚</span>
      </div>
      <p className="chart-footnote">画像をここへドラッグ。複数追加できます。</p>
      {images.length > 0 && (
        <ol className="import-placed-images">
          {images.map((image, index) => (
            <li
              key={image.id}
              draggable={!disabled}
              onDragStart={(event) => {
                if (!disabled) dragImage(event, image.id);
              }}
              onDragOver={accept}
              onDrop={(event) => drop(event, image.id)}
            >
              <button
                type="button"
                className="import-placed-preview"
                onClick={() => onPreview(image)}
                aria-label={`${image.displayName ?? '画像'}を拡大`}
              >
                <img src={image.url} alt="" />
                <span>{image.displayName ?? '画像'}</span>
              </button>
              {renderDetails?.(image)}
              <div className="import-image-actions">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onCrop(image)}
                >
                  トリミング
                </button>
                <button
                  type="button"
                  disabled={disabled || index === 0}
                  onClick={() => onMove(image.id, -1)}
                  aria-label={`${image.displayName ?? '画像'}を前へ`}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={disabled || index === images.length - 1}
                  onClick={() => onMove(image.id, 1)}
                  aria-label={`${image.displayName ?? '画像'}を後へ`}
                >
                  ↓
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => onRemove(image.id)}
                >
                  外す
                </button>
              </div>
            </li>
          ))}
        </ol>
      )}
      <button
        className="mypage-back import-add-selected"
        type="button"
        disabled={
          disabled ||
          !selected ||
          images.some((image) => image.id === selected.id)
        }
        onClick={() => {
          if (selected) onPlace(selected.id);
        }}
      >
        {selected
          ? `選択画像を追加：${selected.displayName ?? '画像'}`
          : '左で画像を選ぶと、ボタンでも追加できます'}
      </button>
    </section>
  );
}
export function ImportImagePreview({
  image,
  onClose,
}: {
  image: GalleryImage;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="import-image-dialog"
      onClose={onClose}
      aria-labelledby="import-image-title"
    >
      <DialogHeader
        titleId="import-image-title"
        title={image.displayName ?? '画像'}
        closeLabel="画像プレビューを閉じる"
        onClose={() => ref.current?.close()}
      />
      <p>
        {image.source.includes('PDF')
          ? image.source.split('：')[0]
          : image.source === '登録済み'
            ? '登録済み画像'
            : '追加画像'}
        {image.page ? `・${image.page}ページ` : ''}
      </p>
      <img src={image.url} alt={image.displayName ?? '画像'} />
    </dialog>
  );
}
export function ImportQuestionPreview(
  props: Omit<ComponentProps<typeof QuestionPreview>, 'legacyAppearance'>,
) {
  return (
    <QuestionPreview
      {...props}
      workspaceControls={props.workspaceControls ?? false}
      legacyAppearance
    />
  );
}
