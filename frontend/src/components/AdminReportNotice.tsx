import { useEffect, useRef, useState } from 'react';
import { getOpenReportCount, REPORTS_CHANGED_EVENT } from '../api/reports';
import { usePreviewAccess } from './PreviewAccessContext';
import { PAGE_PATHS } from '../navigation/routes';
import { navigateWithLeave } from '../navigation/usePageRoute';
import {
  createReportCountMonitor,
  OPEN_WORKSPACE_REPORTS_EVENT,
  type ReportCountState,
} from './adminReportMonitor';
import '../styles/admin-report-notice.css';

function openWorkspaceReports() {
  if (
    typeof window !== 'undefined' &&
    window.location?.pathname === PAGE_PATHS['question-add'] &&
    typeof window.dispatchEvent === 'function'
  ) {
    window.dispatchEvent(new CustomEvent(OPEN_WORKSPACE_REPORTS_EVENT));
    return;
  }
  navigateWithLeave(`${PAGE_PATHS['question-add']}?reports=open`);
}

export function ReportCountView({
  state,
  onRefresh,
  onOpen,
}: {
  state: ReportCountState;
  onRefresh: () => void;
  onOpen?: () => void;
}) {
  return (
    <div
      className={`admin-report-notice${state.phase !== 'error' && (state.count ?? 0) > 0 ? ' has-open-reports' : ''}`}
    >
      <p role="status" aria-live="polite" aria-atomic="true">
        <button
          type="button"
          className="admin-report-link"
          onClick={onOpen}
          title="問題追加・編集の報告一覧を開く"
        >
          {state.phase === 'error'
            ? '修正報告の件数を取得できませんでした。'
            : state.count === null
              ? '修正報告を確認中…'
              : `未対応の修正報告：${state.count}件${state.phase === 'loading' ? '（更新中）' : ''}`}
        </button>
      </p>
      <button
        type="button"
        className="admin-report-refresh"
        disabled={state.phase === 'loading'}
        onClick={onRefresh}
        aria-label="修正報告件数を再読み込み"
      >
        {state.phase === 'error' ? '再試行' : '更新'}
      </button>
    </div>
  );
}

function LiveReportCount() {
  const [state, setState] = useState<ReportCountState>({
    count: null,
    phase: 'loading',
  });
  const refresh = useRef(() => {});
  useEffect(() => {
    const monitor = createReportCountMonitor(getOpenReportCount, setState);
    const reload = () => void monitor.refresh();
    const reloadVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    refresh.current = reload;
    reload();
    const interval = window.setInterval(reloadVisible, 60000);
    window.addEventListener('focus', reloadVisible);
    window.addEventListener(REPORTS_CHANGED_EVENT, reload);
    document.addEventListener('visibilitychange', reloadVisible);
    return () => {
      monitor.stop();
      refresh.current = () => {};
      window.clearInterval(interval);
      window.removeEventListener('focus', reloadVisible);
      window.removeEventListener(REPORTS_CHANGED_EVENT, reload);
      document.removeEventListener('visibilitychange', reloadVisible);
    };
  }, []);
  return (
    <ReportCountView
      state={state}
      onRefresh={() => refresh.current()}
      onOpen={openWorkspaceReports}
    />
  );
}

export default function AdminReportNotice() {
  const { isAdmin, currentUser } = usePreviewAccess();
  if (!isAdmin || currentUser?.role !== 'admin') return null;
  return <LiveReportCount key={currentUser.id} />;
}
