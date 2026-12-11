import { WorkspaceButton } from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceCreateDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    'addQuestion' | 'createQuestionChoiceDialog' | 'openNewFirstExam'
  >;
}) {
  const { addQuestion, createQuestionChoiceDialog, openNewFirstExam } =
    workspace;

  return (
    <dialog
      ref={createQuestionChoiceDialog}
      className="paired-files-dialog"
      aria-labelledby="create-question-choice-title"
    >
      <WorkspaceDialogHeader
        titleId="create-question-choice-title"
        title={<>新しい問題を作成</>}
        closeLabel="ダイアログを閉じる"
        onClose={() => createQuestionChoiceDialog.current?.close()}
      />
      <p
        style={{
          margin: '0.8rem 0 1.2rem',
          color: '#475569',
          fontSize: '0.95rem',
          lineHeight: '1.5',
        }}
      >
        作成する問題の試験種別（1次または2次）を選択してください。
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
        <WorkspaceButton
          type="button"
          variant="primary"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            padding: '1rem 1.2rem',
            gap: '0.35rem',
            textAlign: 'left',
            borderRadius: '8px',
          }}
          onClick={() => {
            createQuestionChoiceDialog.current?.close();
            openNewFirstExam();
          }}
        >
          <span style={{ fontWeight: 'bold', fontSize: '1.05rem' }}>
            1次試験（4択問題）
          </span>
          <span style={{ fontSize: '0.85rem', opacity: 0.9 }}>
            四肢択一式の問題を手入力で作成します（主正解・別解の設定に対応）
          </span>
        </WorkspaceButton>
        <WorkspaceButton
          type="button"
          variant="primary"
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'flex-start',
            padding: '1rem 1.2rem',
            gap: '0.35rem',
            textAlign: 'left',
            borderRadius: '8px',
          }}
          onClick={() => {
            createQuestionChoiceDialog.current?.close();
            addQuestion();
          }}
        >
          <span style={{ fontWeight: 'bold', fontSize: '1.05rem' }}>
            2次試験（記述・穴埋め問題）
          </span>
          <span style={{ fontSize: '0.85rem', opacity: 0.9 }}>
            記述式・穴埋め問題のエディタをタブに追加して作成します
          </span>
        </WorkspaceButton>
      </div>
      <div
        className="dialog-actions"
        style={{
          marginTop: '1.5rem',
          display: 'flex',
          justifyContent: 'flex-end',
        }}
      >
        <WorkspaceButton
          type="button"
          variant="secondary"
          onClick={() => createQuestionChoiceDialog.current?.close()}
        >
          キャンセル
        </WorkspaceButton>
      </div>
    </dialog>
  );
}
