import {
  AutoTextarea,
  Button,
  Dialog,
  DialogHeader,
  EmptyState,
  Field,
  Input,
  Select,
} from '../../components/ui';
import MockGradingAttemptDates from './MockGradingAttemptDates';
import { useEffect, useRef, useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import {
  getLearnerMockResults,
  sendQuestionFeedback,
  resultPartName,
  type LearnerMockResults,
  type QuestionFeedbackInput,
} from '../../api/mockExamResults';
import '../../styles/mock-exam-settings.css';
import '../../styles/mock-feedback.css';
import '../../styles/mock-question-grading.css';
import {
  collectGradingQuestions,
  filterGradingQuestions,
  gradingQuestionName,
  gradingSourceName,
  gradingState,
  answerHeading,
  referenceText,
  answerGrade,
  sourceStatus,
  feedbackBatch,
  judgmentValue,
  type GradingSource,
  type GradingQuestion as Question,
} from './mockGradingView';

type Unit = LearnerMockResults['sections'][number]['units'][number];
type Draft = {
  base: Question;
  comment: string;
  grades: Record<string, boolean>;
};
const keyOf = (question: Question) =>
  `${question.attemptId}:${question.unit.unit_index}`;
const gradeKey = (grade: Unit['grading_items'][number]) =>
  `${grade.kind}:${grade.answer_log_id ?? grade.experience_answer_id}`;
const questionText = (text: string) =>
  text.replace(/\{\{([^}]+)\}\}/g, '（$1）');

export default function MockExamGradingPage({
  examId,
  learnerId,
  ...props
}: {
  examId: number;
  learnerId: number;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { currentUser } = usePreviewAccess();
  const [data, setData] = useState<LearnerMockResults | null>(null);
  const [selected, setSelected] = useState(0);
  const [requestedSource, setRequestedSource] = useState<GradingSource | null>(
    null,
  );
  const [part, setPart] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [review, setReview] = useState<{
    questions: Question[];
    items: QuestionFeedbackInput[];
    pending: number[];
    source: GradingSource;
    part: string;
  } | null>(null);
  const reviewDialog = useRef<HTMLDialogElement>(null);
  const working = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const allQuestions = collectGradingQuestions(data);
  const source =
    requestedSource ??
    (allQuestions.some((question) => !question.personal)
      ? 'assigned'
      : 'personal');
  const sourceQuestions = filterGradingQuestions(allQuestions, source);
  const parts = [...new Set(sourceQuestions.map((question) => question.part))];
  const currentPart = parts.includes(part) ? part : '';
  const questions = filterGradingQuestions(allQuestions, source, currentPart);
  const activeIndex = Math.min(selected, questions.length - 1);
  const active = questions[activeIndex];
  const draft = active ? drafts[keyOf(active)] : undefined;
  const dirty = Object.keys(drafts).length > 0;
  const visibleDrafts = questions.filter(
    (question) => drafts[keyOf(question)],
  ).length;
  const canWrite = currentUser?.role === 'admin';
  useEffect(() => {
    let alive = true;
    getLearnerMockResults(examId, learnerId)
      .then((value) => {
        if (alive) {
          setData(value);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (alive)
          setError(
            reason instanceof Error
              ? reason.message
              : '提出済みの解答を取得できませんでした。',
          );
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [examId, learnerId, reload]);
  useEffect(() => {
    if (!dirty && !busy) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty, busy]);
  function leave(action: () => void) {
    if (working.current) return;
    if (
      dirty &&
      !window.confirm(
        '未送信の採点・フィードバックがあります。送信せずに移動しますか？',
      )
    )
      return;
    action();
  }
  useHistoryLeave(leave);
  function choose(index: number) {
    setSelected(index);
    requestAnimationFrame(() => {
      heading.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      heading.current?.focus({ preventScroll: true });
    });
  }
  function renderJudgment(grade: Unit['grading_items'][number]) {
    if (!active) return null;
    return (
      <fieldset
        className="mock-review-judgment"
        key={gradeKey(grade)}
        disabled={busy || loading || !canWrite}
      >
        <legend>
          {grade.kind === 'experience'
            ? '経験記述全体の判定'
            : `${answerHeading(grade.label)}の判定`}
        </legend>
        {[true, false].map((value) => (
          <label key={String(value)}>
            <Input
              type="radio"
              name={`${keyOf(active)}:${gradeKey(grade)}`}
              checked={judgmentValue(grade, draft) === value}
              onChange={() =>
                change(active, { grade: { key: gradeKey(grade), value } })
              }
            />
            {value ? '正解' : '不正解'}
          </label>
        ))}
      </fieldset>
    );
  }
  function change(
    question: Question,
    values: { comment?: string; grade?: { key: string; value: boolean } },
  ) {
    setNotice('');
    setDrafts((current) => {
      const key = keyOf(question);
      const original = current[key] ?? {
        base: question,
        comment: question.unit.feedback?.comment ?? '',
        grades: {},
      };
      const next = {
        ...original,
        comment: values.comment ?? original.comment,
        grades: values.grade
          ? { ...original.grades, [values.grade.key]: values.grade.value }
          : original.grades,
      };
      return { ...current, [key]: next };
    });
  }
  function prepareReview() {
    if (working.current || loading || !canWrite || !questions.length) return;
    setError('');
    setReview({
      questions,
      ...feedbackBatch(questions, drafts, examId),
      source,
      part: currentPart,
    });
    requestAnimationFrame(() => {
      if (!reviewDialog.current?.open) reviewDialog.current?.showModal();
    });
  }
  function returnToQuestion(index: number) {
    reviewDialog.current?.close();
    choose(index);
  }
  async function send() {
    if (working.current || !review || review.pending.length || !canWrite)
      return;
    const items = review.items;
    working.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await sendQuestionFeedback(examId, learnerId, items);
      const sentKeys = new Set(review.questions.map(keyOf));
      setDrafts((current) =>
        Object.fromEntries(
          Object.entries(current).filter(([key]) => !sentKeys.has(key)),
        ),
      );
      setNotice(
        result.updated_count
          ? `${result.sent_count}問の採点結果を送信しました。受験者のホームに通知されます。`
          : '変更はありません。送信済みの結果を表示しています。',
      );
      reviewDialog.current?.close();
      setLoading(true);
      setReload((value) => value + 1);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '送信できませんでした。入力は保持しています。',
      );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="home"
        onHome={() => leave(props.onHome)}
        onMyPage={() => leave(props.onMyPage)}
        onExit={() => leave(props.onExit)}
      />
      <main className="home-content mock-settings mock-question-grading">
        <div className="admin-title-row mock-grading-header">
          <div>
            <h1 data-page-title tabIndex={-1}>
              模擬問題の採点
            </h1>
            <p className="mock-grading-context">
              <strong>{data?.mock_exam_title ?? '模擬問題'}</strong> ／{' '}
              {data?.name ?? '受験者'}さん
            </p>
          </div>
          <div className="mock-grading-header-actions">
            <Button
              type="button"
              disabled={busy || loading}
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              最新を読み直す
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                leave(() =>
                  window.location.assign(
                    `/admin/mock-exam-results?exam=${examId}`,
                  ),
                )
              }
            >
              受験状況へ戻る
            </Button>
          </div>
        </div>
        <p className="chart-footnote">
          解答と参考を確認し、最後にまとめて送信します。フィードバックは任意です。
        </p>
        {!!allQuestions.length && (
          <div className="mock-grading-toolbar">
            <div
              className="mock-grading-sources"
              role="group"
              aria-label="採点する受験区分"
            >
              {(['assigned', 'personal'] as const).map((value) => (
                <Button
                  key={value}
                  type="button"
                  aria-pressed={source === value}
                  disabled={busy || loading}
                  onClick={() => {
                    setRequestedSource(value);
                    setPart('');
                    setSelected(0);
                    setNotice('');
                  }}
                >
                  <strong>{gradingSourceName(value)}</strong>
                  <small>{sourceStatus(data, value)}</small>
                </Button>
              ))}
            </div>
            {parts.length > 1 && (
              <Field as="div" className="mock-home-deadline-filter">
                試験の部
                <Select
                  label="試験の部"
                  value={currentPart}
                  disabled={busy || loading}
                  onValueChange={(value) => {
                    setPart(value);
                    setSelected(0);
                    setNotice('');
                  }}
                >
                  <option value="">すべての部</option>
                  {parts.map((key) => (
                    <option key={key} value={key}>
                      {resultPartName(key)}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
          </div>
        )}
        {!!questions.length && (
          <MockGradingAttemptDates questions={questions} />
        )}
        {data?.sections
          .filter((s) => s.score_summary)
          .map((s) => (
            <div key={s.attempt_id} className="mock-score-card">
              <span className="mock-score-label">
                {s.purpose === 'personal' ? '個人採点・' : ''}
                {resultPartName(s.key)} 総合得点：
              </span>
              <strong className="mock-score-value">
                {s.score_summary!.score} / {s.score_summary!.max_score}点
              </strong>
              <span className="mock-score-percent">
                （正答率: {s.score_summary!.percentage}%、正解:{' '}
                {s.score_summary!.correct_items}/{s.score_summary!.total_items}
                問）
              </span>
            </div>
          ))}
        {!canWrite && (
          <p className="mock-notice">
            管理者としてログインすると、採点・フィードバックを入力できます。
          </p>
        )}
        {error && (
          <p role="alert" className="mock-error">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="mock-notice">
            {notice}
          </p>
        )}
        {loading && <p role="status">解答を読み込み中…</p>}
        {!loading && !questions.length && (
          <EmptyState>この区分に提出済みの解答はありません。</EmptyState>
        )}
        {!!questions.length && (
          <div className="mock-grading-workspace">
            <aside className="quiz-card mock-grading-slots">
              <h2>
                問題一覧 <small>{questions.length}問</small>
              </h2>
              <p className="chart-footnote">
                未採点{' '}
                {
                  questions.filter(
                    (question) =>
                      gradingState(question, drafts[keyOf(question)]) ===
                      '未採点',
                  ).length
                }
                問
              </p>
              <nav aria-label="採点する問題番号">
                {questions.map((question, index) => (
                  <Button
                    type="button"
                    key={keyOf(question)}
                    disabled={busy}
                    aria-current={activeIndex === index ? 'true' : undefined}
                    onClick={() => choose(index)}
                  >
                    <strong>{gradingQuestionName(question)}</strong>
                    {parts.length > 1 && (
                      <small>{resultPartName(question.part)}</small>
                    )}
                    <small
                      className={`mock-grading-state ${gradingState(question, drafts[keyOf(question)]) === '未採点' ? 'is-pending' : ''}`}
                    >
                      {gradingState(question, drafts[keyOf(question)])}
                    </small>
                  </Button>
                ))}
              </nav>
            </aside>
            {active && (
              <section className="quiz-card mock-grading-content">
                <h2 ref={heading} tabIndex={-1}>
                  {gradingQuestionName(active)}
                </h2>
                <p className="chart-footnote">
                  {gradingSourceName(source)}・{resultPartName(active.part)} ／
                  元の問題：{active.unit.title}
                </p>
                <MockGradingAttemptDates questions={[active]} />
                <p className="quiz-question-text">
                  {questionText(active.unit.text)}
                </p>
                {active.unit.sub_questions.map((sub) => (
                  <p className="quiz-question-text" key={sub.number}>
                    小問{sub.number}：{questionText(sub.text)}
                  </p>
                ))}
                {active.unit.images.map((image, index) => (
                  <img
                    key={index}
                    className="mock-review-figure"
                    src={image.url}
                    alt={image.label ?? '問題の図'}
                  />
                ))}
                <div className="mock-review-columns">
                  <section>
                    <h3>受験者の解答・判定</h3>
                    {active.unit.answers.map((answer, index) => {
                      const grade = answerGrade(active.unit, index);
                      const overall = active.unit.grading_items.some(
                        (item) => item.kind === 'experience',
                      );
                      const correct = grade
                        ? judgmentValue(grade, draft)
                        : answer.is_correct;
                      return (
                        <div className="mock-grading-answer" key={index}>
                          <h4>{answerHeading(answer.label)}</h4>
                          <p className="quiz-question-text mock-learner-answer">
                            {answer.answer || '（無回答）'}
                          </p>
                          {!overall && (
                            <p
                              className={`mock-feedback-result ${correct === null ? '' : correct ? 'is-correct' : 'is-incorrect'}`}
                            >
                              {correct === null
                                ? '未判定'
                                : correct
                                  ? '正解'
                                  : '不正解'}
                              {!grade && correct !== null && (
                                <small>（採点済み）</small>
                              )}
                            </p>
                          )}
                          {grade && renderJudgment(grade)}
                          {answer.comment && (
                            <p className="chart-footnote">
                              これまでのコメント：{answer.comment}
                            </p>
                          )}
                        </div>
                      );
                    })}
                    {active.unit.grading_items
                      .filter(
                        (grade) =>
                          !active.unit.answers.some(
                            (_, index) =>
                              answerGrade(active.unit, index) === grade,
                          ),
                      )
                      .map((grade) => (
                        <div key={gradeKey(grade)}>
                          {grade.kind === 'experience' && (
                            <p className="chart-footnote">
                              工事概要・設問を含む、この経験記述全体を判定します。
                            </p>
                          )}
                          {renderJudgment(grade)}
                        </div>
                      ))}
                    {!active.unit.grading_items.length && (
                      <p className="chart-footnote">
                        {active.personal
                          ? '個人学習の記述は正誤の判定対象外です。解答を確認し、必要に応じてフィードバックしてください。'
                          : '採点済みの判定を表示しています。必要に応じてフィードバックしてください。'}
                      </p>
                    )}
                  </section>
                  <section>
                    <h3>模範解答・採点の参考</h3>
                    <p className="quiz-question-text">
                      {referenceText(
                        active.unit.model_answer ||
                          '設問の指示・ヒントと照合してください。',
                      )}
                    </p>
                  </section>
                </div>
                <label className="mock-grading-feedback">
                  {gradingQuestionName(active)}
                  へのフィードバック（任意・500文字まで・現在
                  {
                    (draft?.comment ?? active.unit.feedback?.comment ?? '')
                      .length
                  }
                  文字）
                  <AutoTextarea
                    rows={3}
                    disabled={busy || loading || !canWrite}
                    maxLength={500}
                    value={
                      draft?.comment ?? active.unit.feedback?.comment ?? ''
                    }
                    onChange={(event) =>
                      change(active, { comment: event.target.value })
                    }
                  />
                </label>
                {draft && (
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setDrafts((current) => {
                        const copy = { ...current };
                        delete copy[keyOf(active)];
                        return copy;
                      })
                    }
                  >
                    この問題の入力を取り消す
                  </Button>
                )}
                <div className="mock-heading-row">
                  <Button
                    type="button"
                    disabled={activeIndex === 0 || busy}
                    onClick={() => choose(activeIndex - 1)}
                  >
                    前の問題
                  </Button>
                  <span>
                    {activeIndex + 1} / {questions.length}
                  </span>
                  {activeIndex + 1 < questions.length ? (
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => choose(activeIndex + 1)}
                    >
                      次の問題
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      type="button"
                      className="mock-primary"
                      disabled={busy || loading || !canWrite}
                      onClick={prepareReview}
                    >
                      採点結果を確認する
                    </Button>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
        {!!questions.length && (
          <div className="quiz-card mock-batch-footer mock-grading-submit">
            <p>
              {gradingSourceName(source)}：表示中 {questions.length}問 ／
              未送信の入力 {visibleDrafts}問
              {Object.keys(drafts).length > visibleDrafts &&
                `（別の区分・部に未送信 ${Object.keys(drafts).length - visibleDrafts}問）`}
            </p>
            <Button
              variant="primary"
              type="button"
              className="mock-primary"
              disabled={
                busy ||
                loading ||
                !canWrite ||
                (!visibleDrafts &&
                  questions.every((question) => question.unit.feedback))
              }
              onClick={prepareReview}
            >
              採点結果を確認する
            </Button>
          </div>
        )}
        <Dialog
          ref={reviewDialog}
          className="learning-dialog mock-grading-review-dialog"
          aria-labelledby="mock-grading-review-title"
          onClose={() => setReview(null)}
          onCancel={(event) => {
            if (working.current) event.preventDefault();
          }}
        >
          {review && (
            <>
              <DialogHeader
                titleId="mock-grading-review-title"
                title="送信前の確認"
                closeLabel="編集へ戻る"
                onClose={() => {
                  if (!working.current) reviewDialog.current?.close();
                }}
              />
              <p>
                <strong>{data?.mock_exam_title}</strong> ／ {data?.name}さんへ
              </p>
              <p>
                {gradingSourceName(review.source)}
                {review.part
                  ? `・${resultPartName(review.part)}`
                  : '・すべての部'}
                の{review.questions.length}問をまとめて送信します。
              </p>
              <MockGradingAttemptDates questions={review.questions} />
              {error && (
                <p className="mock-error" role="alert">
                  {error}
                </p>
              )}
              {review.pending.length > 0 ? (
                <div className="mock-notice" role="status">
                  <p>
                    未採点の問題が{review.pending.length}
                    問あります。判定を選んでから送信してください。フィードバックは空欄でも送信できます。
                  </p>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={() => returnToQuestion(review.pending[0])}
                  >
                    未採点の問題へ戻る
                  </Button>
                </div>
              ) : (
                <p className="mock-notice">
                  送信に必要な判定はそろっています。
                </p>
              )}
              <ol className="mock-grading-review-list">
                {review.questions.map((question, index) => (
                  <li key={keyOf(question)}>
                    <div className="mock-heading-row">
                      <strong>
                        {parts.length > 1
                          ? `${resultPartName(question.part)}・`
                          : ''}
                        {gradingQuestionName(question)}
                      </strong>
                      <span>
                        {review.pending.includes(index)
                          ? '未採点'
                          : question.unit.grading_items.length
                            ? '判定済み'
                            : '判定の入力不要'}
                      </span>
                    </div>
                    {!!review.items[index].grades.length && (
                      <p>
                        正解{' '}
                        {
                          review.items[index].grades.filter(
                            (grade) => grade.is_correct,
                          ).length
                        }
                        件 ／ 不正解{' '}
                        {
                          review.items[index].grades.filter(
                            (grade) => !grade.is_correct,
                          ).length
                        }
                        件
                      </p>
                    )}
                    <p className="quiz-question-text">
                      {review.items[index].comment ||
                        'フィードバック：入力なし'}
                    </p>
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => returnToQuestion(index)}
                    >
                      この問題を見直す
                    </Button>
                  </li>
                ))}
              </ol>
              <div className="mock-heading-row">
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => reviewDialog.current?.close()}
                >
                  編集へ戻る
                </Button>
                <Button
                  variant="primary"
                  type="button"
                  className="mock-primary"
                  disabled={busy || !canWrite || review.pending.length > 0}
                  onClick={() => void send()}
                >
                  {busy
                    ? '送信中…'
                    : `${review.questions.length}問をまとめて送信する`}
                </Button>
              </div>
            </>
          )}
        </Dialog>
      </main>
    </div>
  );
}
