import PermanentDeleteButton from '../../../../components/PermanentDeleteButton';
import { WorkspaceButton, WorkspaceInput } from './WorkspaceControls';

import { type FirstExamQuestion } from '../../../../api/firstExam';
import { formatEraYear } from '../../../../utils/era';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceFirstRecordRow({
  workspace,
  item,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'candidateFromFirstExam'
    | 'firstExamPreview'
    | 'openFirstExamRecord'
    | 'recordView'
    | 'restoreRecord'
    | 'removePurgedRecord'
    | 'selectedRecords'
    | 'setFirstExamPreview'
    | 'setRecordPreview'
    | 'toggleRecord'
  >;
  item: FirstExamQuestion;
}) {
  const {
    busy,
    candidateFromFirstExam,
    firstExamPreview,
    openFirstExamRecord,
    recordView,
    restoreRecord,
    selectedRecords,
    setFirstExamPreview,
    setRecordPreview,
    toggleRecord,
  } = workspace;

  return (
    <article key={`first-${item.id}`}>
      {recordView === 'active' && (
        <WorkspaceInput
          className="workspace-select-checkbox"
          type="checkbox"
          aria-label={`${item.grade}級1次・${item.year}年度・問題${item.number}を選択`}
          checked={selectedRecords.includes(`first:${item.id}`)}
          onChange={() => toggleRecord(`first:${item.id}`)}
        />
      )}
      <WorkspaceButton
        type="button"
        className="workspace-record-select"
        aria-pressed={firstExamPreview?.id === item.id}
        onClick={() => {
          setRecordPreview(null);
          setFirstExamPreview(item);
        }}
      >
        <span className="workspace-record-summary">
          <span className="workspace-record-heading">
            <span
              style={{
                display: 'inline-block',
                padding: '0.1rem 0.4rem',
                fontSize: '0.75rem',
                fontWeight: 'bold',
                borderRadius: '4px',
                background: '#dbeafe',
                color: '#1d4ed8',
                marginRight: '0.4rem',
              }}
            >
              1次試験
            </span>
            <strong>
              {item.grade}級・{formatEraYear(item.year)}
              {item.period ? `・${item.period}` : ''}・問題
              {item.number}
              {item.exam_section ? `（${item.exam_section}）` : ''}
            </strong>
          </span>
          <small className="workspace-record-excerpt" title={item.text}>
            {item.text.replace(/\s+/g, ' ').slice(0, 100)}
          </small>
        </span>
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy)}
        onClick={() =>
          recordView === 'deleted'
            ? void restoreRecord(candidateFromFirstExam(item))
            : openFirstExamRecord(item)
        }
      >
        {recordView === 'deleted' ? '復元' : '編集する'}
      </WorkspaceButton>
      {recordView === 'deleted' && (
        <PermanentDeleteButton
          kind="first-questions"
          recordId={item.id}
          disabled={Boolean(busy)}
          onDeleted={() =>
            workspace.removePurgedRecord(candidateFromFirstExam(item))
          }
        />
      )}
    </article>
  );
}
