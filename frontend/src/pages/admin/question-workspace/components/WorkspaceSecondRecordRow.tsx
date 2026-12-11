import PermanentDeleteButton from '../../../../components/PermanentDeleteButton';
import {
  candidateFromRecord,
  type WorkspaceRecord,
} from '../../../../api/importWorkspace';
import { WorkspaceButton, WorkspaceInput } from './WorkspaceControls';

import { formatEraYear } from '../../../../utils/era';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceSecondRecordRow({
  workspace,
  record,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'openRecord'
    | 'recordPreview'
    | 'recordView'
    | 'registrationDate'
    | 'restoreRecord'
    | 'removePurgedRecord'
    | 'selectedRecords'
    | 'setFirstExamPreview'
    | 'setRecordPreview'
    | 'toggleRecord'
  >;
  record: WorkspaceRecord;
}) {
  const {
    busy,
    openRecord,
    recordPreview,
    recordView,
    registrationDate,
    restoreRecord,
    selectedRecords,
    setFirstExamPreview,
    setRecordPreview,
    toggleRecord,
  } = workspace;

  return (
    <article key={record.question_id}>
      {recordView === 'active' && (
        <WorkspaceInput
          className="workspace-select-checkbox"
          type="checkbox"
          aria-label={`${record.grade}級2次・${record.year}年度・問題${record.number}を選択`}
          checked={selectedRecords.includes(`second:${record.question_id}`)}
          onChange={() => toggleRecord(`second:${record.question_id}`)}
        />
      )}
      <WorkspaceButton
        type="button"
        className="workspace-record-select"
        aria-pressed={recordPreview?.expected_id === record.question_id}
        onClick={() => {
          setFirstExamPreview(null);
          setRecordPreview(candidateFromRecord(record));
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
                background: '#e0e7ff',
                color: '#4338ca',
                marginRight: '0.4rem',
              }}
            >
              2次試験
            </span>
            <strong>
              {record.grade}級・{formatEraYear(record.year)}・問題
              {record.number}
            </strong>
            <small className="workspace-record-date">
              {registrationDate(record.created_at)}
            </small>
          </span>
          <small className="workspace-record-excerpt" title={record.text}>
            {record.text.replace(/\s+/g, ' ').slice(0, 100)}
          </small>
        </span>
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={Boolean(busy)}
        onClick={() =>
          recordView === 'deleted'
            ? void restoreRecord(candidateFromRecord(record))
            : openRecord(record)
        }
      >
        {recordView === 'deleted' ? '復元' : '編集する'}
      </WorkspaceButton>
      {recordView === 'deleted' && (
        <PermanentDeleteButton
          kind="questions"
          recordId={record.question_id}
          disabled={Boolean(busy)}
          onDeleted={() =>
            workspace.removePurgedRecord(candidateFromRecord(record))
          }
        />
      )}
    </article>
  );
}
