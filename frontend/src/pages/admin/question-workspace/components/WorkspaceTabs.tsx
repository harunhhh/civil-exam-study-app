import { useRef } from 'react';
import { WorkspaceButton } from './WorkspaceControls';

import { formatEraYear } from '../../../../utils/era';
import { subQuestionSummary } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceTabs({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'busy'
    | 'closeQuestionTab'
    | 'data'
    | 'openCreateQuestionChoice'
    | 'problemTabs'
    | 'saved'
    | 'select'
    | 'selectedIndex'
    | 'tabKey'
  >;
}) {
  const {
    busy,
    closeQuestionTab,
    data,
    openCreateQuestionChoice,
    problemTabs,
    saved,
    select,
    selectedIndex,
    tabKey,
  } = workspace;

  const strip = useRef<HTMLDivElement>(null);
  const scroll = (direction: number) =>
    strip.current?.scrollBy({
      left: direction * Math.max(240, strip.current.clientWidth * 0.7),
      behavior: 'smooth',
    });
  return (
    <div className="import-browser-tabs" ref={problemTabs}>
      <WorkspaceButton
        type="button"
        className="import-tab-scroll"
        aria-label="問題タブを左へ移動"
        onClick={() => scroll(-1)}
      >
        ‹
      </WorkspaceButton>
      <div
        ref={strip}
        role="tablist"
        aria-label="編集する問題"
        className="import-problem-tabs"
      >
        {data?.candidates.map((row, index) =>
          row.deleted ? null : (
            <div
              role="presentation"
              className={`import-tab-item ${selectedIndex === index ? 'is-current' : ''} ${row.deleted ? 'is-deleted' : ''} origin-${row.origin ?? (row.key.startsWith('db:') ? 'record' : row.key.startsWith('manual:') ? 'manual' : 'csv')}`}
              key={row.key}
              data-year-tone={Math.abs(row.question.year) % 8}
            >
              <WorkspaceButton
                type="button"
                role="tab"
                id={`import-tab-${index}`}
                aria-selected={selectedIndex === index}
                aria-controls="import-editor-panel"
                tabIndex={selectedIndex === index ? 0 : -1}
                disabled={Boolean(busy)}
                onKeyDown={(event) => tabKey(event, index)}
                onClick={() => select(index)}
                title={`${row.question.grade}級・${formatEraYear(row.question.year)}・問題${row.question.number}`}
              >
                <span className="import-tab-title">
                  {row.question.grade}級{row.first_exam ? '1次' : '2次'}・
                  {formatEraYear(row.question.year).replace(/（\d+）$/, '')}
                  {row.first_exam?.period ? `・${row.first_exam.period}` : ''}
                  ・問題{row.question.number}
                  {saved.includes(row.key) ? ' ✓' : ''}
                </span>
                <small className="import-tab-subtitle">
                  <span
                    className="import-tab-year"
                    title={`${row.question.year}年度の色`}
                    aria-hidden="true"
                  >
                    <i />
                  </span>
                  {row.expected_id ? '登録済み' : '新規'}
                  {row.first_exam
                    ? '・4択問題'
                    : `・${subQuestionSummary(row.question)}`}
                </small>
              </WorkspaceButton>
              <WorkspaceButton
                type="button"
                className="import-tab-close"
                disabled={Boolean(busy)}
                aria-label={`問題${row.question.number}のタブを閉じる`}
                title="タブを閉じる（問題データは削除しません）"
                onClick={() => closeQuestionTab(row.key)}
              >
                ×
              </WorkspaceButton>
            </div>
          ),
        )}
      </div>
      <WorkspaceButton
        type="button"
        className="import-tab-scroll"
        aria-label="問題タブを右へ移動"
        onClick={() => scroll(1)}
      >
        ›
      </WorkspaceButton>
      <WorkspaceButton
        type="button"
        className="import-new-tab"
        disabled={Boolean(busy)}
        onClick={openCreateQuestionChoice}
      >
        ＋ 新規
      </WorkspaceButton>
    </div>
  );
}
