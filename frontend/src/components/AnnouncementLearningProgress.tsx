import {
  QuestionPrompt,
  QuestionFigures,
  QuestionChoiceImages,
  QuestionAnswerField,
} from './question';
import { Button, Dialog, DialogHeader } from './ui';
import { useEffect, useId, useRef, useState } from 'react';
import {
  getNoticeLearningProgress,
  getNoticeSubmittedAnswers,
  sendNoticeToCurrentLearners,
  type NoticeLearningProgress,
  type NoticeSubmittedAnswers,
} from '../api/announcementLearning';
import '../styles/announcement-learning-progress.css';
import '../styles/notice-actions.css';
import { dateTimeFormat } from '../utils/datetime.ts';
const statusLabel = {
  not_started: '未着手',
  in_progress: '学習中',
  completed: '完了',
};
const dateTime = (value: string) => dateTimeFormat.format(new Date(value));
export default function AnnouncementLearningProgress({
  noticeId,
}: {
  noticeId: number;
}) {
  const titleId = useId();
  const [data, setData] = useState<NoticeLearningProgress | null>(null);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [sendMessage, setSendMessage] = useState('');
  const [answers, setAnswers] = useState<NoticeSubmittedAnswers | null>(null);
  const [answerError, setAnswerError] = useState('');
  const [selection, setSelection] = useState<{
    run: string;
    name: string;
  } | null>(null);
  const answerRequest = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    let active = true;
    getNoticeLearningProgress(noticeId, page)
      .then((value) => {
        if (active) {
          setData(value);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('学習状況を取得できませんでした。');
      });
    return () => {
      active = false;
    };
  }, [noticeId, page, retry]);
  async function showAnswers(run: string, name: string) {
    const version = ++answerRequest.current;
    setSelection({ run, name });
    setAnswers(null);
    setAnswerError('');
    dialog.current?.showModal();
    try {
      const value = await getNoticeSubmittedAnswers(noticeId, run);
      if (mounted.current && version === answerRequest.current)
        setAnswers(value);
    } catch {
      if (mounted.current && version === answerRequest.current)
        setAnswerError('回答を取得できませんでした。');
    }
  }
  async function sendToCurrentLearners(count: number) {
    if (
      !window.confirm(
        `あとから学習中になった${count}人にも、このお知らせを送りますか？送った人はお知らせが見えるようになり、集計の対象にも入ります。`,
      )
    )
      return;
    setSending(true);
    setSendMessage('');
    try {
      const { added_count } = await sendNoticeToCurrentLearners(noticeId);
      if (!mounted.current) return;
      setSendMessage(`${added_count}人に送りました。`);
      reload();
    } catch (error) {
      if (mounted.current)
        setSendMessage(
          error instanceof Error ? error.message : '送れませんでした。',
        );
    } finally {
      if (mounted.current) setSending(false);
    }
  }
  function reload(next = page) {
    setData(null);
    setError('');
    setPage(next);
    setRetry((n) => n + 1);
  }
  return (
    <section
      className="announcement-learning-progress"
      aria-label="リンク学習の提出状況"
    >
      {error ? (
        <p role="alert">
          {error}
          <Button type="button" onClick={() => reload()}>
            再読み込み
          </Button>
        </p>
      ) : !data ? (
        <p role="status">学習状況を読み込み中…</p>
      ) : data.tracking_status !== 'tracked' ? (
        <p>
          {data.tracking_status === 'scheduled'
            ? '予約のお知らせです。公開開始後の初回配信時に、学習対象者が確定します。'
            : data.tracking_status === 'not_published'
              ? 'まだ配信されていないため、集計対象者は確定していません。'
              : 'このお知らせは集計開始前に配信されたため、完了人数を集計できません。'}
        </p>
      ) : (
        <>
          <p className="notice-learning-rate">
            回答率（完了率）：
            {data.target_count
              ? Math.round(
                  ((data.completed_count ?? 0) / data.target_count) * 100,
                )
              : 0}
            %（全問提出した人数で集計）
            {data.average_accuracy_rate !== null &&
              data.average_accuracy_rate !== undefined && (
                <>
                  {' '}
                  ／ 平均正答率：<strong>{data.average_accuracy_rate}%</strong>
                </>
              )}
          </p>
          <p className="notice-learning-count">
            <strong>
              完了 {data.completed_count}人 ／ 対象 {data.target_count}人
            </strong>
          </p>
          <p className="chart-footnote">
            対象は配信時点で学習中の学習者で、お知らせが見えるのも対象者だけです。あとから学習中になった人は「にも送る」で対象に加えられます。手動の確認チェックは人数に含みません。正答率は採点済み空欄（未採点の記述を除く）で計算します。
          </p>
          {sendMessage && <p role="status">{sendMessage}</p>}
          <div className="notice-progress-actions">
            <Button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              {expanded ? '対象者一覧を閉じる' : '対象者一覧・回答を表示'}
            </Button>
            <Button type="button" onClick={() => reload()}>
              学習状況を更新
            </Button>
            {(data.missing_count ?? 0) > 0 && (
              <Button
                type="button"
                disabled={sending}
                onClick={() =>
                  void sendToCurrentLearners(data.missing_count ?? 0)
                }
              >
                {sending
                  ? '送っています…'
                  : `あとから学習中になった${data.missing_count}人にも送る`}
              </Button>
            )}
          </div>
          {expanded && (
            <>
              {data.items.length === 0 ? (
                <p>対象の学習者はいません。</p>
              ) : (
                <>
                  <ul className="notice-recipient-list">
                    {data.items.map((row) => (
                      <li key={row.recipient_id}>
                        <div>
                          <strong>{row.name}</strong>
                          <span
                            className={`notice-recipient-state is-${row.status}`}
                          >
                            {statusLabel[row.status]}
                          </span>
                          <span className="notice-recipient-accuracy">
                            {row.accuracy_rate !== null &&
                            row.accuracy_rate !== undefined
                              ? `正答率：${row.accuracy_rate}%（${row.correct_count ?? 0}/${row.graded_count ?? 0}問正解${row.ungraded_count ? `・未採点${row.ungraded_count}問` : ''}）`
                              : row.ungraded_count
                                ? `正答率：採点待ち（未採点${row.ungraded_count}問）`
                                : row.status === 'in_progress'
                                  ? '正答率：解答途中'
                                  : '正答率：未解答'}
                          </span>
                          {row.completed_at && (
                            <time dateTime={row.completed_at}>
                              {dateTime(row.completed_at)}
                            </time>
                          )}
                        </div>
                        {row.latest_completed_run_id && (
                          <Button
                            variant="primary"
                            type="button"
                            className="notice-button-primary"
                            onClick={() =>
                              void showAnswers(
                                row.latest_completed_run_id!,
                                row.name,
                              )
                            }
                          >
                            回答を見る
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                  {data.total > data.per_page && (
                    <div className="notice-progress-actions">
                      <Button
                        type="button"
                        disabled={page === 1}
                        onClick={() => reload(page - 1)}
                      >
                        前の対象者
                      </Button>
                      <Button
                        type="button"
                        disabled={page * data.per_page >= data.total}
                        onClick={() => reload(page + 1)}
                      >
                        次の対象者
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
      <Dialog
        className="notice-answer-dialog"
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => {
          answerRequest.current++;
          setSelection(null);
        }}
      >
        <DialogHeader
          titleId={titleId}
          title={`${selection?.name ?? ''}さんの回答`}
          closeLabel="閉じる"
          onClose={() => dialog.current?.close()}
        />
        {answerError ? (
          <p role="alert">
            {answerError}
            <Button
              type="button"
              onClick={() => {
                if (selection) void showAnswers(selection.run, selection.name);
              }}
            >
              再読み込み
            </Button>
          </p>
        ) : !answers ? (
          <p role="status">回答を読み込み中…</p>
        ) : (
          <>
            <p>
              完了：
              <time dateTime={answers.completed_at}>
                {dateTime(answers.completed_at)}
              </time>
              （日本時間）
              {answers.accuracy_rate !== null &&
                answers.accuracy_rate !== undefined && (
                  <>
                    {' '}
                    ／ 正答率：
                    <strong>
                      {answers.accuracy_rate}%（{answers.correct_count ?? 0}/
                      {answers.graded_count ?? 0}問正解）
                    </strong>
                  </>
                )}
            </p>
            <p>最新の完了回の回答です。完了時の問題文と判定を表示します。</p>
            {answers.units.map((unit, index) => (
              <section className="notice-answer-unit" key={index}>
                <h3>
                  {unit.question.grade}級・{unit.question.year}年度・問題
                  {unit.question.number}
                </h3>
                <QuestionPrompt question={unit.question} />
                <QuestionFigures
                  figures={unit.question.images}
                  alt="問題の図"
                  hideCaption={unit.question.exam_type === 'first'}
                />
                {unit.question.blanks.map((blank) => {
                  const result = unit.results.find(
                    (r) => r.blank_id === blank.blank_id,
                  );
                  return (
                    <div className="notice-answer-blank" key={blank.blank_id}>
                      <h4>
                        空欄{blank.label}：
                        {result?.is_correct == null
                          ? '採点待ち'
                          : result.is_correct
                            ? '正解'
                            : '不正解'}
                      </h4>
                      {unit.question.exam_type === 'first' && (
                        <QuestionAnswerField
                          blank={blank}
                          numbered
                          answer={unit.answers[String(blank.blank_id)] ?? ''}
                          disabled
                          onChange={() => {}}
                        />
                      )}
                      <dl>
                        <dt>回答</dt>
                        <dd>
                          {unit.answers[String(blank.blank_id)] || '（無回答）'}
                          <QuestionChoiceImages
                            images={
                              blank.choice_images?.[
                                unit.answers[String(blank.blank_id)]
                              ]
                            }
                          />
                        </dd>
                        <dt>正答・解答例</dt>
                        <dd>
                          {result?.correct_answer}
                          <QuestionChoiceImages
                            images={
                              result
                                ? blank.choice_images?.[result.correct_answer]
                                : undefined
                            }
                          />
                        </dd>
                      </dl>
                      {result?.explanation && (
                        <p className="notice-content">{result.explanation}</p>
                      )}
                      <QuestionFigures
                        figures={result?.images}
                        alt="解説の図"
                      />
                    </div>
                  );
                })}
              </section>
            ))}
          </>
        )}
      </Dialog>
    </section>
  );
}
