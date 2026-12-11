import ExperiencePaper from '../../components/ExperiencePaper';
import QuizAnswerField from '../../components/QuizAnswerField';
import SharedChoiceAnswer from '../../components/SharedChoiceAnswer';
import FigureList from '../../components/FigureList';
import { ApiError } from '../../api/client';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  startMockAttempt,
  getMockAttempt,
  saveMockAttempt,
  submitMockSelfAssessment,
  requestPersonalMockReview,
  type MockAttempt,
} from '../../api/mockExamAttempts';
import LearnerHeader from '../../components/LearnerHeader';
import AnswerAlternatives from '../../components/AnswerAlternatives';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import '../../styles/mock-exam-settings.css';
import { AutoTextarea, Button } from '../../components/ui';
import { REVIEW_REQUEST } from '../../components/reviewWords';
import { dateTimeFormat } from '../../utils/datetime.ts';
import { sharesWordBank } from './sharedWordBank';

const requestDateTime = dateTimeFormat;

const renderQuestionText = (text: string) =>
  text.split(/(\{\{[^}]+\}\})/g).map((part, i) =>
    part.startsWith('{{') ? (
      <strong className="quiz-blank" key={i}>
        （{part.slice(2, -2)}）
      </strong>
    ) : (
      part
    ),
  );

export default function MockExamPracticePage({
  examId,
  sectionKey,
  individual = false,
  attemptId,
  retake: initialRetake = false,
  randomize: initialRandomize = false,
  ...navigation
}: {
  examId: number;
  sectionKey: string;
  individual?: boolean;
  attemptId?: string;
  retake?: boolean;
  randomize?: boolean;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const [attempt, setAttempt] = useState<MockAttempt | null>(null);
  const attemptRef = useRef<MockAttempt | null>(null);
  const [answers, setAnswers] = useState<MockAttempt['answers']>({});
  const answersRef = useRef<MockAttempt['answers']>({});
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingSelf, setSavingSelf] = useState(false);
  const working = useRef(false);
  const saveConflict = useRef(false);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  const [now, setNow] = useState(() => Date.now());
  const [reload, setReload] = useState(0);
  const mounted = useRef(true);

  // URLパラメータの retake=1 / randomize=1 も判定
  const isRetakeRequested = useRef(
    initialRetake ||
      (typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('retake') === '1'),
  );
  const isRandomizeRequested = useRef(
    initialRandomize ||
      (typeof window !== 'undefined' &&
        new URLSearchParams(window.location.search).get('randomize') === '1'),
  );
  // 開発サーバ（StrictMode）では、下の読み込みが「実行→片付け→実行」と2回動く。
  // 受験の開始（特に解き直し）を2回送ると2回目が409になるため、
  // 同じ条件の送信が終わるまでは、1回目の結果を使い回す。
  const pendingLoad = useRef<{
    key: string;
    request: Promise<MockAttempt>;
  } | null>(null);

  function apply(value: MockAttempt) {
    saveConflict.current = false;
    attemptRef.current = value;
    setAttempt(value);
    answersRef.current = value.answers;
    setAnswers(value.answers);
    dirtyRef.current = false;
    setDirty(false);
  }
  useEffect(() => {
    let active = true;
    mounted.current = true;
    const shouldRetake = isRetakeRequested.current;
    const shouldRandomize = isRandomizeRequested.current;
    const key = JSON.stringify([
      examId,
      sectionKey,
      individual,
      attemptId ?? null,
      shouldRetake,
      shouldRandomize,
      reload,
    ]);
    let request =
      pendingLoad.current?.key === key
        ? pendingLoad.current.request
        : undefined;
    if (!request) {
      const started =
        attemptId && !shouldRetake
          ? getMockAttempt(attemptId)
          : startMockAttempt(
              examId,
              sectionKey,
              individual,
              shouldRetake,
              shouldRandomize,
            );
      pendingLoad.current = { key, request: started };
      const clear = () => {
        if (pendingLoad.current?.request === started)
          pendingLoad.current = null;
      };
      started.then(clear, clear);
      request = started;
    }
    request
      .then((value) => {
        if (!active) return;
        isRetakeRequested.current = false; // 初回確定後にクリア
        if (shouldRetake && typeof window !== 'undefined') {
          const url = new URL(window.location.href);
          if (
            url.searchParams.has('retake') ||
            url.searchParams.has('attempt')
          ) {
            url.searchParams.delete('retake');
            url.searchParams.delete('attempt');
            window.history.replaceState(
              window.history.state,
              '',
              url.pathname + url.search + url.hash,
            );
          }
        }
        apply(value);
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '受験を開始できませんでした。',
          );
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [examId, sectionKey, individual, attemptId, reload]);

  async function handleReviewRequest() {
    const current = attemptRef.current;
    if (
      !current ||
      working.current ||
      savingSelf ||
      busy ||
      !window.confirm(
        REVIEW_REQUEST.confirm(
          '記述・経験記述の解答',
          'このあと解き直しても、採点されるのはこの時点の解答です。',
        ),
      )
    )
      return;
    working.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await requestPersonalMockReview(current);
      if (mounted.current) apply(updated);
    } catch (reason) {
      if (mounted.current)
        setError(
          reason instanceof Error ? reason.message : REVIEW_REQUEST.failed,
        );
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  async function handleRetake() {
    if (
      !window.confirm(
        '前回の回答結果をリセットし、最初からもう一度解き直しますか？',
      )
    )
      return;
    setBusy(true);
    setError('');
    try {
      const isRandom = Boolean(
        attempt?.title?.includes('（ランダム出題）') ||
        isRandomizeRequested.current,
      );
      const restarted = await startMockAttempt(
        examId,
        sectionKey,
        individual || attempt?.grading_mode === 'individual',
        true,
        isRandom,
      );
      if (typeof window !== 'undefined') {
        const url = new URL(window.location.href);
        if (url.searchParams.has('attempt') || url.searchParams.has('retake')) {
          url.searchParams.delete('attempt');
          url.searchParams.delete('retake');
          window.history.replaceState(
            window.history.state,
            '',
            url.pathname + url.search + url.hash,
          );
        }
      }
      apply(restarted);
      setIndex(0);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '再受験の開始に失敗しました。',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleSelfAssessment(
    unitIndex: number,
    blankId: number,
    isCorrect: boolean,
  ) {
    const current = attemptRef.current;
    if (!current || savingSelf) return;
    setSavingSelf(true);
    try {
      const updated = await submitMockSelfAssessment(
        current.attempt_id,
        unitIndex,
        blankId,
        isCorrect,
      );
      apply(updated);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '自己採点の保存に失敗しました。',
      );
    } finally {
      setSavingSelf(false);
    }
  }
  const persist = useCallback(async (finish = false) => {
    const current = attemptRef.current;
    if (
      !current ||
      working.current ||
      current.finished_at ||
      saveConflict.current
    )
      return;
    working.current = true;
    setSaving(true);
    setBusy(finish);
    setError('');
    try {
      const submitted = answersRef.current;
      const value = await saveMockAttempt(current, submitted, finish);
      if (mounted.current) {
        if (value.finished_at || answersRef.current === submitted) apply(value);
        else {
          attemptRef.current = value;
          setAttempt(value);
        }
      }
    } catch (reason) {
      if (reason instanceof ApiError && reason.status === 409)
        saveConflict.current = true;
      if (mounted.current)
        setError(
          reason instanceof Error
            ? reason.message
            : '回答を保存できませんでした。入力は保持しています。',
        );
    } finally {
      working.current = false;
      if (mounted.current) {
        setBusy(false);
        setSaving(false);
      }
    }
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      const current = attemptRef.current;
      if (
        current &&
        !current.finished_at &&
        Date.now() >= Date.parse(current.expires_at)
      )
        void persist(true);
      else if (dirtyRef.current && !working.current) void persist();
    }, 1000);
    return () => window.clearInterval(timer);
  }, [persist]);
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
      dirtyRef.current &&
      !window.confirm(
        '未保存の回答があります。保存せず移動しますか？試験時間は進みます。',
      )
    )
      return;
    action();
  }
  useHistoryLeave(leave);
  function input(field: string, value: string) {
    const next = {
      ...answersRef.current,
      [String(index)]: { ...answersRef.current[String(index)], [field]: value },
    };
    answersRef.current = next;
    setAnswers(next);
    dirtyRef.current = true;
    setDirty(true);
  }
  const unit = attempt?.units[index];
  const remaining = attempt
    ? Math.max(0, Math.ceil((Date.parse(attempt.expires_at) - now) / 1000))
    : 0;
  const finished = Boolean(attempt?.finished_at);
  const answerDisabled = busy || finished || remaining === 0;
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="quiz"
        onHome={() => leave(navigation.onHome)}
        onMyPage={() => leave(navigation.onMyPage)}
        onExit={() => leave(navigation.onExit)}
      />
      <main className="home-content mock-settings">
        <div className="mock-practice-sticky-bar">
          <h1 data-page-title tabIndex={-1} className="mock-practice-title">
            {attempt?.title ?? '模擬試験'}
          </h1>
          {/* 読み込み中は残り時間が分からないので出さない（0分00秒・「まもなく終了」と誤って出さない） */}
          {attempt && (
            <div
              className={`mock-practice-timer ${finished ? 'is-finished' : remaining <= 300 ? 'is-danger' : remaining <= 600 ? 'is-warning' : ''}`}
              role="timer"
              aria-live="polite"
            >
              <span className="mock-practice-timer-icon" aria-hidden="true">
                ⏱
              </span>
              <span className="mock-practice-timer-label">残り時間:</span>
              <strong className="mock-practice-timer-digits">
                {finished
                  ? '受験終了'
                  : `${Math.floor(remaining / 60)}分${String(remaining % 60).padStart(2, '0')}秒`}
              </strong>
              {remaining <= 300 && !finished && (
                <span className="mock-practice-timer-alert">まもなく終了</span>
              )}
            </div>
          )}
        </div>
        {error && (
          <p className="mock-error" role="alert">
            {error}
            <Button
              type="button"
              disabled={saving}
              onClick={() => {
                if (
                  !dirty ||
                  window.confirm('未保存の入力を破棄して再読み込みしますか？')
                ) {
                  setError('');
                  setReload((v) => v + 1);
                }
              }}
            >
              再読み込み
            </Button>
          </p>
        )}
        {!attempt && !error && <p role="status">試験を読み込み中…</p>}
        {finished && attempt && (
          <section className="quiz-card mock-score-card" aria-label="総合結果">
            <div className="mock-score-header">
              <h2>総合結果</h2>
              {attempt.grading_mode === 'individual' && (
                <Button
                  type="button"
                  variant="secondary"
                  className="mock-retake-btn"
                  disabled={busy}
                  onClick={handleRetake}
                >
                  最初から解き直す
                </Button>
              )}
            </div>
            {attempt.grading_mode === 'individual' &&
              (attempt.review_request_available || attempt.grading_request) && (
                <div className="mock-notice">
                  {attempt.grading_request ? (
                    <>
                      <p role="status">{REVIEW_REQUEST.done}</p>
                      <p>
                        採点依頼日時：
                        {requestDateTime.format(
                          new Date(attempt.grading_request.requested_at),
                        )}
                      </p>
                    </>
                  ) : (
                    <>
                      <p>
                        記述・経験記述の解答を管理者へ送れます。自己採点や解き直しとは別に、送信した時点の内容を採点します。
                      </p>
                      <Button
                        disabled={busy || savingSelf}
                        onClick={() => void handleReviewRequest()}
                      >
                        {REVIEW_REQUEST.button}
                      </Button>
                    </>
                  )}
                </div>
              )}
            {attempt.score_summary ? (
              <div className="mock-score-content">
                <div className="mock-score-primary">
                  <span className="mock-score-label">総合得点</span>
                  <strong className="mock-score-value">
                    {attempt.score_summary.score}
                    <small> / {attempt.score_summary.max_score}点</small>
                  </strong>
                  <span className="mock-score-percent">
                    （正答率: {attempt.score_summary.percentage}%）
                  </span>
                </div>
                <div className="mock-score-details">
                  <span>
                    正解数：{attempt.score_summary.correct_items} /{' '}
                    {attempt.score_summary.total_items}問
                  </span>
                  {!attempt.score_summary.is_all_graded && (
                    <span className="mock-score-pending">
                      {attempt.grading_mode === 'individual'
                        ? '※ 未採点の設問があります。下の「解答例と振り返り」から正誤を選択してください。'
                        : '※ 未採点の設問があります。採点者または管理者の確認後に得点が更新されます。'}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <p className="mock-notice" role="status">
                {attempt.units.some((entry) => entry.first_exam_question_id)
                  ? '試験が終了しました。採点結果を確認できます。'
                  : attempt.grading_mode === 'individual'
                    ? '個人学習が終了しました。解答例や設問のヒントと比べて振り返ってください。'
                    : '試験は終了しました。短文記述・経験記述は採点者または管理者が確認します。'}
              </p>
            )}
          </section>
        )}
        {attempt && (
          <>
            <div className="mock-workspace">
              <aside className="quiz-card mock-slots">
                <nav aria-label="模擬試験の問題番号">
                  {attempt.units.map((_, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-current={index === i ? 'true' : undefined}
                      onClick={() => setIndex(i)}
                    >
                      問題{i + 1}
                      <small>
                        {Object.values(answers[String(i)] ?? {}).some((v) =>
                          v.trim(),
                        )
                          ? '入力あり'
                          : '未入力'}
                      </small>
                    </button>
                  ))}
                </nav>
              </aside>
              <section className="quiz-card">
                <h2>問題{index + 1}</h2>
                {unit?.question && (
                  <>
                    <p className="quiz-question-text">
                      {renderQuestionText(unit.question.text)}
                    </p>
                    {unit.question.sub_questions?.map((sub) => (
                      <p className="quiz-question-text" key={sub.number}>
                        小問{sub.number}：{renderQuestionText(sub.text)}
                      </p>
                    ))}
                    <FigureList figures={unit.question.images} alt="問題の図" />
                    {sharesWordBank(unit.question.blanks) ? (
                      <SharedChoiceAnswer
                        key={`${attempt.attempt_id}-${index}`}
                        blanks={unit.question.blanks}
                        answers={answers[String(index)] ?? {}}
                        disabled={answerDisabled}
                        onChange={(blankId, value) =>
                          input(String(blankId), value)
                        }
                      />
                    ) : (
                      unit.question.blanks.map((blank) => {
                        const currentBlankValue =
                          answers[String(index)]?.[String(blank.blank_id)] ??
                          '';
                        if (blank.choices?.length) {
                          return (
                            <div key={blank.blank_id}>
                              <QuizAnswerField
                                blank={blank}
                                numbered={Boolean(unit.first_exam_question_id)}
                                answer={currentBlankValue}
                                disabled={answerDisabled}
                                onChange={(value) =>
                                  input(String(blank.blank_id), value)
                                }
                              />
                              {currentBlankValue && !answerDisabled && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() =>
                                    input(String(blank.blank_id), '')
                                  }
                                >
                                  選択を解除（{blank.label}）
                                </Button>
                              )}
                            </div>
                          );
                        }
                        return (
                          <label key={blank.blank_id}>
                            解答（{blank.label}）
                            <small>
                              （255文字以内・現在{currentBlankValue.length}
                              文字）
                            </small>
                            <AutoTextarea
                              maxLength={255}
                              disabled={answerDisabled}
                              value={currentBlankValue}
                              onChange={(e) =>
                                input(String(blank.blank_id), e.target.value)
                              }
                            />
                          </label>
                        );
                      })
                    )}
                  </>
                )}
                {unit?.experience && (
                  <>
                    <h3>{unit.experience.title}</h3>
                    <ExperiencePaper
                      document={unit.experience.document}
                      sections={unit.experience.sections}
                      renderSection={(row, i) => (
                        <label key={i}>
                          {row.label}
                          <small>
                            {row.hint}
                            {row.max_chars
                              ? `（${row.max_chars}文字以内）`
                              : ''}
                          </small>
                          <AutoTextarea
                            unstyled
                            maxLength={row.max_chars ?? 10000}
                            disabled={busy || finished || remaining === 0}
                            value={answers[String(index)]?.[String(i)] ?? ''}
                            onChange={(e) => input(String(i), e.target.value)}
                          />
                        </label>
                      )}
                    />
                  </>
                )}
                {finished &&
                  (attempt.grading_mode === 'individual' ||
                    unit?.first_exam_question_id) &&
                  attempt.review
                    ?.filter((entry) => entry.unit_index === index)
                    .map((entry) => (
                      <section
                        className="mock-individual-review"
                        key={entry.unit_index}
                      >
                        <h3>
                          {unit?.first_exam_question_id
                            ? '採点結果'
                            : '解答例と振り返り'}
                        </h3>
                        {entry.results.map((result) => (
                          <div
                            key={result.blank_id}
                            className="mock-review-item"
                          >
                            <p>
                              <strong>解答例：</strong>
                              {result.correct_answer ||
                                '設問の指示・ヒントと照合してください。'}
                            </p>
                            {Boolean(result.alt_answers?.length) && (
                              <dl>
                                <AnswerAlternatives
                                  answers={result.alt_answers}
                                />
                              </dl>
                            )}
                            {result.explanation && <p>{result.explanation}</p>}
                            <p>
                              {result.is_correct == null
                                ? '自分の回答と解答例を比べて確認してください。'
                                : result.is_correct
                                  ? '正解です。'
                                  : '解答例を確認しましょう。'}
                            </p>
                            {attempt.grading_mode === 'individual' &&
                              !unit?.first_exam_question_id && (
                                <div
                                  className="mock-self-judge-buttons"
                                  role="group"
                                  aria-label="自己採点"
                                >
                                  <button
                                    type="button"
                                    className={`mock-judge-btn is-correct ${result.is_correct === true ? 'is-active' : ''}`}
                                    disabled={
                                      Boolean(
                                        typeof savingSelf !== 'undefined' &&
                                        savingSelf,
                                      ) ||
                                      Boolean(
                                        typeof busy !== 'undefined' && busy,
                                      )
                                    }
                                    onClick={() =>
                                      typeof handleSelfAssessment !==
                                        'undefined' &&
                                      handleSelfAssessment(
                                        entry.unit_index,
                                        result.blank_id,
                                        true,
                                      )
                                    }
                                  >
                                    ○ 合っていた
                                  </button>
                                  <button
                                    type="button"
                                    className={`mock-judge-btn is-incorrect ${result.is_correct === false ? 'is-active' : ''}`}
                                    disabled={
                                      Boolean(
                                        typeof savingSelf !== 'undefined' &&
                                        savingSelf,
                                      ) ||
                                      Boolean(
                                        typeof busy !== 'undefined' && busy,
                                      )
                                    }
                                    onClick={() =>
                                      typeof handleSelfAssessment !==
                                        'undefined' &&
                                      handleSelfAssessment(
                                        entry.unit_index,
                                        result.blank_id,
                                        false,
                                      )
                                    }
                                  >
                                    × 間違っていた
                                  </button>
                                </div>
                              )}
                          </div>
                        ))}
                      </section>
                    ))}
                <div className="mock-heading-row">
                  <Button
                    type="button"
                    disabled={index === 0}
                    onClick={() => setIndex((v) => v - 1)}
                  >
                    前の問題
                  </Button>
                  <Button
                    type="button"
                    disabled={index + 1 === attempt.units.length}
                    onClick={() => setIndex((v) => v + 1)}
                  >
                    次の問題
                  </Button>
                </div>
              </section>
            </div>
            {!finished && (
              <div className="mock-actions">
                <span role="status">
                  {saving
                    ? '保存中…'
                    : dirty
                      ? '未保存の入力があります'
                      : '回答は保存済みです'}
                </span>
                <Button
                  type="button"
                  disabled={saving}
                  onClick={() => void persist()}
                >
                  回答を保存
                </Button>
                <Button
                  variant="primary"
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    if (
                      window.confirm(
                        '試験を終了して回答を提出しますか？未回答の問題は無回答になります。',
                      )
                    )
                      void persist(true);
                  }}
                >
                  試験を終了する
                </Button>
              </div>
            )}
            <div className="mock-actions">
              {finished && attempt.grading_mode === 'individual' && (
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={handleRetake}
                >
                  最初から解き直す
                </Button>
              )}
              <Button
                type="button"
                disabled={saving}
                onClick={() => leave(navigation.onHome)}
              >
                ホームへ戻る
              </Button>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
