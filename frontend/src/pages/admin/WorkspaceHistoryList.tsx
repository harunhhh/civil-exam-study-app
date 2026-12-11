import WorkspaceSelect from './WorkspaceSelect';
import { useState } from 'react';
import type { Candidate } from '../../api/importWorkspace';
import type { Backup } from './workspaceBackup';
import { formatEraYear } from '../../utils/era';
import { formatDateTime } from '../../utils/datetime.ts';

type Entry = Backup['history'][number];
const PAGE_SIZE = 8;
/** Only the chosen snapshot is rendered; selection persists when changing pages. */
export default function WorkspaceHistoryList({
  entries,
  previewId,
  onPreview,
  onRestore,
  onRestoreAll,
}: {
  entries: Entry[];
  previewId: string;
  onPreview: (candidate: Candidate, entry: Entry) => void;
  onRestore: (entry: Entry, keys: string[]) => void;
  onRestoreAll: (entry: Entry) => void;
}) {
  const [date, setDate] = useState('');
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<Record<string, string[]>>({});
  const entry = entries.find((item) => item.savedAt === date) ?? entries[0];
  const rows = entry?.data?.candidates ?? [];
  const selected = selection[entry?.savedAt ?? ''] ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  if (!entry) return <p>下書きの履歴はまだありません。</p>;
  function toggle(key: string) {
    setSelection((previous) => ({
      ...previous,
      [entry.savedAt]: selected.includes(key)
        ? selected.filter((item) => item !== key)
        : [...selected, key],
    }));
  }
  return (
    <section className="workspace-history-picker">
      <button
        type="button"
        className="mypage-back workspace-restore-all"
        onClick={() => onRestoreAll(entry)}
      >
        この時点の作業全体を戻す
      </button>
      <div className="dialog-field">
        作業した日時
        <WorkspaceSelect
          label="作業した日時"
          value={entry.savedAt}
          onValueChange={(value) => {
            setDate(value);
            setPage(0);
          }}
        >
          {entries.map((item) => (
            <option key={item.savedAt} value={item.savedAt}>
              {formatDateTime(item.savedAt)}・
              {item.data?.candidates.length ?? 0}問
            </option>
          ))}
        </WorkspaceSelect>
      </div>
      <div className="workspace-record-actions">
        <button
          type="button"
          className="dialog-primary"
          disabled={!selected.length}
          onClick={() => onRestore(entry, selected)}
        >
          選択した{selected.length}問を編集欄へ戻す
        </button>
        <button
          type="button"
          className="mypage-back"
          disabled={!selected.length}
          onClick={() =>
            setSelection((previous) => ({ ...previous, [entry.savedAt]: [] }))
          }
        >
          選択を解除
        </button>
      </div>
      {rows.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((row) => (
        <article key={row.key}>
          <input
            className="workspace-select-checkbox"
            type="checkbox"
            aria-label={`問題${row.question.number}を復元対象に選択`}
            checked={selected.includes(row.key)}
            onChange={() => toggle(row.key)}
          />
          <button
            type="button"
            className="workspace-history-select"
            aria-pressed={previewId === `${entry.savedAt}:${row.key}`}
            onClick={() => onPreview(row, entry)}
          >
            {row.question.grade}級{row.first_exam ? '1次' : '2次'}・
            {formatEraYear(row.question.year)}・問題{row.question.number}
            {row.expected_id ? '（登録済み）' : '（未登録）'}
          </button>
        </article>
      ))}
      <nav
        className="workspace-history-pagination"
        aria-label="下書き履歴のページ"
      >
        <button
          type="button"
          className="mypage-back"
          disabled={!current}
          onClick={() => setPage(current - 1)}
        >
          前へ
        </button>
        <span>
          {current + 1} / {pages}ページ（全{rows.length}問）
        </span>
        <button
          type="button"
          className="mypage-back"
          disabled={current + 1 >= pages}
          onClick={() => setPage(current + 1)}
        >
          次へ
        </button>
      </nav>
      <button
        type="button"
        className="mypage-back workspace-restore-all"
        onClick={() => onRestoreAll(entry)}
      >
        この時点の作業全体を戻す
      </button>
    </section>
  );
}
