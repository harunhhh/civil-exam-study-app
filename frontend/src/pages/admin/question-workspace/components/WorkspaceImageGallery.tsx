import WorkspaceSelect from '../../WorkspaceSelect';
import { dragImage, type ImageFilter } from '../../importWorkspaceDraft';
import { workspaceImageUsages } from '../../workspaceImageUsage';
import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';
import WorkspaceGalleryPagination from './WorkspaceGalleryPagination';

export default function WorkspaceImageGallery({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'crop'
    | 'data'
    | 'filesReading'
    | 'gallery'
    | 'galleryPage'
    | 'heldIds'
    | 'heldImages'
    | 'hiddenImages'
    | 'hideImage'
    | 'imageFilter'
    | 'imageView'
    | 'imageWarnings'
    | 'pdfReceipt'
    | 'resetExtractedImages'
    | 'saved'
    | 'selectedImageId'
    | 'setCrop'
    | 'setHiddenImages'
    | 'setImageFilter'
    | 'setImagePage'
    | 'setImagePreview'
    | 'setImageView'
    | 'setNotice'
    | 'setSelectedImageId'
    | 'toggleHeldImage'
    | 'usedImages'
    | 'visibleGallery'
  >;
}) {
  const {
    busy,
    crop,
    data,
    filesReading,
    gallery,
    galleryPage,
    heldIds,
    heldImages,
    hiddenImages,
    hideImage,
    imageFilter,
    imageView,
    imageWarnings,
    pdfReceipt,
    resetExtractedImages,
    saved,
    selectedImageId,
    setCrop,
    setHiddenImages,
    setImageFilter,
    setImagePage,
    setImagePreview,
    setImageView,
    setNotice,
    setSelectedImageId,
    toggleHeldImage,
    usedImages,
    visibleGallery,
  } = workspace;

  return (
    <section className="quiz-card import-file-list">
      <h2>
        取り出した画像 <small>{gallery.length}枚</small>
      </h2>
      <p className="chart-footnote">
        画像を枠へドラッグ。画面の上下端で自動スクロールします。
      </p>
      <div
        className="import-image-view-tabs"
        role="group"
        aria-label="画像の表示対象"
      >
        <WorkspaceButton
          type="button"
          aria-pressed={imageView === 'visible'}
          onClick={() => {
            setImageView('visible');
            setImagePage(1);
          }}
        >
          表示中 {gallery.length - hiddenImages.length}枚
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          aria-pressed={imageView === 'hidden'}
          onClick={() => {
            setImageView('hidden');
            setImagePage(1);
          }}
        >
          非表示 {hiddenImages.length}枚
        </WorkspaceButton>
      </div>
      <div className="import-gallery-filter">
        絞り込み
        <WorkspaceSelect
          label="絞り込み"
          value={imageFilter}
          onValueChange={(value) => {
            setImageFilter(value as ImageFilter);
            setImagePage(1);
          }}
        >
          <option value="all">すべて</option>
          <option value="used">使用中</option>
          <option value="held">保留（{heldImages.length}枚）</option>
          <option value="unused">未使用</option>
        </WorkspaceSelect>
      </div>
      <div className="import-hide-controls">
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={
            Boolean(busy) ||
            filesReading > 0 ||
            Boolean(crop) ||
            (!gallery.length && !pdfReceipt && !imageWarnings.length)
          }
          onClick={resetExtractedImages}
        >
          取り出した画像をリセット
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={
            Boolean(busy) ||
            !gallery.some(
              (image) =>
                usedImages.has(image.id) && !hiddenImages.includes(image.id),
            )
          }
          onClick={() => {
            setHiddenImages((rows) => [
              ...new Set([
                ...rows,
                ...gallery
                  .filter((image) => usedImages.has(image.id))
                  .map((image) => image.id),
              ]),
            ]);
            if (selectedImageId && usedImages.has(selectedImageId))
              setSelectedImageId(null);
          }}
        >
          配置済みを非表示
        </WorkspaceButton>
        {imageView === 'hidden' && hiddenImages.length > 0 && (
          <WorkspaceButton
            type="button"
            variant="secondary"
            disabled={Boolean(busy)}
            onClick={() => {
              setHiddenImages([]);
              setNotice('非表示の画像をすべて表示中の一覧へ戻しました。');
            }}
          >
            すべて再表示する
          </WorkspaceButton>
        )}
      </div>
      {gallery.length === 0 && (
        <p className="empty-records">画像はまだありません。</p>
      )}
      {<WorkspaceGalleryPagination workspace={workspace} position={'上'} />}
      <ul>
        {galleryPage.items.map((image) => {
          const usages = workspaceImageUsages(
            image,
            data?.candidates ?? [],
            saved,
          );
          return (
            <li
              key={image.id}
              id={`gallery-image-${image.id}`}
              className={`${selectedImageId === image.id ? 'is-chosen' : ''} ${usages.length ? 'is-used' : ''} ${hiddenImages.includes(image.id) ? 'is-hidden-image' : ''} ${heldIds.has(image.id) ? 'is-held-image' : ''}`}
              draggable={!busy && imageView === 'visible'}
              onDragStart={(event) => {
                if (!busy && imageView === 'visible') {
                  dragImage(event, image.id);
                  setSelectedImageId(image.id);
                }
              }}
            >
              <div className="import-file-row">
                <WorkspaceButton
                  type="button"
                  className="import-file-name"
                  title={image.displayName}
                  aria-label={`${image.displayName}を選択`}
                  disabled={Boolean(busy) || imageView === 'hidden'}
                  aria-pressed={selectedImageId === image.id}
                  onClick={() => setSelectedImageId(image.id)}
                >
                  {imageView === 'hidden'
                    ? '非表示'
                    : (image.displayName?.match(/\d+/)?.[0] ??
                      image.displayName)}
                </WorkspaceButton>
                <WorkspaceButton
                  type="button"
                  className="import-file-thumb-btn"
                  onClick={() => setImagePreview(image)}
                  title={`${image.displayName}を拡大`}
                  aria-label={`${image.displayName}を拡大`}
                >
                  <img src={image.url} alt="" className="import-file-thumb" />
                </WorkspaceButton>
                <WorkspaceButton
                  type="button"
                  className={`import-image-hold ${heldIds.has(image.id) ? 'is-held' : ''}`}
                  disabled={Boolean(busy) || imageView === 'hidden'}
                  title={
                    heldIds.has(image.id)
                      ? '保留から外す'
                      : 'あとで使うため保留'
                  }
                  aria-pressed={heldIds.has(image.id)}
                  aria-label={`${image.displayName}を${heldIds.has(image.id) ? '保留から外す' : 'あとで使うため保留にする'}`}
                  onClick={() => toggleHeldImage(image.id)}
                >
                  {heldIds.has(image.id) ? '★' : '☆'}
                </WorkspaceButton>
                <WorkspaceButton
                  type="button"
                  className="import-file-zoom"
                  disabled={Boolean(busy)}
                  onClick={() => setCrop({ image })}
                >
                  トリミング
                </WorkspaceButton>
                <WorkspaceButton
                  type="button"
                  className={`import-file-zoom ${imageView === 'hidden' ? 'import-image-restore' : ''}`}
                  disabled={
                    Boolean(busy) ||
                    (imageView !== 'hidden' &&
                      (usages.length > 0 || heldIds.has(image.id)))
                  }
                  title={
                    imageView === 'hidden'
                      ? '画像一覧へ戻す'
                      : usages.length
                        ? '使用中の画像は配置を外してから非表示にできます'
                        : heldIds.has(image.id)
                          ? '保留を外してから非表示にできます'
                          : '画像一覧だけから非表示にする'
                  }
                  onClick={() => {
                    if (hiddenImages.includes(image.id)) {
                      setHiddenImages((rows) =>
                        rows.filter((id) => id !== image.id),
                      );
                      setNotice(
                        `${image.displayName}を表示中の一覧へ戻しました。`,
                      );
                    } else hideImage(image.id);
                  }}
                >
                  {hiddenImages.includes(image.id) ? '再表示' : '非表示'}
                </WorkspaceButton>
                <div className="import-usage-tags">
                  {image.source === 'トリミング画像' && (
                    <span className="usage-cropped">トリミング済み</span>
                  )}
                  {usages.length ? (
                    usages.slice(0, 2).map((usage, index) => (
                      <span
                        key={`${usage.key}-${index}`}
                        title={usage.title}
                        className={
                          usage.target === null
                            ? 'usage-question'
                            : 'usage-explanation'
                        }
                      >
                        {usage.shortTitle}
                      </span>
                    ))
                  ) : (
                    <span className="usage-unused">未使用</span>
                  )}
                  {usages.length > 2 && (
                    <span
                      className="usage-more"
                      title={usages
                        .slice(2)
                        .map((usage) => usage.title)
                        .join('\n')}
                      aria-label={`ほかの使用先：${usages
                        .slice(2)
                        .map((usage) => usage.title)
                        .join('、')}`}
                    >
                      ＋{usages.length - 2}か所
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {galleryPage.total > 10 && (
        <WorkspaceGalleryPagination workspace={workspace} position={'下'} />
      )}
      {gallery.length > 0 && visibleGallery.length === 0 && (
        <p className="chart-footnote">
          表示対象の画像はありません。絞り込みや非表示の設定を変更すると再表示できます。
        </p>
      )}
    </section>
  );
}
