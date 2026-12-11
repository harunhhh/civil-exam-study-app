import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { useEffect, useRef, useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import QuizPrompt from '../../components/QuizPrompt';
import FigureList from '../../components/FigureList';
import ChoiceImages from '../../components/ChoiceImages';
import AnswerAlternatives from '../../components/AnswerAlternatives';
import F14ReportPage from './F14ReportPage';
import { sendReport } from '../../api/reports';
import '../../styles/report.css';
import {
  getBrowseQuestions,
  saveBrowseMarks,
  type BrowseData,
} from '../../api/questionBrowser';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import { Button } from '../../components/ui';
import { formatEraYear } from '../../utils/era';
import '../../styles/question-browser.css';
export default function QuestionBrowsePage({
  query,
  onHome,
  onMyPage,
  onExit,
}: {
  query: string;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [page, setPage] = useState(1);
  const [index, setIndex] = useState(0);
  const [data, setData] = useState<BrowseData | null>(null);
  const [error, setError] = useState('');
  const [markError, setMarkError] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [retry, setRetry] = useState(0);
  const working = useRef(false);
  const alive = useRef(false);
  const end = useRef(false);
  const title = useRef<HTMLHeadingElement>(null);
  const clearWrongDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useHistoryLeave((proceed) => {
    if (!working.current) proceed();
  }, !reporting);
  useEffect(() => {
    let active = true;
    getBrowseQuestions(query, page)
      .then((value) => {
        if (active) {
          setData(value);
          setIndex(end.current ? Math.max(0, value.items.length - 1) : 0);
          end.current = false;
          setError('');
        }
      })
      .catch((e) => {
        if (active)
          setError(
            e instanceof Error ? e.message : '問題を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [query, page, retry]);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, [index, data]);
  const item = data?.items[index];
  const manual = item?.answers.some((a) => a.manual) ?? false;
  const wrong = item?.answers.some((a) => a.wrong) ?? false;
  // このページの最後で、しかもこれより先のページがない
  const isLast =
    index === (data?.items.length ?? 0) - 1 &&
    page * (data?.per_page ?? 20) >= (data?.total ?? 0);
  function leave(action: () => void) {
    if (!working.current) action();
  }
  function move(direction: number) {
    if (working.current || !data) return;
    setMarkError('');
    const next = index + direction;
    if (next >= 0 && next < data.items.length) setIndex(next);
    else {
      end.current = direction < 0;
      setLoading(true);
      setPage((n) => n + direction);
    }
    window.scrollTo({ top: 0 });
  }
  async function mark(update: { manual?: boolean; clear_wrong?: boolean }) {
    if (working.current || !item) return;
    working.current = true;
    setBusy(true);
    setMarkError('');
    try {
      const states = await saveBrowseMarks(
        item.answers.map((a) => a.blank_id),
        update,
      );
      if (alive.current)
        setData((previous) =>
          previous
            ? {
                ...previous,
                items: previous.items.map((unit) => ({
                  ...unit,
                  answers: unit.answers.map((a) => ({
                    ...a,
                    ...states[a.blank_id],
                  })),
                })),
              }
            : previous,
        );
    } catch (e) {
      if (alive.current)
        setMarkError(
          e instanceof Error ? e.message : 'マークを保存できませんでした。',
        );
    } finally {
      working.current = false;
      if (alive.current) setBusy(false);
    }
  }
  if (reporting && item)
    return (
      <F14ReportPage
        browsing
        question={item.question}
        answers={{}}
        results={item.answers.map((answer) => ({
          ...answer,
          is_correct: false,
        }))}
        onSend={(draft) => {
          const sub =
            item.question.sub_questions?.length === 1
              ? item.question.sub_questions[0]
              : null;
          return sendReport({
            ...draft,
            detail: sub
              ? `[小問 ${sub.number}]\n${draft.detail}`
              : draft.detail,
          });
        }}
        onBack={() => {
          setReporting(false);
          window.scrollTo({ top: 0 });
        }}
        onHome={onHome}
        onMyPage={onMyPage}
        onExit={onExit}
        onAdminNavigate={onAdmin}
      />
    );
  return (
    <div className="home-page">
      <a className="skip-link" href="#browse-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="quiz"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdmin)}
      />
      <main className="home-content quiz-content" id="browse-main">
        <div className="home-preview-note">
          問題閲覧 <span>閲覧しても解答回数・成績は変わりません。</span>
        </div>
        <div className="admin-title-row">
          <h1 data-page-title tabIndex={-1}>
            問題閲覧
          </h1>
          <div className="browse-heading-actions">
            {item && !loading && !error && (
              <Button
                type="button"
                disabled={busy}
                onClick={() => setReporting(true)}
              >
                誤りを報告
              </Button>
            )}
            <Button type="button" disabled={busy} onClick={() => leave(onHome)}>
              ← 学習ホームへ
            </Button>
          </div>
        </div>
        {loading ? (
          <p role="status">問題を読み込んでいます…</p>
        ) : error ? (
          <div role="alert">
            {error}
            <Button
              type="button"
              onClick={() => {
                setLoading(true);
                setRetry((n) => n + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
        ) : !item ? (
          <p role="status">
            条件に合う問題がありません。学習ホームで条件を選び直してください。
          </p>
        ) : (
          <div className="browse-layout">
            <aside className="quiz-card browse-sidebar">
              <h2>問題一覧</h2>
              <p className="browse-mark-legend">
                <span className="browse-mark browse-mark-wrong">
                  ● 赤：間違えた問題
                </span>
                <span className="browse-mark browse-mark-manual">
                  ★ 黄：自分で付けた目印
                </span>
              </p>
              <nav aria-label="閲覧する問題">
                {data?.items.map((unit, i) => (
                  <button
                    type="button"
                    key={`${unit.question.question_id}-${i}`}
                    aria-current={i === index ? 'page' : undefined}
                    disabled={busy}
                    onClick={() => {
                      setIndex(i);
                      setMarkError('');
                    }}
                  >
                    <span className="browse-list-title">
                      問題{unit.question.number ?? unit.question.question_id}
                      {unit.question.sub_questions?.length === 1
                        ? `・小問${unit.question.sub_questions[0].number}`
                        : ''}
                    </span>
                    {/* 分野で絞ると年度・期が混ざって同じ番号が並ぶので、どの問題か分かるように添える */}
                    <span className="browse-list-year">
                      {formatEraYear(unit.question.year)}
                      {unit.question.period ? `・${unit.question.period}` : ''}
                    </span>
                    {unit.answers.some((a) => a.wrong || a.manual) && (
                      <span className="browse-list-marks">
                        {unit.answers.some((a) => a.wrong) && (
                          <span className="browse-mark browse-mark-wrong">
                            ● 誤答
                          </span>
                        )}
                        {unit.answers.some((a) => a.manual) && (
                          <span className="browse-mark browse-mark-manual">
                            ★ 目印
                          </span>
                        )}
                      </span>
                    )}
                  </button>
                ))}
              </nav>
            </aside>
            <section className="quiz-card browse-question">
              <div className="quiz-question-meta">
                {item.question.grade}級 /{' '}
                {item.question.exam_type === 'first' ? '1次試験' : '2次試験'}
                {item.question.period
                  ? `（${item.question.period}）`
                  : ''} / {item.question.field} /{' '}
                {formatEraYear(item.question.year)}
              </div>
              <h2 ref={title} tabIndex={-1}>
                問題{item.question.number ?? item.question.question_id}
                {item.question.sub_questions?.length === 1
                  ? `・小問${item.question.sub_questions[0].number}`
                  : ''}
              </h2>
              {item.question.exam_type !== 'first' && (
                <div className="browse-mark-actions">
                  {wrong && (
                    <>
                      <span className="browse-mark browse-mark-wrong">
                        ● 間違えた問題
                      </span>
                      <Button
                        type="button"
                        disabled={busy}
                        onClick={() => clearWrongDialog.current?.showModal()}
                      >
                        覚えたので赤いマークを外す
                      </Button>
                    </>
                  )}
                  <Button
                    type="button"
                    className={manual ? 'browse-mark-manual' : undefined}
                    aria-pressed={manual}
                    disabled={busy}
                    onClick={() => void mark({ manual: !manual })}
                  >
                    {manual ? '★ 黄色い目印を外す' : '☆ 黄色い目印を付ける'}
                  </Button>
                </div>
              )}
              {busy && <p role="status">マークを保存中です…</p>}
              {markError && <p role="alert">{markError}</p>}
              <QuizPrompt question={item.question} />
              <FigureList figures={item.question.images} alt="問題図" />
              {item.question.exam_type === 'first' &&
                item.question.blanks[0]?.choices && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem',
                      margin: '0.8rem 0',
                      padding: '0.8rem 1rem',
                      background: '#f8fafc',
                      borderRadius: '8px',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <strong style={{ fontSize: '0.9rem', color: '#334155' }}>
                      選択肢
                    </strong>
                    {item.question.blanks[0].choices.map((choiceText, idx) => (
                      <div key={idx} style={{ fontSize: '0.95rem' }}>
                        {choiceText}
                        <ChoiceImages
                          images={choiceImagesOf(
                            item.question.blanks[0],
                            choiceText,
                          )}
                        />
                      </div>
                    ))}
                  </div>
                )}
              <section className="quiz-result" aria-label="答えと解説">
                <h2>答えと解説</h2>
                {item.answers.map((answer) => (
                  <article className="quiz-result-item" key={answer.blank_id}>
                    <h3>
                      {item.question.exam_type === 'first'
                        ? '選択肢（'
                        : '空欄（'}
                      {
                        item.question.blanks.find(
                          (b) => b.blank_id === answer.blank_id,
                        )?.label
                      }
                      ）
                    </h3>
                    <dl>
                      <div>
                        <dt>正答・模範解答</dt>
                        <dd className="browse-answer-text">
                          {answer.correct_answer ||
                            (answer.images.some(
                              (i) => i.purpose !== 'alternative',
                            )
                              ? '（下の図を参照）'
                              : '未登録')}
                          {/* 1 次の選択肢は図で登録されていて文が「1．」だけなので、正答の選択肢の図も出す */}
                          <ChoiceImages
                            images={choiceImagesOf(
                              item.question.blanks.find(
                                (b) => b.blank_id === answer.blank_id,
                              ),
                              answer.correct_answer,
                            )}
                          />
                        </dd>
                      </div>
                      <AnswerAlternatives answers={answer.alt_answers} />
                    </dl>
                    <FigureList
                      figures={answer.images.filter(
                        (i) => i.purpose === 'alternative',
                      )}
                      alt="別解図"
                    />
                    <h4>解説</h4>
                    {/* 図だけの解説もあるので、文も図も無いときだけ「登録されていません」と出す */}
                    {(answer.explanation ||
                      !answer.images.some(
                        (i) => i.purpose !== 'alternative',
                      )) && (
                      <p className="browse-answer-text">
                        {answer.explanation || '解説は登録されていません。'}
                      </p>
                    )}
                    <FigureList
                      figures={answer.images.filter(
                        (i) => i.purpose !== 'alternative',
                      )}
                      alt="解説図"
                    />
                  </article>
                ))}
              </section>
              <div className="browse-navigation">
                <Button
                  type="button"
                  disabled={busy || (page === 1 && index === 0)}
                  onClick={() => move(-1)}
                >
                  ← 前の問題
                </Button>
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => (isLast ? leave(onHome) : move(1))}
                >
                  {isLast ? '終了' : '次の問題 →'}
                </Button>
              </div>
            </section>
          </div>
        )}
      </main>
      <dialog
        ref={clearWrongDialog}
        className="learning-dialog"
        aria-labelledby="clear-wrong-title"
        aria-describedby="clear-wrong-description"
      >
        <h2 id="clear-wrong-title">赤いマークを外しますか？</h2>
        <p id="clear-wrong-description">
          外したマークは、この画面から付け直せません。黄色い目印は残ります。
        </p>
        <div className="browse-confirm-actions">
          <Button
            type="button"
            autoFocus
            onClick={() => clearWrongDialog.current?.close()}
          >
            キャンセル
          </Button>
          <Button
            type="button"
            className="browse-mark-wrong"
            disabled={busy}
            onClick={() => {
              clearWrongDialog.current?.close();
              void mark({ clear_wrong: true });
            }}
          >
            赤いマークを外す
          </Button>
        </div>
      </dialog>
    </div>
  );
}

// 1 次の選択肢の図を、選択肢の文（「1．」など）で引く。正答が「1．」でなく「1」のように
// 番号から始まる文のときも、演習の結果（S04QuizPage）と同じく番号で引き直す。
function choiceImagesOf(
  blank:
    | {
        choice_images?: Record<string, { label: string | null; url: string }[]>;
      }
    | undefined,
  choice: string | null | undefined,
) {
  if (!blank?.choice_images || !choice) return undefined;
  const number = choice.match(/^[1-4]/)?.[0];
  return (
    blank.choice_images[choice] ??
    (number ? blank.choice_images[number] : undefined)
  );
}
