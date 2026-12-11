import { useEffect, useRef, useState } from 'react';
import { getExamDates } from '../../api/examDates';
import {
  correctStudyPeriod,
  getLearnerStudyPeriods,
  getStudyPeriodChanges,
  type StudyPeriod,
  type StudyPeriodChange,
} from '../../api/studyPeriods';
import {
  changeLabel,
  changeValueLabel,
  periodLabel,
  periodRange,
} from '../../components/studyPeriodModel';
import { Button, Dialog, DialogHeader } from '../../components/ui';
import type { ExamDate } from './examDatesPreview';
import { dateTimeFormat } from '../../utils/datetime.ts';
import { formatExamDate } from '../../utils/datetime.ts';

const dateTime = dateTimeFormat;

/** 管理者が学習者の学習期間を見て、設定忘れや誤操作を直す（変更は記録に残る） */
export default function StudyPeriodEditor({
  userId,
  userName,
  onClose,
  onSaved,
}: {
  userId: number;
  userName: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [periods, setPeriods] = useState<StudyPeriod[] | null>(null);
  const [exams, setExams] = useState<ExamDate[]>([]);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([getLearnerStudyPeriods(userId), getExamDates()])
      .then(([value, examList]) => {
        if (!active) return;
        setPeriods(value.items);
        setExams(examList);
      })
      .catch(() => active && setError('学習期間を読み込めませんでした。'));
    return () => {
      active = false;
    };
  }, [userId, reload]);
  return (
    <Dialog
      ref={dialog}
      size="content"
      className="study-period-dialog"
      aria-labelledby="study-period-title"
      onClose={onClose}
    >
      <DialogHeader
        titleId="study-period-title"
        title={`${userName}さんの学習期間`}
        onClose={() => dialog.current?.close()}
      />
      <p className="chart-footnote">
        設定忘れや誤操作で違ってしまった期間を直せます。直した内容は「変更の記録」に残ります。続いている期間（学習中）の終了は、学習状況で学習中を外してください。
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !periods ? (
        <p role="status">読み込んでいます…</p>
      ) : periods.length === 0 ? (
        <p>学習期間はまだありません。</p>
      ) : (
        periods.map((period) => (
          <PeriodRow
            key={`${period.period_id}-${period.version}`}
            period={period}
            exams={exams}
            onSaved={() => {
              setReload((value) => value + 1);
              onSaved();
            }}
          />
        ))
      )}
    </Dialog>
  );
}

function PeriodRow({
  period,
  exams,
  onSaved,
}: {
  period: StudyPeriod;
  exams: ExamDate[];
  onSaved: () => void;
}) {
  const range = periodRange(period.started_at, period.ended_at);
  const [start, setStart] = useState(range.start);
  const [end, setEnd] = useState(range.end ?? '');
  const [examId, setExamId] = useState(
    period.exam_date_id ? String(period.exam_date_id) : '',
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [changes, setChanges] = useState<StudyPeriodChange[] | null>(null);
  const dirty =
    start !== range.start ||
    (range.end !== null && end !== range.end) ||
    examId !== (period.exam_date_id ? String(period.exam_date_id) : '');
  async function save() {
    setBusy(true);
    setMessage('');
    try {
      await correctStudyPeriod(period.period_id, {
        start_day: start,
        end_day: range.end === null ? null : end,
        exam_date_id: examId ? Number(examId) : null,
        version: period.version,
      });
      onSaved();
    } catch (reason) {
      setMessage(
        reason instanceof Error ? reason.message : '保存できませんでした。',
      );
      setBusy(false);
    }
  }
  return (
    <article className="study-period-row">
      <h3>
        {periodLabel(period.started_at, period.ended_at)}
        <small>
          （解答{period.answered}問
          {period.accuracy_rate !== null && `・正答率${period.accuracy_rate}%`}
          ）
        </small>
      </h3>
      <div className="study-period-fields">
        <label>
          開始日
          <input
            type="date"
            value={start}
            disabled={busy}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          終了日
          <input
            type="date"
            value={end}
            disabled={busy || range.end === null}
            title={
              range.end === null
                ? '学習中の期間です。終えるときは学習中を外してください。'
                : undefined
            }
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <label>
          受ける試験
          <select
            value={examId}
            disabled={busy}
            onChange={(event) => setExamId(event.target.value)}
          >
            <option value="">未定</option>
            {period.exam_date_id === null && period.exam_name && (
              <option value="" disabled>
                {period.exam_name}（削除された試験日）
              </option>
            )}
            {exams.map((exam) => (
              <option key={exam.id} value={String(exam.id)}>
                {exam.name}（{formatExamDate(exam.date)}）
              </option>
            ))}
          </select>
        </label>
        <Button
          variant="primary"
          type="button"
          disabled={busy || !dirty || !start}
          onClick={() => void save()}
        >
          {busy ? '保存しています…' : '直す'}
        </Button>
      </div>
      {message && <p role="alert">{message}</p>}
      <details
        onToggle={(event) => {
          if ((event.currentTarget as HTMLDetailsElement).open && !changes)
            getStudyPeriodChanges(period.period_id)
              .then((value) => setChanges(value.items))
              .catch(() => setChanges([]));
        }}
      >
        <summary>変更の記録</summary>
        {!changes ? (
          <p role="status">読み込んでいます…</p>
        ) : (
          <ul className="study-period-changes">
            {changes.map((change, index) => (
              <li key={index}>
                {dateTime.format(new Date(change.changed_at))}{' '}
                {change.changed_by_name ?? '（記録なし）'}：
                {changeLabel(change.field)}
                {change.old_value &&
                  `（${changeValueLabel(change.old_value)} → `}
                {change.old_value
                  ? `${change.new_value ? changeValueLabel(change.new_value) : 'なし'}）`
                  : change.new_value &&
                    `（${changeValueLabel(change.new_value)}）`}
              </li>
            ))}
          </ul>
        )}
      </details>
    </article>
  );
}
