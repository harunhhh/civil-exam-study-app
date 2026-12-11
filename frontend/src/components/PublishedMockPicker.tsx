import { useEffect, useState } from 'react';
import {
  getPublicMockExams,
  type PublicMockExam,
} from '../api/mockExamAttempts';
import { resultPartName } from '../api/mockExamResults';
import '../styles/published-mock-picker.css';
import { Field, Select } from './ui';
import { dateTimeFormat } from '../utils/datetime.ts';

function formatCreatedAt(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '不明';
  return dateTimeFormat.format(new Date(value));
}

export default function PublishedMockPicker({
  grade,
  live,
}: {
  grade: number;
  live: boolean;
}) {
  const [items, setItems] = useState<PublicMockExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [stage, setStage] = useState('all');
  const visibleItems = items.filter(
    (exam) => stage === 'all' || exam.exam_stage === stage,
  );
  useEffect(() => {
    if (!live) return;
    let active = true;
    getPublicMockExams(true)
      .then((data) => {
        if (active) {
          setItems(data.items.filter((exam) => Number(exam.grade) === grade));
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '模擬問題を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [grade, live, reload]);
  if (!live)
    return <p>公開された模擬問題は、ログイン後のホームから選べます。</p>;
  return (
    <div className="published-mock-picker">
      <p className="dialog-description">
        公開されている模擬問題を選んでください。個人採点で取り組みます。選択・穴埋めは自動採点し、記述は解答例と比べて振り返ります。
      </p>
      <Field as="div">
        試験区分
        <Select label="試験区分" value={stage} onValueChange={setStage}>
          <option value="all">すべて（1次・2次）</option>
          <option value="1">1次</option>
          <option value="2">2次</option>
        </Select>
      </Field>
      {loading && <p role="status">模擬問題を読み込み中…</p>}
      {error && (
        <p role="alert" className="dialog-notice">
          {error}
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              setReload((value) => value + 1);
            }}
          >
            再読み込み
          </button>
        </p>
      )}
      {!loading && !error && !visibleItems.length && (
        <p>
          現在、公開されている{grade}級{stage === 'all' ? '' : `${stage}次`}
          の模擬問題はありません。
        </p>
      )}
      {visibleItems.map((exam) => (
        <article key={exam.mock_exam_id} className="published-mock-card">
          <h3>{exam.title}</h3>
          <p>
            {exam.grade}級・{exam.exam_stage}次 ／ 個人採点
          </p>
          <p className="published-mock-created">
            作成日時：
            <time dateTime={exam.created_at}>
              {formatCreatedAt(exam.created_at)}
            </time>
          </p>
          <div className="published-mock-parts">
            {exam.sections.map((part) => (
              <div key={part.key} className="published-mock-part-actions">
                <a
                  className="dialog-primary"
                  href={`/mock-exam-practice?exam=${exam.mock_exam_id}&section=${part.key}&individual=1`}
                >
                  {resultPartName(part.key)}（{part.time_limit_minutes}分・
                  {part.question_count}問）を
                  {part.finished
                    ? '振り返る'
                    : part.attempt_id
                      ? '再開する'
                      : '始める'}
                </a>
                {part.finished && (
                  <a
                    className="dialog-secondary published-mock-retake"
                    href={`/mock-exam-practice?exam=${exam.mock_exam_id}&section=${part.key}&individual=1&retake=1`}
                  >
                    もう一度解く
                  </a>
                )}
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
