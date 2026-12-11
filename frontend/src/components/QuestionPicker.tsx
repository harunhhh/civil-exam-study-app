import type { Dispatch, ReactNode, SetStateAction } from 'react';
import { Button, Dialog, DialogHeader, SearchInput } from './ui';
import type { DialogProps } from './ui/Dialog';

type Results = {
  count: number;
  hasCondition?: boolean;
  hint?: string;
  loading?: boolean;
  error?: string;
  retry?: () => void;
};

type QuestionPickerProps = Omit<DialogProps, 'children' | 'aria-labelledby'> & {
  titleId: string;
  onDismiss: () => void;
  searchLabel: string;
  search: string;
  onSearchChange: (value: string) => void;
  filters: ReactNode;
  result: Results;
  status?: ReactNode;
  actions?: ReactNode;
  page: number;
  onPageChange: Dispatch<SetStateAction<number>>;
  rows: ReactNode;
  preview: ReactNode;
  footer?: ReactNode;
};

/** 共通の問題選択画面。検索条件と選択の規則は呼び出し側で管理する。 */
export default function QuestionPicker({
  titleId,
  onDismiss,
  searchLabel,
  search,
  onSearchChange,
  filters,
  result,
  status,
  actions,
  page,
  onPageChange,
  rows,
  preview,
  footer,
  className,
  ...dialogProps
}: QuestionPickerProps) {
  return (
    <Dialog
      {...dialogProps}
      className={['mock-question-dialog', className].filter(Boolean).join(' ')}
      aria-labelledby={titleId}
    >
      <DialogHeader
        titleId={titleId}
        title="問題を選ぶ"
        closeLabel="問題選択を閉じる"
        onClose={onDismiss}
      />
      <label>
        {searchLabel}
        <SearchInput
          autoFocus
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
        />
      </label>
      <div className="mock-picker-filters">{filters}</div>
      {status}
      {result.hasCondition === false ? (
        <p>{result.hint}</p>
      ) : result.loading ? (
        <p role="status">問題を読み込んでいます…</p>
      ) : result.error ? (
        <p role="alert">
          {result.error}
          <Button type="button" onClick={result.retry}>
            再読み込み
          </Button>
        </p>
      ) : (
        <p>
          {result.count}件
          {result.retry && (
            <>
              {' '}
              <Button type="button" onClick={result.retry}>
                読み直す
              </Button>
            </>
          )}
        </p>
      )}
      {actions}
      <div className="mock-picker-window-columns">
        <div className="mock-picker-window-list">
          {rows}
          <div className="mock-heading-row">
            <Button
              type="button"
              disabled={page === 1}
              onClick={() => onPageChange((value) => value - 1)}
            >
              前へ
            </Button>
            <span>{page}ページ</span>
            <Button
              type="button"
              disabled={page * 20 >= result.count}
              onClick={() => onPageChange((value) => value + 1)}
            >
              次へ
            </Button>
          </div>
        </div>
        <div className="mock-picker-window-preview">{preview}</div>
      </div>
      {footer}
    </Dialog>
  );
}
