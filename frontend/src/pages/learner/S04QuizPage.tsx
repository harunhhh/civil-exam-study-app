import QuizAnswerField from '../../components/QuizAnswerField';
import QuizPrompt from '../../components/QuizPrompt';
import QuizDiagram from '../../components/QuizDiagram';
import FigureList from '../../components/FigureList';
import AnswerAlternatives from '../../components/AnswerAlternatives';
import SharedChoiceAnswer from '../../components/SharedChoiceAnswer';
import ChoiceImages from '../../components/ChoiceImages';
import QuizOptionFields from '../../components/QuizOptionFields';
import YearMultiSelect from '../../components/YearMultiSelect';
import { readQuizOptions } from './quizOptions';
import { sharesWordBank } from './sharedWordBank';
import { sendReport } from '../../api/reports';
import F14ReportPage from './F14ReportPage';
import '../../styles/report.css';
import LearnerHeader from '../../components/LearnerHeader';
import LocalImage from '../../components/LocalImage';
import { formatEraYear } from '../../utils/era';
import {
  Button,
  DialogHeader,
  Field,
  FilterSelect,
  Select,
} from '../../components/ui';
import {
  fieldChoiceGroups,
  parseFieldChoice,
} from '../../components/filterOptions';
import { useQuizPage } from './useQuizPage';

export default function S04QuizPage(props: Parameters<typeof useQuizPage>[0]) {
  const {
    EXPERINCE_QUESTION_ID,
    accuracy,
    allAnswers,
    answers,
    begin,
    busy,
    completed,
    completedReviewIndex,
    completionMessage,
    dialogRef,
    examResults,
    filters,
    formatSeconds,
    gradedAnswerCount,
    handleMockFinishConfirm,
    handleMockNext,
    handleMockPrev,
    historyAnswers,
    historyResults,
    index,
    initialTime,
    isMockExam,
    leaveQuiz,
    live,
    modes,
    moveToQuestion,
    nextQuestion,
    notice,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    pending,
    persistence,
    picked,
    question,
    questionRef,
    reference,
    reporting,
    resultRef,
    results,
    saveStatus,
    score,
    selectedReviewIndex,
    selfAssessed,
    session,
    setAnswers,
    setCompletedReviewIndex,
    setFilters,
    setNotice,
    setPicked,
    setReporting,
    setSelectedReviewIndex,
    settings,
    shown,
    skippable,
    submit,
    switchMode,
    timeLeft,
    timeUp,
  } = useQuizPage(props);

  if (reporting && question)
    return (
      <F14ReportPage
        question={question}
        onSend={live ? sendReport : undefined}
        answers={answers}
        results={results}
        onBack={() => setReporting(false)}
        onHome={() => leaveQuiz(onHome)}
        onMyPage={() => leaveQuiz(onMyPage)}
        onExit={() => leaveQuiz(onExit)}
        onAdminNavigate={() => leaveQuiz(onAdmin)}
      />
    );

  const examYear = session[0]?.year;
  const isFirstExam =
    settings.examType === 'first' ||
    (session.length > 0 && session.every((q) => q.exam_type === 'first'));
  const fieldOptions = live
    ? (filters ?? live.filters).fields
    : ['土工', 'コンクリート', '施工管理'];
  const fieldGroups = fieldChoiceGroups(
    fieldOptions,
    (live ? ((filters ?? live.filters).subfields ?? []) : []).map(
      (subfield) => ({
        field: subfield.field,
        key: String(subfield.subfield_id),
        name: subfield.name,
      }),
    ),
  );
  const pickedField = fieldGroups.some((group) =>
    group.options.some((option) => option.value === picked.field),
  )
    ? picked.field
    : (fieldOptions[0] ?? '');
  const yearOptions = (
    live ? (filters ?? live.filters).years : [2025, 2024, 2023]
  ).map(String);
  const pickedYear = yearOptions.includes(picked.year)
    ? picked.year
    : (yearOptions[0] ?? '');

  return (
    <div className="home-page">
      <a className="skip-link" href="#quiz-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="quiz"
        onHome={() => leaveQuiz(onHome)}
        onMyPage={() => leaveQuiz(onMyPage)}
        onExit={() => leaveQuiz(onExit)}
        onAdminNavigate={() => leaveQuiz(onAdmin)}
      />
      <main id="quiz-main" className="home-content quiz-content">
        <div className="home-preview-note">
          {isMockExam ? '模擬テスト' : live ? '問題演習' : '開発用プレビュー'}{' '}
          <span>
            {isMockExam
              ? examYear
                ? `${formatEraYear(examYear)}の実践模擬テスト（制限時間カウント中）`
                : '実践模擬テスト'
              : live
                ? '回答すると学習履歴に保存されます。'
                : '問題・判定・解説は操作確認用。履歴は保存されません。'}
          </span>
        </div>
        <div className="quiz-heading">
          <div>
            <p className="home-eyebrow">
              {isMockExam ? '本番同様の実践演習' : '一問ずつ、確かな力に。'}
            </p>
            <h1 data-page-title tabIndex={-1}>
              {settings.grade}級 土木施工管理技士{' '}
              <small>
                {settings.examType === 'first' ? '第一次検定' : '第二次検定'}
                {isMockExam && '【模擬テスト】'}
              </small>
            </h1>
          </div>
          <Button type="button" onClick={() => leaveQuiz(onHome)}>
            ⌂ ホームへ
          </Button>
        </div>

        {/* 模擬テスト用タイマーバー */}
        {isMockExam && !completed && (
          <div
            className={`mock-exam-header-bar ${timeLeft <= 600 ? 'is-warning' : ''}`}
          >
            <div className="mock-timer-display">
              <span className="mock-timer-icon" aria-hidden="true">
                ⏱
              </span>
              <span className="mock-timer-label">残り時間:</span>
              <strong className="mock-timer-digits" aria-live="polite">
                {formatSeconds(timeLeft)}
              </strong>
              {timeLeft <= 600 && timeLeft > 0 && (
                <span className="mock-timer-alert">
                  （残り10分を切りました）
                </span>
              )}
              {timeUp && <span className="mock-timer-alert">【時間切れ】</span>}
            </div>
          </div>
        )}

        <div className="quiz-layout">
          <aside className="quiz-sidebar" aria-label="学習方法の切り替え">
            {isMockExam ? (
              <div className="mock-exam-nav-panel">
                <h2>問題一覧</h2>
                <div
                  className="mock-question-list"
                  role="navigation"
                  aria-label="問題移動"
                >
                  {session.map((q, idx) => {
                    const currentAns =
                      idx === index ? answers : (allAnswers[idx] ?? {});
                    const hasAnswer = q.blanks.some((b) =>
                      Boolean(currentAns[b.blank_id]?.trim()),
                    );
                    const isAllFilled = q.blanks.every((b) =>
                      Boolean(currentAns[b.blank_id]?.trim()),
                    );
                    const resultItem = examResults ? examResults[idx] : null;
                    const isCorrect = resultItem?.every((r) => r.is_correct);

                    let statusClass = '';
                    if (examResults) {
                      if (q.question_id === EXPERINCE_QUESTION_ID) {
                        statusClass = 'is-answered';
                      } else {
                        statusClass = isCorrect
                          ? 'is-exam-correct'
                          : 'is-exam-incorrect';
                      }
                    } else if (isAllFilled) {
                      statusClass = 'is-answered';
                    } else if (hasAnswer) {
                      statusClass = 'is-partial';
                    }

                    return (
                      <button
                        type="button"
                        key={idx}
                        className={`mock-q-btn ${idx === index && (selectedReviewIndex !== null || !examResults) ? 'is-current' : ''} ${statusClass}`}
                        onClick={() => moveToQuestion(idx)}
                        title={`第${idx + 1}問${q.number ? ` (問題${q.number})` : ''}`}
                      >
                        {idx + 1}
                        {examResults &&
                          q.question_id !== EXPERINCE_QUESTION_ID && (
                            <span className="mock-q-badge">
                              {isCorrect ? '○' : '×'}
                            </span>
                          )}
                      </button>
                    );
                  })}
                </div>
                {!completed && (
                  <div className="mock-legend">
                    <div>
                      <span className="mock-legend-dot is-answered"></span>{' '}
                      解答済
                    </div>
                    <div>
                      <span className="mock-legend-dot"></span> 未解答
                    </div>
                  </div>
                )}
                {isMockExam && completed && examResults && (
                  <div className="mock-sidebar-result-card">
                    <h3>結果サマリー</h3>
                    <p className="mock-sidebar-score">
                      正答率 <strong>{Math.floor(accuracy)}％</strong>
                    </p>
                    <p className="mock-sidebar-detail">
                      正答 {score.correct} / {gradedAnswerCount}{' '}
                      {isFirstExam ? '問' : '空欄'}
                    </p>
                    <p className="mock-sidebar-time">
                      所要時間: {formatSeconds(initialTime - timeLeft)}
                    </p>
                  </div>
                )}
              </div>
            ) : (
              <>
                <h2>学び方を変える</h2>
                <nav>
                  {modes.map((mode) => (
                    <button
                      type="button"
                      key={mode.id}
                      aria-current={
                        settings.mode === mode.id ? 'true' : undefined
                      }
                      onClick={() => switchMode(mode.id)}
                    >
                      {mode.label}
                      <span aria-hidden="true">→</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          '模擬テストを開始しますか？\n制限時間がスタートします。',
                        )
                      ) {
                        begin({ ...settings, mode: 'test', count: 50 });
                      }
                    }}
                  >
                    模擬テスト <span aria-hidden="true">→</span>
                  </button>
                </nav>
              </>
            )}

            <div className="quiz-cheer">
              <LocalImage
                filename="mascot.png"
                alt="マスコット"
                className="quiz-mascot"
              />
              <p role="status">
                {completed
                  ? '最後まで取り組んだね。お疲れさま！'
                  : isMockExam
                    ? '本番のつもりで、時間配分を意識して解いてみよう！'
                    : results
                      ? results.some((result) => result.is_correct == null)
                        ? '回答を受け付けました。採点結果を待っていてね。'
                        : results.every((result) => result.is_correct)
                          ? '正解！よくできたね。この調子で次の問題にも挑戦しよう！'
                          : '惜しかったね。正答を確認して、一つずつ覚えていこう！'
                      : 'あせらず、一問ずつ考えてみよう！'}
              </p>
            </div>
          </aside>

          <div className="quiz-workspace">
            <p className="quiz-notice" role="status">
              {notice}
            </p>

            {completed && (!isMockExam || examResults) ? (
              isMockExam ? (
                selectedReviewIndex === null ? (
                  <section className="quiz-card quiz-complete mock-initial-complete-card">
                    <h2>模擬テスト完了！お疲れさまでした</h2>
                    <LocalImage
                      filename="みんなで(背景透過).png"
                      alt="キャラクターたち"
                      className="quiz-complete-team"
                    />
                    <div className="mock-initial-score-box">
                      <p className="mock-initial-score-main">
                        正答率 <strong>{Math.floor(accuracy)}％</strong>
                        <span className="mock-initial-score-sub">
                          （正答 {score.correct} / {gradedAnswerCount}{' '}
                          {isFirstExam ? '問' : '空欄'}）
                        </span>
                      </p>
                      <p className="mock-initial-score-time">
                        所要時間: {formatSeconds(initialTime - timeLeft)} ／
                        制限時間: {formatSeconds(initialTime)}
                      </p>
                    </div>
                    <p className="mock-review-hint">
                      左側の「問題一覧」から問題番号を選択すると、各問題の解答結果と解説を確認できます。
                    </p>
                    <div className="mock-complete-actions">
                      <Button
                        variant="primary"
                        type="button"
                        onClick={() => leaveQuiz(onHome)}
                      >
                        ホームへ戻る
                      </Button>
                      <Button type="button" onClick={() => begin(settings)}>
                        別の年度で再挑戦
                      </Button>
                    </div>
                  </section>
                ) : (
                  <div className="mock-review-top-bar">
                    <p className="mock-review-hint-inline">
                      左側の問題一覧から別の問題を選択できます
                    </p>
                    <Button
                      className="mock-back-to-summary-btn"
                      type="button"
                      onClick={() => setSelectedReviewIndex(null)}
                    >
                      結果サマリーへ戻る
                    </Button>
                  </div>
                )
              ) : (
                <section className="quiz-card quiz-complete">
                  <h2 ref={questionRef} tabIndex={-1}>
                    お疲れさま！最後までよく頑張りました
                  </h2>
                  <LocalImage
                    filename="みんなで(背景透過).png"
                    alt="キャラクターたち"
                    className="quiz-complete-team"
                  />
                  <p className="quiz-complete-message">{completionMessage}</p>
                  <div className="quiz-score-summary">
                    <p>
                      全 {session.length} 問 ／{' '}
                      {isFirstExam ? '正答' : '空欄正答'} {score.correct} /{' '}
                      {score.answered} ／ 正答率{' '}
                      <strong>{Math.floor(accuracy)}％</strong>
                    </p>
                  </div>
                  <p>
                    {live
                      ? '送信した解答は学習履歴に保存されています。'
                      : 'この結果は学習履歴・マイページには反映されません。'}
                  </p>

                  <div className="quiz-complete-q-section">
                    <p
                      className="chart-footnote"
                      style={{ textAlign: 'center', marginBottom: '0.5rem' }}
                    >
                      問題番号を選択すると、各問題の解答結果と解説を確認できます
                    </p>
                    <div
                      className="quiz-complete-q-list"
                      role="navigation"
                      aria-label="完了問題一覧"
                    >
                      {session.map((q, idx) => (
                        <button
                          type="button"
                          key={idx}
                          className={`quiz-complete-q-btn ${completedReviewIndex === idx ? 'is-active' : ''}`}
                          onClick={() =>
                            setCompletedReviewIndex(
                              completedReviewIndex === idx ? null : idx,
                            )
                          }
                        >
                          第 {idx + 1} 問{q.number ? ` (問${q.number})` : ''}
                        </button>
                      ))}
                    </div>

                    {completedReviewIndex !== null &&
                      session[completedReviewIndex] && (
                        <div className="quiz-complete-selected-review">
                          <div className="quiz-complete-selected-header">
                            <h3>
                              第 {completedReviewIndex + 1} 問
                              {session[completedReviewIndex].number
                                ? ` (問題 ${session[completedReviewIndex].number})`
                                : ''}{' '}
                              の解答結果・解説
                            </h3>
                            <Button
                              type="button"
                              className="quiz-complete-close-review"
                              onClick={() => setCompletedReviewIndex(null)}
                            >
                              閉じる ✕
                            </Button>
                          </div>
                          <QuizPrompt
                            question={session[completedReviewIndex]}
                          />
                          {session[completedReviewIndex].diagram && (
                            <QuizDiagram />
                          )}
                          <FigureList
                            figures={session[completedReviewIndex].images}
                            alt="問題図"
                            hideCaption={
                              session[completedReviewIndex].exam_type ===
                                'first' ||
                              session[completedReviewIndex].question_type ===
                                'choice'
                            }
                          />
                          <section
                            className="quiz-card quiz-results"
                            style={{ marginTop: '1rem' }}
                          >
                            {(
                              historyResults[completedReviewIndex] ??
                              (completedReviewIndex === index
                                ? results
                                : null) ??
                              []
                            ).map((result) => (
                              <article
                                className={`quiz-blank-result ${result.is_correct == null ? '' : result.is_correct ? 'is-correct' : 'is-incorrect'}`}
                                key={result.blank_id}
                              >
                                <div className="quiz-blank-header">
                                  <span className="quiz-blank-label">
                                    {session[completedReviewIndex].exam_type ===
                                    'first'
                                      ? '選択肢（'
                                      : '空欄（'}
                                    {session[completedReviewIndex].blanks.find(
                                      (b) => b.blank_id === result.blank_id,
                                    )?.label ?? ''}
                                    ）
                                  </span>
                                  <span className="quiz-blank-status">
                                    {result.is_correct == null
                                      ? '採点待ち'
                                      : result.is_correct
                                        ? '○ 正解'
                                        : '× 不正解'}
                                  </span>
                                </div>
                                <dl className="quiz-blank-detail">
                                  <div>
                                    <dt>あなたの解答</dt>
                                    <dd>
                                      {session[
                                        completedReviewIndex
                                      ].blanks.find(
                                        (b) => b.blank_id === result.blank_id,
                                      )
                                        ? (historyAnswers[
                                            completedReviewIndex
                                          ] ??
                                            (completedReviewIndex === index
                                              ? answers
                                              : {}))[result.blank_id] ||
                                          '未回答'
                                        : '未回答'}
                                    </dd>
                                  </div>
                                  <div>
                                    <dt>正答</dt>
                                    <dd>
                                      {result.correct_answer ||
                                        (result.images?.some(
                                          (image) =>
                                            image.purpose !== 'alternative',
                                        )
                                          ? '（下の図を参照）'
                                          : '未登録')}
                                    </dd>
                                  </div>
                                  <AnswerAlternatives
                                    answers={result.alt_answers}
                                  />
                                </dl>
                                <FigureList
                                  figures={result.images?.filter(
                                    (image) => image.purpose !== 'alternative',
                                  )}
                                  alt="解答の図"
                                />
                                {!!result.images?.some(
                                  (image) => image.purpose === 'alternative',
                                ) && (
                                  <>
                                    <h4>別解画像</h4>
                                    <FigureList
                                      figures={result.images.filter(
                                        (image) =>
                                          image.purpose === 'alternative',
                                      )}
                                      alt="別解の図"
                                    />
                                  </>
                                )}
                                {result.explanation?.trim() && (
                                  <>
                                    <h4>解説</h4>
                                    <p style={{ whiteSpace: 'pre-wrap' }}>
                                      {result.explanation}
                                    </p>
                                  </>
                                )}
                              </article>
                            ))}
                          </section>
                        </div>
                      )}
                  </div>

                  <div className="mock-complete-actions">
                    <Button
                      variant="primary"
                      type="button"
                      onClick={() => leaveQuiz(onHome)}
                    >
                      ホームへ戻る
                    </Button>
                    <Button type="button" onClick={() => begin(settings)}>
                      もう一度確認する
                    </Button>
                  </div>
                </section>
              )
            ) : null}

            {(isMockExam
              ? !completed || selectedReviewIndex !== null
              : !completed) &&
              (!question ? (
                <section className="quiz-card">
                  <h2>この条件のサンプルはありません</h2>
                  <p>メニューから条件を変更してください。</p>
                </section>
              ) : (
                <>
                  <section
                    className="quiz-card"
                    aria-labelledby="question-title"
                  >
                    <div className="quiz-problem-top">
                      <button
                        className="quiz-report"
                        type="button"
                        disabled={busy}
                        onClick={() => setReporting(true)}
                      >
                        誤りを報告
                      </button>
                    </div>
                    <div className="quiz-meta">
                      <span>
                        {isMockExam
                          ? `模擬テスト (${formatEraYear(question.year)})`
                          : modes.find((mode) => mode.id === settings.mode)
                              ?.label}{' '}
                        / {question.field} / {formatEraYear(question.year)}
                      </span>
                      <span>
                        第 {index + 1} / {session.length} 問
                        {question.number ? ` (問題 ${question.number})` : ''}
                      </span>
                    </div>
                    <h2 id="question-title" ref={questionRef} tabIndex={-1}>
                      第 {index + 1} 問
                      {question.number ? ` (問題 ${question.number})` : ''}{' '}
                      {!live && <span className="sample-badge">サンプル</span>}
                    </h2>
                    {persistence && (
                      <p role="status" className="chart-footnote">
                        {skippable
                          ? 'この問題は変更または削除されています。「この問題をとばす」で次へ進めます。'
                          : saveStatus ||
                            '学習は自動保存されます。新しく同じ級の学習を始めると、再開対象が切り替わります。'}
                      </p>
                    )}
                    <QuizPrompt question={question} />
                    {question.diagram && <QuizDiagram />}
                    <FigureList
                      figures={question.images}
                      alt="問題図"
                      hideCaption={
                        question.exam_type === 'first' ||
                        question.question_type === 'choice'
                      }
                    />
                    <form
                      onSubmit={async (event) => {
                        event.preventDefault();
                        if (isMockExam) {
                          handleMockNext();
                          return;
                        }
                        if (results || reference || busy) return;
                        await submit(
                          selfAssessed ? { revealOnly: true } : undefined,
                        );
                      }}
                    >
                      {sharesWordBank(question.blanks) ? (
                        <SharedChoiceAnswer
                          key={`${question.question_id}-${index}`}
                          blanks={question.blanks}
                          answers={answers}
                          disabled={
                            (isMockExam ? completed : shown !== null) || busy
                          }
                          onChange={(blankId, value) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [blankId]: value,
                            }))
                          }
                        />
                      ) : (
                        question.blanks.map((blank) => (
                          <QuizAnswerField
                            key={blank.blank_id}
                            blank={blank}
                            numbered={
                              question.exam_type === 'first' ||
                              question.question_type === 'choice'
                            }
                            experience={
                              question.question_id === EXPERINCE_QUESTION_ID
                            }
                            answer={answers[blank.blank_id] ?? ''}
                            disabled={
                              (isMockExam ? completed : shown !== null) || busy
                            }
                            onChange={(value) =>
                              setAnswers((previous) => ({
                                ...previous,
                                [blank.blank_id]: value,
                              }))
                            }
                          />
                        ))
                      )}
                      {/* 通常モードの送信ボタン */}
                      {!isMockExam && !shown && (
                        <>
                          <p className="chart-footnote">
                            {question.peer_review_required
                              ? '回答を送信すると採点担当者に届きます。採点結果はあとからお知らせします。'
                              : selfAssessed
                                ? 'この問題は自己採点です。答えを確認したあと、合っていたかを自分で選びます。'
                                : question.exam_type === 'first' ||
                                    question.question_type === 'choice'
                                  ? '選択肢を選んでから確定すると、正誤を表示します。未選択のまま確定すると不正解になります。'
                                  : '空欄をすべて答えてから確定すると、まとめて正誤を表示します。未入力の空欄は不正解になります。'}
                          </p>
                          <Button
                            variant="primary"
                            className="quiz-submit"
                            type="submit"
                            disabled={busy}
                          >
                            {busy
                              ? '回答を送信中…'
                              : question.peer_review_required
                                ? '回答を提出する'
                                : selfAssessed
                                  ? '回答して答えを見る'
                                  : '回答を確定して結果を見る'}
                          </Button>
                          {skippable && (
                            <Button
                              variant="primary"
                              className="quiz-submit"
                              type="button"
                              onClick={nextQuestion}
                            >
                              {index + 1 === session.length
                                ? 'この問題をとばして学習を終える'
                                : 'この問題をとばす →'}
                            </Button>
                          )}
                        </>
                      )}

                      {/* 模擬テスト用ナビゲーションボタン */}
                      {isMockExam && !completed && (
                        <div className="mock-exam-nav-buttons">
                          <Button
                            type="button"
                            disabled={index === 0 || busy}
                            onClick={handleMockPrev}
                          >
                            ← 前の問題へ
                          </Button>
                          {index + 1 < session.length ? (
                            <Button
                              variant="primary"
                              type="button"
                              disabled={busy}
                              onClick={handleMockNext}
                            >
                              次の問題へ →
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              type="button"
                              disabled={busy}
                              onClick={handleMockFinishConfirm}
                            >
                              試験を終了して採点する
                            </Button>
                          )}
                        </div>
                      )}
                    </form>
                  </section>

                  {shown && (
                    <section
                      className="quiz-card quiz-results"
                      ref={resultRef}
                      tabIndex={-1}
                      aria-labelledby="result-title"
                    >
                      <div className="quiz-result-heading">
                        {isMockExam ? (
                          <h2 id="result-title">
                            第 {index + 1} 問 解答結果{' '}
                            {question.question_id === EXPERINCE_QUESTION_ID ? (
                              <small>（施工経験記述・採点対象外）</small>
                            ) : (
                              <small>
                                {shown.filter((r) => r.is_correct).length} /{' '}
                                {shown.length}
                                {question.exam_type === 'first' ||
                                question.question_type === 'choice'
                                  ? '問'
                                  : '空欄'}{' '}
                                正解
                              </small>
                            )}
                          </h2>
                        ) : results ? (
                          <h2 id="result-title">
                            {results.some((r) => r.is_correct == null)
                              ? '回答を提出しました（採点待ち）'
                              : results.every((r) => r.is_correct)
                                ? '正解！'
                                : '解答結果'}{' '}
                            <small>
                              {results.filter((r) => r.is_correct).length} /{' '}
                              {
                                results.filter((r) => r.is_correct !== null)
                                  .length
                              }
                              {question.exam_type === 'first' ||
                              question.question_type === 'choice'
                                ? '問'
                                : '空欄'}{' '}
                              正解
                            </small>
                          </h2>
                        ) : (
                          <h2 id="result-title">
                            答えを確認しよう{' '}
                            <small>合っていたかを自分で選んでください</small>
                          </h2>
                        )}
                      </div>
                      {shown.map((result) => {
                        const isExperience =
                          question.question_id === EXPERINCE_QUESTION_ID;
                        const statusClass = isExperience
                          ? 'is-experience'
                          : results
                            ? result.is_correct == null
                              ? ''
                              : result.is_correct
                                ? 'is-correct'
                                : 'is-incorrect'
                            : '';
                        const targetBlank = question.blanks.find(
                          (blank) => blank.blank_id === result.blank_id,
                        );
                        const choiceImages =
                          targetBlank?.choice_images?.[result.correct_answer] ??
                          (result.correct_answer?.match(/^[1-4]/)
                            ? targetBlank?.choice_images?.[
                                result.correct_answer.match(/^[1-4]/)![0]
                              ]
                            : undefined);

                        return (
                          <article
                            className={`quiz-blank-result ${statusClass}`}
                            key={result.blank_id}
                          >
                            <h3>
                              （{targetBlank?.label}）{' '}
                              {isExperience
                                ? '（採点対象外）'
                                : results
                                  ? result.is_correct == null
                                    ? '採点待ち'
                                    : result.is_correct
                                      ? '○ 正解'
                                      : '× 不正解'
                                  : ''}
                            </h3>
                            <dl>
                              <div>
                                <dt>あなたの解答</dt>
                                <dd>
                                  {answers[result.blank_id]?.trim() ? (
                                    isExperience ? (
                                      <pre className="mock-experience-pre">
                                        {answers[result.blank_id]}
                                      </pre>
                                    ) : (
                                      answers[result.blank_id]
                                    )
                                  ) : (
                                    '未回答'
                                  )}
                                </dd>
                              </div>
                              <div>
                                <dt>正答</dt>
                                <dd>
                                  {result.correct_answer ||
                                    (result.images?.some(
                                      (image) =>
                                        image.purpose !== 'alternative',
                                    )
                                      ? '（下の図を参照）'
                                      : '未登録')}
                                  {choiceImages && choiceImages.length > 0 && (
                                    <ChoiceImages images={choiceImages} />
                                  )}
                                </dd>
                              </div>
                              <AnswerAlternatives
                                answers={result.alt_answers}
                              />
                            </dl>
                            <FigureList
                              figures={result.images?.filter(
                                (image) => image.purpose !== 'alternative',
                              )}
                              alt="解答の図"
                            />
                            {!!result.images?.some(
                              (image) => image.purpose === 'alternative',
                            ) && (
                              <>
                                <h4>別解画像</h4>
                                <FigureList
                                  figures={result.images.filter(
                                    (image) => image.purpose === 'alternative',
                                  )}
                                  alt="別解の図"
                                />
                              </>
                            )}
                            {result.explanation?.trim() && (
                              <>
                                <h4>解説</h4>
                                <p style={{ whiteSpace: 'pre-wrap' }}>
                                  {result.explanation}
                                </p>
                              </>
                            )}
                          </article>
                        );
                      })}

                      {/* 模擬テスト採点後の問題ナビゲーション */}
                      {isMockExam ? (
                        <div className="mock-exam-nav-buttons">
                          <Button
                            type="button"
                            disabled={index === 0}
                            onClick={handleMockPrev}
                          >
                            ← 前の問題の結果
                          </Button>
                          {index + 1 < session.length ? (
                            <Button
                              variant="primary"
                              type="button"
                              onClick={handleMockNext}
                            >
                              次の問題の結果 →
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              type="button"
                              onClick={() => leaveQuiz(onHome)}
                            >
                              ホームへ戻る
                            </Button>
                          )}
                        </div>
                      ) : results ? (
                        <Button
                          variant="primary"
                          className="quiz-submit"
                          type="button"
                          onClick={nextQuestion}
                        >
                          {index + 1 === session.length
                            ? '今回の学習を終える'
                            : '次の問題へ →'}
                        </Button>
                      ) : skippable ? (
                        <Button
                          variant="primary"
                          className="quiz-submit"
                          type="button"
                          onClick={nextQuestion}
                        >
                          {index + 1 === session.length
                            ? 'この問題をとばして学習を終える'
                            : 'この問題をとばす →'}
                        </Button>
                      ) : (
                        <div className="quiz-self-judge-actions">
                          <Button
                            variant="secondary"
                            className="quiz-submit quiz-judge is-correct"
                            type="button"
                            disabled={busy}
                            onClick={() => submit({ selfJudged: true })}
                          >
                            ○ 合っていた
                          </Button>
                          <Button
                            variant="secondary"
                            className="quiz-submit quiz-judge is-incorrect"
                            type="button"
                            disabled={busy}
                            onClick={() => submit({ selfJudged: false })}
                          >
                            × 間違っていた
                          </Button>
                        </div>
                      )}
                    </section>
                  )}
                </>
              ))}
            <p className="chart-footnote">
              {!live &&
                '表示できる自作サンプルは最大3問です。復習モードも操作確認用のセットで、実際の間違えた問題の履歴とは連動していません。'}
            </p>
          </div>
        </div>
      </main>
      <dialog
        className="learning-dialog"
        ref={dialogRef}
        aria-labelledby="quiz-switch-title"
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader
          titleId="quiz-switch-title"
          title={modes.find((mode) => mode.id === pending.mode)?.label}
          closeLabel="閉じる"
          onClose={() => {
            if (!busy) dialogRef.current?.close();
          }}
        />
        <p className="dialog-grade">学習方法の切り替え</p>
        <p>切り替えると、現在の問題と今回の結果をリセットします。</p>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            const choice = parseFieldChoice(String(data.get('field') ?? ''));
            const hasYearSelection =
              picked.years !== undefined
                ? picked.years.length > 0
                : Boolean(pickedYear);
            if (pending.mode === 'year' && !hasYearSelection) {
              setNotice('出題条件を選んでください。');
              return;
            }
            const yearsPayload =
              picked.years !== undefined
                ? picked.years.length > 0
                  ? picked.years
                  : undefined
                : pickedYear
                  ? [Number(pickedYear)]
                  : undefined;
            begin({
              ...pending,
              field: choice.field,
              subfieldId: choice.subfield ? Number(choice.subfield) : undefined,
              year:
                pending.mode === 'year'
                  ? picked.years && picked.years.length === 1
                    ? picked.years[0]
                    : pickedYear
                      ? Number(pickedYear)
                      : (picked.years?.[0] ?? undefined)
                  : undefined,
              years:
                pending.mode === 'year' || pending.mode === 'random'
                  ? yearsPayload
                  : undefined,
              ...readQuizOptions(data),
            });
          }}
          key={pending.mode}
        >
          {pending.mode === 'field' && live && (
            <>
              <FilterSelect
                label="分野"
                ariaLabel="学ぶ分野を選ぶ"
                value={pickedField}
                disabled={busy}
                onChange={(next) => setPicked({ ...picked, field: next })}
                options={[]}
                groups={fieldGroups}
                searchLabel="分野の名前で検索"
                emptyLabel="条件に合う分野はありません。"
              />
              <input type="hidden" name="field" value={pickedField} />
            </>
          )}
          {pending.mode === 'field' && !live && (
            <Field as="div">
              分野{!live && '（サンプル）'}
              <Select
                label="分野"
                name="field"
                disabled={busy}
                value={
                  fieldOptions.includes(picked.field)
                    ? picked.field
                    : (fieldOptions[0] ?? '')
                }
                onValueChange={(value) =>
                  setPicked({ ...picked, field: value })
                }
              >
                {fieldOptions.map((field) => (
                  <option key={field} value={field}>
                    {field}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {pending.mode === 'year' && (
            <YearMultiSelect
              label={`年度${live ? '' : '（サンプル）'}`}
              emptySelectionLabel="年度を選んでください"
              years={yearOptions.map(Number)}
              selectedYears={
                picked.years !== undefined
                  ? picked.years
                  : pickedYear
                    ? [Number(pickedYear)]
                    : []
              }
              onChange={(next) =>
                setPicked({
                  ...picked,
                  years: next,
                  year: next.length === 1 ? String(next[0]) : '',
                })
              }
              disabled={busy}
            />
          )}
          {pending.mode === 'random' && (
            <YearMultiSelect
              label="出題対象の年度（任意・未選択時は全年度）"
              emptySelectionLabel="すべての年度（全年度から出題）"
              years={yearOptions.map(Number)}
              selectedYears={picked.years || []}
              onChange={(next) => setPicked({ ...picked, years: next })}
              disabled={busy}
            />
          )}
          <QuizOptionFields
            mode={pending.mode}
            live={Boolean(live)}
            disabled={busy}
            grade={pending.grade}
            year={
              pending.mode === 'year'
                ? picked.years !== undefined
                  ? picked.years
                      .filter((value) => yearOptions.includes(String(value)))
                      .join(',')
                  : pickedYear
                : ''
            }
            onExamTypeChange={(next) => {
              if (!live?.getFilters) return;
              void live
                .getFilters(
                  pending.grade,
                  next === 'first' ? 'first' : undefined,
                )
                .then((value) => setFilters(value))
                .catch(() => {});
            }}
          />
          <p className="dialog-notice" role="status">
            {notice}
          </p>
          <Button
            variant="primary"
            className="dialog-submit"
            type="submit"
            disabled={busy}
          >
            {busy ? '読み込み中…' : 'この学び方で始める'}
          </Button>
        </form>
      </dialog>
    </div>
  );
}
