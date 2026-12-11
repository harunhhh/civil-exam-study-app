import WorkspaceSelect from '../../WorkspaceSelect';
import { WorkspaceButton } from './WorkspaceControls';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceGalleryPagination({
  workspace,
  position,
}: {
  workspace: Pick<WorkspaceController, 'galleryPage' | 'setImagePage'>;
  position: string;
}) {
  const { galleryPage, setImagePage } = workspace;

  return (
    <nav
      className="import-gallery-pagination"
      aria-label={`画像一覧のページ切り替え（${position}）`}
    >
      <WorkspaceButton
        type="button"
        disabled={galleryPage.page === 1}
        onClick={() => setImagePage(galleryPage.page - 1)}
        aria-label="前の画像ページ"
      >
        ←
      </WorkspaceButton>
      <div>
        <span className="visually-hidden">画像ページ（{position}）</span>
        <WorkspaceSelect
          label="画像ページ"
          aria-label={`画像ページ（${position}）`}
          value={galleryPage.page}
          onValueChange={(value) => setImagePage(Number(value))}
        >
          {Array.from({ length: galleryPage.totalPages }, (_, index) => (
            <option key={index} value={index + 1}>
              {index + 1} / {galleryPage.totalPages}ページ
            </option>
          ))}
        </WorkspaceSelect>
      </div>
      <WorkspaceButton
        type="button"
        disabled={galleryPage.page === galleryPage.totalPages}
        onClick={() => setImagePage(galleryPage.page + 1)}
        aria-label="次の画像ページ"
      >
        →
      </WorkspaceButton>
      <small>
        {galleryPage.from}〜{galleryPage.to} / {galleryPage.total}枚
      </small>
    </nav>
  );
}
