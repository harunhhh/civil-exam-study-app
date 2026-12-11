import { useEffect, useState } from 'react';
import { getOpenReports, type AdminReport } from '../api/reports';
import { reportDisplay, reportStage } from '../pages/admin/reportDisplay';
import { formatNoticeDate } from '../utils/announcementPeriod';
import { Button } from './ui';

export default function OpenReportList() {
  const [reports, setReports] = useState<AdminReport[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    getOpenReports()
      .then((data) => {
        if (active) {
          setReports(data);
          setError(false);
        }
      })
      .catch(() => {
        if (active) {
          setError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [retry]);

  return (
    <section className="open-report-pane" aria-label="問題修正の報告一覧">
      <div className="open-report-header">
        <h3 className="open-report-title">問題修正の報告</h3>
        <span className="open-report-badge">閲覧専用</span>
      </div>
      <p className="open-report-desc">
        ユーザの皆様から報告いただいた問題です。対応が完了するとこの一覧から消え、お知らせに修正完了が掲載されます。
      </p>

      {error ? (
        <div className="open-report-status">
          <p role="alert">報告を読み込めませんでした。</p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setReports(null);
              setError(false);
              setRetry((n) => n + 1);
            }}
          >
            再読み込み
          </Button>
        </div>
      ) : reports === null ? (
        <p role="status" className="open-report-status">
          読み込み中…
        </p>
      ) : reports.length === 0 ? (
        <p className="open-report-empty">
          現在、修正対応中の報告はありません。
        </p>
      ) : (
        <div className="open-report-list">
          {reports.map((report) => {
            const display = reportDisplay(report.content);
            const title =
              report.question_title ||
              `${reportStage(report) === 'first' ? '1次' : '2次'}・問題ID ${report.question_id}`;
            return (
              <article key={report.report_id} className="open-report-card">
                <div className="open-report-card-head">
                  <h4 className="open-report-card-title">{title}</h4>
                  <span className="open-report-date">
                    {formatNoticeDate(report.reported_at)}
                  </span>
                </div>
                <div className="open-report-targets">
                  <span className="open-report-target-label">
                    {display.target}
                  </span>
                  {display.categories && (
                    <span className="open-report-category">
                      {display.categories}
                    </span>
                  )}
                </div>
                <p className="open-report-detail">{display.detail}</p>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
