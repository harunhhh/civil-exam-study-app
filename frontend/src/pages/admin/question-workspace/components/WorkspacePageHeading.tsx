// 画面の上の戻るボタンは、ほかの管理者の画面と同じ共通の Button（48px）にする（A8）
import { Button } from '../../../../components/ui';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspacePageHeading({
  workspace,
}: {
  workspace: Pick<WorkspaceController, 'leave' | 'onAdmin'>;
}) {
  const { leave, onAdmin } = workspace;

  return (
    <div className="admin-title-row">
      <h1 data-page-title tabIndex={-1}>
        問題・編集
      </h1>
      <Button variant="secondary" type="button" onClick={() => leave(onAdmin)}>
        ← 管理者メニューへ
      </Button>
    </div>
  );
}
