import HomePanelToggle from './HomePanelToggle';
import LinkedQuestionHomePanel from './LinkedQuestionHomePanel';
import { Field, Select } from './ui';
import { useEffect, useState } from 'react';
import {
  getMockParticipation,
  type MockParticipation,
} from '../api/mockExamResults';
import '../styles/mock-exam-results.css';
import '../styles/mock-question-grading.css';
import {
  getPublicMockExams,
  getReviewCount,
  getFeedbackDeliveries,
  type PublicMockExam,
} from '../api/mockExamAttempts';
import { dateTimeFormat } from '../utils/datetime.ts';
const partName = (key: string) =>
  key === 'morning' ? '午前の部' : key === 'afternoon' ? '午後の部' : '試験';
export default function MockExamHomePanel({
  isAdmin = false,
}: {
  isAdmin?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [exams, setExams] = useState<PublicMockExam[]>([]);
  const [count, setCount] = useState(0);
  const [deadlineFilter, setDeadlineFilter] = useState('active');
  const [feedback, setFeedback] = useState({ total: 0, unread_count: 0 });
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [participation, setParticipation] = useState<MockParticipation[]>([]);
  const [participationError, setParticipationError] = useState('');
  useEffect(() => {
    let active = true;
    function refresh() {
      if (document.hidden) return;
      if (isAdmin)
        void getMockParticipation()
          .then((data) => {
            if (active) {
              setParticipation(data.items);
              setParticipationError('');
            }
          })
          .catch(() => {
            if (active)
              setParticipationError('受験人数を取得できませんでした。');
          });
      Promise.all([
        getPublicMockExams(false, true, true),
        getReviewCount(),
        getFeedbackDeliveries(),
      ])
        .then(([data, notice, received]) => {
          if (active) {
            setExams(data.items);
            setCount(notice.pending_count);
            setFeedback(received);
            setError('');
          }
        })
        .catch(() => {
          if (active)
            setError('模擬試験・採点のお知らせを取得できませんでした。');
        });
    }
    refresh();
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [reload, isAdmin]);
  if (!isAdmin && !error && !exams.length && !count && !feedback.total)
    return null;
  const pendingDeliveries = exams.filter(
    (exam) =>
      exam.delivery_status !== 'expired' &&
      exam.sections.some((part) => !part.finished),
  ).length;
  return (
    <section className="quiz-card home-mock-exams">
      <h2>
        <HomePanelToggle
          expanded={expanded}
          controls="home-delivered-notices"
          onToggle={() => setExpanded((value) => !value)}
        >
          配信された問題と採点のお知らせ
          {pendingDeliveries > 0 && (
            <span className="home-panel-toggle-notice">
              配信 {pendingDeliveries}件
            </span>
          )}
          {feedback.unread_count > 0 && (
            <span className="home-panel-toggle-notice">
              未確認 {feedback.unread_count}件
            </span>
          )}
          {count > 0 && (
            <span className="home-panel-toggle-notice">採点待ち {count}件</span>
          )}
        </HomePanelToggle>
      </h2>
      {!expanded && error && (
        <p role="alert" className="mock-error">
          {error}
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            再読み込み
          </button>
        </p>
      )}
      {feedback.total > 0 && (
        <div className="mock-notice" role="status">
          <strong>
            {feedback.unread_count
              ? '採点のフィードバックが届きました。'
              : '受け取った採点結果'}
          </strong>
          <p>
            {feedback.unread_count
              ? `未確認の採点結果が${feedback.unread_count}件あります。`
              : 'これまでの正誤・採点コメントを確認できます。'}
          </p>
          <a
            className="mock-home-action mock-feedback-link"
            href="/mock-feedback"
          >
            フィードバックを確認する
            {feedback.unread_count > 0 && (
              <span
                className="mock-notification-badge"
                aria-label={`未確認${feedback.unread_count}件`}
              >
                {feedback.unread_count}
              </span>
            )}
          </a>
        </div>
      )}
      {count > 0 && (
        <div className="mock-notice" role="status">
          <strong>ペアの採点をしてください。</strong>
          <p>採点待ちの回答が{count}件あります。</p>
          <a className="mock-home-action" href="/peer-reviews">
            採点する回答を確認する
          </a>
        </div>
      )}
      <div id="home-delivered-notices" hidden={!expanded}>
        {participationError && (
          <p role="alert">
            {participationError}
            <button type="button" onClick={() => setReload((v) => v + 1)}>
              再読み込み
            </button>
          </p>
        )}
        {error && (
          <p role="alert">
            {error}
            <button type="button" onClick={() => setReload((v) => v + 1)}>
              再読み込み
            </button>
          </p>
        )}
        {!!exams.length && (
          <Field as="div" className="home-deadline-field">
            配信期限
            <Select
              label="配信期限"
              value={deadlineFilter}
              onValueChange={setDeadlineFilter}
            >
              <option value="active">期限内</option>
              <option value="expired">期限切れ</option>
              <option value="all">すべて</option>
            </Select>
          </Field>
        )}
        {!!exams.length &&
          !exams.some(
            (exam) =>
              deadlineFilter === 'all' ||
              (exam.delivery_status ?? 'active') === deadlineFilter,
          ) && <p>この条件の配信模試はありません。</p>}
        {exams
          .filter(
            (exam) =>
              deadlineFilter === 'all' ||
              (exam.delivery_status ?? 'active') === deadlineFilter,
          )
          .map((exam) => (
            <article className="mock-picker-row" key={exam.mock_exam_id}>
              <div>
                <h3>{exam.title}</h3>
                <p>
                  <span
                    className={`mock-result-status ${exam.delivery_status === 'expired' ? 'is-incorrect' : 'is-completed'}`}
                  >
                    {exam.delivery_status === 'expired' ? '期限切れ' : '期限内'}
                  </span>{' '}
                  配信期限：
                  {exam.delivery_expires_at
                    ? dateTimeFormat.format(new Date(exam.delivery_expires_at))
                    : '期限なし'}
                </p>
                <p>
                  {exam.grade}級・{exam.exam_stage}次試験
                  {isAdmin &&
                    ` ／ ${exam.grading_mode === 'individual' ? '個人採点' : 'ペア採点'}`}
                </p>
                {isAdmin &&
                  (() => {
                    const counts = participation.find(
                      (item) => item.mock_exam_id === exam.mock_exam_id,
                    );
                    return counts ? (
                      <div className="mock-participation">
                        <p>
                          対象（学習中）{' '}
                          <strong>{counts.studying_count}人</strong> ／ 受験完了{' '}
                          <strong>{counts.completed_count}人</strong>
                        </p>
                        <progress
                          value={counts.completed_count}
                          max={Math.max(1, counts.studying_count)}
                          aria-label={`${exam.title}の受験完了人数`}
                        />
                        {exam.sections.length > 1 && (
                          <small>すべての部を終了した人を数えています。</small>
                        )}
                        {exam.grading_mode !== 'individual' &&
                          counts.pairs &&
                          counts.pairs.length > 0 && (
                            <p className="mock-pair-summary">
                              <strong>ペア・採点担当：</strong>
                              {counts.pairs
                                .map(
                                  (p) =>
                                    `${p.examinee_name} → ${p.reviewer_name ?? '未設定'}`,
                                )
                                .join(' ／ ')}
                            </p>
                          )}
                        {counts.learner_scores &&
                          counts.learner_scores.length > 0 && (
                            <p className="mock-score-summary">
                              <strong>個人別正答率：</strong>
                              {counts.learner_scores
                                .map((s) =>
                                  s.accuracy_rate !== null
                                    ? `${s.name} ${s.accuracy_rate}%（${s.correct_items ?? 0}/${s.graded_items ?? 0}問）`
                                    : s.status === 'completed'
                                      ? `${s.name} 採点待ち`
                                      : s.status === 'in_progress'
                                        ? `${s.name} 受験中`
                                        : `${s.name} 未受験`,
                                )
                                .join(' ／ ')}
                            </p>
                          )}
                      </div>
                    ) : null;
                  })()}
              </div>
              <div className="mock-row-actions">
                {isAdmin && (
                  <>
                    <a
                      className="mock-home-action mock-result-link"
                      href={`/admin/mock-exam-results?exam=${exam.mock_exam_id}`}
                    >
                      結果・個人成績を確認する
                    </a>
                    {exam.grading_mode !== 'individual' && (
                      <a
                        className="mock-home-action"
                        href="/admin/announcements"
                      >
                        ペア・配信設定を確認する
                      </a>
                    )}
                  </>
                )}
                {exam.sections.map((part) =>
                  exam.delivery_status === 'expired' && !part.finished ? (
                    <span
                      className="mock-home-action mock-expired-disabled"
                      key={part.key}
                    >
                      {partName(part.key)}：期限切れ
                    </span>
                  ) : (
                    <a
                      className="mock-home-action"
                      key={part.key}
                      href={`/mock-exam-practice?exam=${exam.mock_exam_id}&section=${part.key}${part.finished && part.attempt_id ? `&attempt=${part.attempt_id}` : ''}`}
                    >
                      「{exam.title}」
                      {part.key === 'main' ? '' : `・${partName(part.key)}`}
                      {part.finished
                        ? 'の解答を確認する'
                        : part.attempt_id
                          ? 'を再開する'
                          : 'を受験する'}
                    </a>
                  ),
                )}
              </div>
            </article>
          ))}
        {isAdmin && <LinkedQuestionHomePanel />}
      </div>
    </section>
  );
}
