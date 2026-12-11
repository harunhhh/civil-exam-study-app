import { useEffect, useRef, useState } from 'react';
import type { ReportDraft } from '../../api/reports';
import QuizPrompt from '../../components/QuizPrompt';
import LearnerHeader from '../../components/LearnerHeader';
import LocalImage from '../../components/LocalImage';
import QuizDiagram from '../../components/QuizDiagram';
import FigureList from '../../components/FigureList';
import AnswerAlternatives from '../../components/AnswerAlternatives';
import type { AnswerResult, QuizQuestion } from './quizPreviewData';
import { formatEraYear } from '../../utils/era';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import { AutoTextarea, Button, Field, Select } from '../../components/ui';
const categories = ['問題文', '図', '正答・判定', '解説'] as const;
export default function F14ReportPage({
  question,
  answers,
  results,
  onBack,
  onHome,
  onMyPage,
  onExit,
  onAdminNavigate,
  onSend,
  browsing = false,
}: {
  browsing?: boolean;
  onSend?: (draft: ReportDraft) => Promise<number>;
  question: QuizQuestion;
  answers: Record<number, string>;
  results: AnswerResult[] | null;
  onBack: () => void;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAdminNavigate: () => void;
}) {
  const live = Boolean(onSend);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [sentId, setSentId] = useState<number | null>(null);
  const [sendError, setSendError] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [blank, setBlank] = useState('all');
  const [detail, setDetail] = useState('');
  const [errors, setErrors] = useState<{ category?: string; detail?: string }>(
    {},
  );
  const [checked, setChecked] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const categoryRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLTextAreaElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    titleRef.current?.focus();
    window.scrollTo({ top: 0 });
  }, []);
  useEffect(() => {
    if (checked || sentId !== null || sendError) messageRef.current?.focus();
  }, [checked, sentId, sendError]);
  useHistoryLeave(leave, browsing);
  function leave(destination: () => void) {
    if (sending.current) return;
    if (
      sentId === null &&
      (detail.length > 0 || selected.length > 0 || blank !== 'all') &&
      !window.confirm(
        '報告の入力内容を破棄して移動しますか？この報告はまだ送信されていません。',
      )
    )
      return;
    destination();
  }
  function edit() {
    setChecked(false);
    setSendError('');
    setErrors({});
  }
  async function submitReport() {
    if (!onSend || sending.current || sentId !== null || !checked) return;
    sending.current = true;
    setBusy(true);
    setSendError('');
    try {
      const isFirst = question.exam_type === 'first';
      const id = await onSend({
        questionId: question.question_id,
        blankId: isFirst
          ? null
          : question.blanks.length === 1
            ? question.blanks[0].blank_id
            : blank === 'all'
              ? null
              : Number(blank),
        categories: selected,
        detail,
        examType: question.exam_type,
      });
      setSentId(id);
    } catch (error) {
      setSendError(
        error instanceof Error ? error.message : '報告を送信できませんでした。',
      );
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <div className="home-page">
      <a className="skip-link" href="#report-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="report"
        onHome={() => leave(onHome)}
        onMyPage={() => leave(onMyPage)}
        onExit={() => leave(onExit)}
        onAdminNavigate={() => leave(onAdminNavigate)}
      />
      <main id="report-main" className="home-content report-content">
        <div className="home-preview-note">
          {live ? (
            <>
              問題の報告 <span>送信した内容は管理者の報告一覧に届きます。</span>
            </>
          ) : (
            <>
              開発用プレビュー{' '}
              <span>画面確認用のため、この画面から報告は送信できません。</span>
            </>
          )}
        </div>
        {!live && (
          <p className="chart-footnote">
            <a href="/">実ログイン画面へ移動して報告する</a>
          </p>
        )}
        <div className="quiz-heading">
          <div>
            <p className="home-eyebrow">気づいたことを、よりよい学びへ。</p>
            <h1 ref={titleRef} tabIndex={-1}>
              問題の誤りを報告
            </h1>
            <p>問題や正答、解説で気になった点を教えてください。</p>
          </div>
          <Button type="button" onClick={() => leave(onBack)}>
            ← 問題に戻る
          </Button>
        </div>
        <div className="report-layout">
          <section
            className="quiz-card report-source"
            aria-labelledby="report-source-title"
          >
            <div className="quiz-meta">
              <span>
                {question.grade}級 / {formatEraYear(question.year)} /{' '}
                {question.field}
              </span>
              <span>
                問題ID：{question.question_id}
                {!live && '（サンプル）'}
              </span>
            </div>
            <h2 id="report-source-title">報告する問題</h2>
            <QuizPrompt question={question} />
            {question.diagram && <QuizDiagram />}
            <FigureList figures={question.images} alt="報告する問題の図" />
            <h3>解答</h3>
            {question.blanks.map((item) => {
              const result = results?.find(
                (row) => row.blank_id === item.blank_id,
              );
              return (
                <article className="report-answer" key={item.blank_id}>
                  <h4>
                    {question.exam_type === 'first'
                      ? '解答'
                      : `空欄（${item.label}）`}
                    {!browsing && result
                      ? result.is_correct
                        ? ' ○ 正解'
                        : ' × 不正解'
                      : ''}
                  </h4>
                  <dl>
                    {!browsing && (
                      <div>
                        <dt>あなたの解答</dt>
                        <dd>{answers[item.blank_id]?.trim() || '未回答'}</dd>
                      </div>
                    )}
                    {result && (
                      <div>
                        <dt>正答</dt>
                        <dd>{result.correct_answer}</dd>
                      </div>
                    )}
                    <AnswerAlternatives answers={result?.alt_answers} />
                  </dl>
                  <FigureList
                    figures={result?.images?.filter(
                      (image) => image.purpose !== 'alternative',
                    )}
                    alt="解答の図"
                  />
                  {!!result?.images?.some(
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
                  {result?.explanation?.trim() && (
                    <>
                      <h4>解説</h4>
                      <p>{result.explanation}</p>
                    </>
                  )}
                </article>
              );
            })}
            {!results && (
              <p className="chart-footnote">
                まだ回答していないため、正答と解説は表示していません。
              </p>
            )}
          </section>
          <section
            className="quiz-card report-form-card"
            aria-labelledby="report-form-title"
          >
            <h2 id="report-form-title">どこが気になりましたか？</h2>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                if (sending.current || sentId !== null) return;
                const next = {
                  category:
                    selected.length === 0
                      ? '報告項目を1つ以上選んでください。'
                      : undefined,
                  detail: !detail.trim()
                    ? '気になった点を入力してください。'
                    : undefined,
                };
                setErrors(next);
                if (next.category) categoryRef.current?.focus();
                else if (next.detail) detailRef.current?.focus();
                else setChecked(true);
              }}
            >
              <fieldset
                className="report-form-fields"
                disabled={busy || sentId !== null}
              >
                <legend className="visually-hidden">報告の入力と送信</legend>
                <fieldset
                  className="report-categories"
                  aria-describedby={
                    errors.category ? 'category-error' : 'category-help'
                  }
                >
                  <legend>
                    報告項目 <span className="report-required">必須</span>
                  </legend>
                  <p id="category-help">複数選択できます。</p>
                  {categories.map((category, index) => (
                    <label key={category}>
                      <input
                        type="checkbox"
                        ref={index === 0 ? categoryRef : undefined}
                        checked={selected.includes(category)}
                        onChange={(event) => {
                          edit();
                          setSelected((prev) =>
                            event.target.checked
                              ? [...prev, category]
                              : prev.filter((value) => value !== category),
                          );
                        }}
                        aria-invalid={Boolean(errors.category)}
                      />
                      {category}
                    </label>
                  ))}
                  {errors.category && (
                    <p
                      id="category-error"
                      className="report-error"
                      role="alert"
                    >
                      {errors.category}
                    </p>
                  )}
                </fieldset>
                {question.exam_type !== 'first' &&
                  question.blanks.length > 1 && (
                    <Field as="div">
                      対象の空欄
                      <Select
                        label="対象の空欄"
                        value={blank}
                        onValueChange={(value) => {
                          edit();
                          setBlank(value);
                        }}
                      >
                        <option value="all">問題全体</option>
                        {question.blanks.map((item) => (
                          <option key={item.blank_id} value={item.blank_id}>
                            空欄（{item.label}）
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                <Field htmlFor="report-detail">
                  気になった点 <span className="report-required">必須</span>
                  <AutoTextarea
                    id="report-detail"
                    ref={detailRef}
                    value={detail}
                    maxLength={1000}
                    rows={7}
                    placeholder="例：空欄（イ）の回答が正しいと思うのですが、不正解になりました。"
                    onChange={(event) => {
                      edit();
                      setDetail(event.target.value);
                    }}
                    aria-invalid={Boolean(errors.detail)}
                    aria-describedby={
                      errors.detail ? 'detail-error detail-help' : 'detail-help'
                    }
                  />
                </Field>
                <div className="report-detail-help">
                  <small id="detail-help">
                    どの部分が、どう違うと思ったかを書くと確認しやすくなります。
                  </small>
                  <span>{detail.length}/1000</span>
                </div>
                {errors.detail && (
                  <p id="detail-error" className="report-error" role="alert">
                    {errors.detail}
                  </p>
                )}
                <Button
                  variant="primary"
                  className="report-submit"
                  type="submit"
                >
                  {live
                    ? '報告内容を確認する'
                    : '報告内容を確認する（サンプル）'}
                </Button>
                {checked && sentId === null && (
                  <div
                    className="report-preview-confirmation"
                    ref={messageRef}
                    tabIndex={-1}
                    role="status"
                  >
                    <strong>
                      入力内容を確認できました。まだ送信されていません。
                    </strong>
                    {!live && (
                      <p>
                        このサンプルからは送信できません。実ログイン後の問題画面で報告してください。
                      </p>
                    )}
                    <dl>
                      <div>
                        <dt>報告項目</dt>
                        <dd>{selected.join('・')}</dd>
                      </div>
                      {question.exam_type !== 'first' && (
                        <div>
                          <dt>対象</dt>
                          <dd>
                            {question.blanks.length === 1
                              ? `空欄（${question.blanks[0].label}）`
                              : blank === 'all'
                                ? '問題全体'
                                : `空欄（${question.blanks.find((item) => String(item.blank_id) === blank)?.label}）`}
                          </dd>
                        </div>
                      )}
                    </dl>
                    <p className="report-detail-preview">{detail.trim()}</p>
                    {sendError && (
                      <p role="alert" className="report-error">
                        {sendError} 入力内容は残っています。
                      </p>
                    )}
                    {live && (
                      <div className="question-editor-actions">
                        <Button
                          variant="primary"
                          type="button"
                          onClick={() => void submitReport()}
                        >
                          {busy ? '送信中…' : 'この内容で送信する'}
                        </Button>
                        <Button type="button" onClick={edit}>
                          入力を見直す
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </fieldset>
            </form>
            {sentId !== null && (
              <div
                className="report-preview-confirmation"
                role="status"
                ref={messageRef}
                tabIndex={-1}
              >
                <strong>報告を送信しました。ありがとうございます！</strong>
                <p>受付番号：{sentId}。管理者が内容を確認します。</p>
                <Button variant="primary" type="button" onClick={onBack}>
                  問題に戻る
                </Button>
              </div>
            )}
            <div className="report-cheer">
              <LocalImage
                filename="mascot.png"
                alt="マスコット"
                className="report-mascot"
              />
              <p>
                気づいたことを教えてくれてありがとう！みんなが安心して学べるようにしていこう。
              </p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
