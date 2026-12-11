import PermanentDeleteButton from '../../components/PermanentDeleteButton';
import { useEffect, useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { Button, Field, Select } from '../../components/ui';
import {
  getAdminReports,
  notifyReportsChanged,
  type AdminReport,
} from '../../api/reports';
import { getQuestionsByIds } from '../../api/questionSearch';
import { resolveReport } from '../../api/questions';
import type { WorkspaceRecord } from '../../api/importWorkspace';
import {
  reportDisplay,
  reportMatchesRecord,
  reportStage,
} from './reportDisplay';
import { sourceTitle } from './mockExamSources';
import { formatNoticeDate } from '../../utils/announcementPeriod';

export default function A12ReportListPage(props: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onEditQuestion?: (report: AdminReport, record?: WorkspaceRecord) => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [records, setRecords] = useState<WorkspaceRecord[]>([]);
  const [error, setError] = useState('');
  const [recordError, setRecordError] = useState('');
  const [retry, setRetry] = useState(0);
  const [status, setStatus] = useState('open');
  const [stage, setStage] = useState('');
  const [notice, setNotice] = useState('');
  const [resolvingId, setResolvingId] = useState<number | null>(null);

  async function handleResolve(reportId: number) {
    if (
      !window.confirm(
        'この報告を対応済みにし、修正完了のお知らせを配信しますか？',
      )
    ) {
      return;
    }
    setResolvingId(reportId);
    setError('');
    try {
      await resolveReport(reportId);
      setReports((prev) =>
        prev
          ? prev.map((r) =>
              r.report_id === reportId ? { ...r, status: 'resolved' } : r,
            )
          : null,
      );
      setNotice(
        `報告 #${reportId} を対応済みにし、修正完了のお知らせを配信しました。`,
      );
    } catch {
      setError('対応完了の更新に失敗しました。もう一度お試しください。');
    } finally {
      setResolvingId(null);
    }
  }
  useEffect(() => {
    let active = true;
    getAdminReports()
      .then(async (items) => {
        if (!active) return;
        setReports(items);
        const first = [
          ...new Set(
            items
              .filter((item) => reportStage(item) === 'first')
              .map((item) => item.question_id),
          ),
        ];
        const second = [
          ...new Set(
            items
              .filter((item) => reportStage(item) === 'second')
              .map((item) => item.question_id),
          ),
        ];
        try {
          const found = await Promise.all([
            first.length ? getQuestionsByIds('1', first) : Promise.resolve([]),
            second.length
              ? getQuestionsByIds('2', second)
              : Promise.resolve([]),
          ]);
          if (active) setRecords(found.flat());
        } catch {
          if (active)
            setRecordError(
              '問題情報を取得できませんでした。報告は問題IDで表示しています。',
            );
        }
      })
      .catch(() => {
        if (active)
          setError('報告一覧を読み込めませんでした。再読み込みしてください。');
      });
    return () => {
      active = false;
    };
  }, [retry]);
  const visible = (reports ?? []).filter(
    (item) =>
      (!status || item.status === status) &&
      (!stage || reportStage(item) === stage),
  );
  return (
    <div className="home-page">
      <LearnerHeader activePage="admin" {...props} />
      <main className="home-content">
        <div className="admin-title-row">
          <h1 data-page-title tabIndex={-1}>
            修正報告一覧
          </h1>
          <Button
            type="button"
            variant="secondary"
            className="mypage-back"
            onClick={onAdmin}
          >
            管理者メニューへ
          </Button>
        </div>
        <section className="quiz-card">
          <Field as="div" className="dialog-field">
            対応状況
            <Select
              label="対応状況"
              aria-label="対応状況"
              value={status}
              onValueChange={setStatus}
            >
              <option value="open">未対応</option>
              <option value="resolved">対応済み</option>
              <option value="">すべて</option>
            </Select>
          </Field>
          <Field as="div" className="dialog-field">
            試験区分
            <Select
              label="試験区分"
              aria-label="試験区分"
              value={stage}
              onValueChange={setStage}
            >
              <option value="">すべて</option>
              <option value="first">1次試験</option>
              <option value="second">2次試験</option>
            </Select>
          </Field>
          <Button
            type="button"
            variant="secondary"
            className="mypage-back"
            onClick={() => {
              setReports(null);
              setRecords([]);
              setError('');
              setRecordError('');
              setRetry((value) => value + 1);
            }}
          >
            再読み込み
          </Button>
          {error && <p role="alert">{error}</p>}
          {recordError && <p role="alert">{recordError}</p>}
          {!reports && !error && <p role="status">報告を読み込み中です…</p>}
          {reports && <p role="status">{visible.length}件</p>}
        </section>
        {visible.map((report) => {
          const record = records.find((item) =>
            reportMatchesRecord(report, item),
          );
          const display = reportDisplay(report.content);
          return (
            <article className="quiz-card" key={report.report_id}>
              <h2>
                {record
                  ? sourceTitle(record)
                  : `${reportStage(report) === 'first' ? '1次' : '2次'}・問題ID ${report.question_id}`}
              </h2>
              <p>
                報告 #{report.report_id}・{formatNoticeDate(report.reported_at)}
                ・{report.status === 'resolved' ? '対応済み' : '未対応'}
              </p>
              {report.question_deleted && <p>対象問題は削除済みです。</p>}
              <p>
                {display.target} ／ {display.categories}
              </p>
              <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                {display.detail}
              </p>
              <div
                style={{
                  marginTop: '0.8rem',
                  display: 'flex',
                  gap: '0.5rem',
                  flexWrap: 'wrap',
                }}
              >
                <PermanentDeleteButton
                  kind="reports"
                  recordId={report.report_id}
                  disabled={resolvingId !== null}
                  onDeleted={() => {
                    notifyReportsChanged();
                    setReports(
                      (current) =>
                        current?.filter(
                          (item) => item.report_id !== report.report_id,
                        ) ?? null,
                    );
                    setNotice(`報告 #${report.report_id} を完全削除しました。`);
                  }}
                />
                {props.onEditQuestion && (
                  <Button
                    type="button"
                    variant="primary"
                    onClick={() => props.onEditQuestion?.(report, record)}
                  >
                    この問題を編集
                  </Button>
                )}
                {report.status === 'open' && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={resolvingId === report.report_id}
                    onClick={() => handleResolve(report.report_id)}
                  >
                    {resolvingId === report.report_id
                      ? '更新中…'
                      : '対応完了にする'}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
        {reports && !visible.length && <p>対象の報告はありません。</p>}
        {notice && (
          <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
        )}
      </main>
    </div>
  );
}
