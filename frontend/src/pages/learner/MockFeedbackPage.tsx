import { useEffect, useRef, useState } from 'react';
import {
  confirmFeedbackDelivery,
  getFeedbackDeliveries,
  getFeedbackDelivery,
  type FeedbackDelivery,
  type PeerFeedback,
} from '../../api/mockExamAttempts';
import LearnerHeader from '../../components/LearnerHeader';
import FigureList from '../../components/FigureList';
import PeerAnswer from '../../components/PeerAnswer';
import '../../styles/mock-exam-settings.css';
import '../../styles/mock-feedback.css';
import { Button } from '../../components/ui';
import { dateTimeFormat } from '../../utils/datetime.ts';

const formatDate = (value: string) => dateTimeFormat.format(new Date(value));
type PageNavigation = {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
};
type FeedbackProps =
  | (PageNavigation & { embedded?: false })
  | {
      embedded: true;
      onBusyChange: (busy: boolean) => void;
      onUnreadChange: (count: number) => void;
    };

export default function MockFeedbackPage(props: FeedbackProps) {
  const onBusyChange = props.embedded ? props.onBusyChange : undefined;
  const onUnreadChange = props.embedded ? props.onUnreadChange : undefined;
  const [items, setItems] = useState<FeedbackDelivery[]>([]);
  const [selected, setSelected] = useState<FeedbackDelivery | null>(null);
  const [detail, setDetail] = useState<PeerFeedback[]>([]);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequest = useRef(0);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [page, setPage] = useState(1);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const working = useRef(false);
  useEffect(() => {
    let active = true;
    getFeedbackDeliveries(page, unreadOnly)
      .then((data) => {
        if (active) {
          setItems(data.items);
          setTotal(data.total);
          setUnread(data.unread_count);
          onUnreadChange?.(data.unread_count);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '採点結果を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, unreadOnly, reload, onUnreadChange]);
  async function openDelivery(delivery: FeedbackDelivery) {
    const request = ++detailRequest.current;
    setSelected(delivery);
    setDetail([]);
    setQuestionIndex(0);
    setDetailLoading(true);
    setError('');
    setNotice('');
    try {
      const result = await getFeedbackDelivery(delivery.delivery_id);
      if (request === detailRequest.current) setDetail(result.items);
    } catch (reason) {
      if (request === detailRequest.current)
        setError(
          reason instanceof Error
            ? reason.message
            : '採点結果を取得できませんでした。',
        );
    } finally {
      if (request === detailRequest.current) setDetailLoading(false);
    }
  }
  async function confirm() {
    if (working.current || !selected) return;
    working.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError('');
    setNotice('');
    try {
      await confirmFeedbackDelivery(selected.delivery_id, detail);
      setDetail((current) =>
        current.map((item) => ({ ...item, unread: false })),
      );
      setSelected((current) =>
        current ? { ...current, unread_count: 0 } : null,
      );
      setNotice('採点結果を確認済みにしました。');
      setLoading(true);
      setPage(1);
      setReload((value) => value + 1);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : '確認状態を保存できませんでした。',
      );
    } finally {
      working.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  const Container = props.embedded ? 'section' : 'main';
  return (
    <div className={props.embedded ? 'notice-feedback-content' : 'home-page'}>
      {!props.embedded && <LearnerHeader activePage="home" {...props} />}
      <Container
        className={
          props.embedded ? 'mock-settings' : 'home-content mock-settings'
        }
      >
        {!props.embedded && (
          <div className="mock-heading-row">
            <h1 data-page-title tabIndex={-1}>
              採点のフィードバック
            </h1>
            <Button type="button" onClick={props.onHome} disabled={busy}>
              ホームへ戻る
            </Button>
          </div>
        )}
        <p>
          自分の回答と採点コメントを確認し、次の学習に役立てましょう。未確認：
          {unread}件
        </p>
        {!selected && (
          <div className="mock-heading-row">
            <label className="mock-feedback-filter">
              <input
                type="checkbox"
                checked={unreadOnly}
                disabled={busy}
                onChange={(event) => {
                  setUnreadOnly(event.target.checked);
                  setPage(1);
                  setLoading(true);
                }}
              />
              未確認だけ表示する
            </label>
            <Button
              type="button"
              disabled={busy || loading}
              onClick={() => {
                setLoading(true);
                setReload((value) => value + 1);
              }}
            >
              再読み込み
            </Button>
          </div>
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
        {loading && <p role="status">フィードバックを読み込み中…</p>}
        {!selected && !loading && !error && !items.length && (
          <p>
            {unreadOnly
              ? '未確認の採点結果はありません。'
              : '採点結果はまだ届いていません。'}
          </p>
        )}
        {!selected && (
          <div className="mock-feedback-deliveries">
            {items.map((delivery) => (
              <article
                className="quiz-card mock-delivery-row"
                key={delivery.delivery_id}
              >
                <div>
                  <h2>{delivery.mock_exam_title}</h2>
                  <p>受け取ったフィードバック：{delivery.question_count}問</p>
                  <p>採点日時：{formatDate(delivery.reviewed_at)}</p>
                  <span
                    className={`mock-feedback-badge ${delivery.unread_count ? 'is-unread' : ''}`}
                  >
                    {delivery.unread_count ? '新着・未確認' : '確認済み'}
                  </span>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => void openDelivery(delivery)}
                >
                  フィードバックを開く
                </Button>
              </article>
            ))}
          </div>
        )}
        {selected && (
          <section className="mock-feedback-detail">
            <div className="mock-heading-row">
              <h2>{selected.mock_exam_title}</h2>
              <Button
                type="button"
                disabled={busy}
                onClick={() => {
                  detailRequest.current++;
                  setSelected(null);
                  setError('');
                }}
              >
                受け取った一覧へ戻る
              </Button>
            </div>
            {detailLoading && (
              <p role="status">問題別のフィードバックを読み込み中…</p>
            )}
            {!!detail.length && (
              <>
                <nav
                  className="mock-feedback-question-nav"
                  aria-label="フィードバックの問題"
                >
                  {detail.map((item, index) => (
                    <Button
                      type="button"
                      key={`${item.feedback_kind}:${item.feedback_id}`}
                      aria-pressed={index === questionIndex}
                      onClick={() => setQuestionIndex(index)}
                    >
                      問題{index + 1}
                    </Button>
                  ))}
                </nav>
                {detail.slice(questionIndex, questionIndex + 1).map((item) => (
                  <article
                    key={`${item.feedback_kind ?? 'peer'}:${item.feedback_id ?? item.peer_review_id}`}
                    className="quiz-card mock-feedback-card"
                  >
                    <div className="mock-heading-row">
                      <h2>{item.mock_exam_title}</h2>
                      <span
                        className={`mock-feedback-badge ${item.unread ? 'is-unread' : ''}`}
                      >
                        {item.unread ? '未確認' : '確認済み'}
                      </span>
                    </div>
                    <h3>{item.question_title}</h3>
                    <p>
                      {item.answered_at && (
                        <>
                          採点した解答：
                          <time dateTime={item.answered_at}>
                            {formatDate(item.answered_at)}
                          </time>
                          に答えたもの ／{' '}
                        </>
                      )}
                      採点日時：
                      <time dateTime={item.reviewed_at}>
                        {formatDate(item.reviewed_at)}
                      </time>
                    </p>
                    <p
                      className={`mock-feedback-result ${item.is_correct === null ? '' : item.is_correct ? 'is-correct' : 'is-incorrect'}`}
                    >
                      {item.is_correct === null
                        ? '解答を確認してください'
                        : item.is_correct
                          ? '正解'
                          : '不正解'}
                    </p>
                    {(item.question_text?.trim() ||
                      Boolean(item.question_images?.length)) && (
                      <section>
                        <h4>問題文</h4>
                        {item.question_text?.trim() && (
                          <p className="quiz-question-text">
                            {item.question_text.replace(
                              /\{\{([^}]+)\}\}/g,
                              '（$1）',
                            )}
                          </p>
                        )}
                        <FigureList
                          figures={item.question_images}
                          alt="問題の図"
                        />
                      </section>
                    )}
                    <div className="mock-review-columns">
                      <section>
                        <h4>自分の回答</h4>
                        <PeerAnswer answer={item.learner_answer} />
                      </section>
                      <section>
                        <h4>模範解答・振り返り</h4>
                        <p className="quiz-question-text">
                          {item.model_answer?.trim() ||
                            '模範解答は登録されていません。'}
                        </p>
                        {item.explanation?.trim() && (
                          <p className="quiz-question-text">
                            {item.explanation}
                          </p>
                        )}
                        {!!item.key_points?.length && (
                          <ul>
                            {item.key_points.map((point, index) => (
                              <li key={index}>{point}</li>
                            ))}
                          </ul>
                        )}
                      </section>
                    </div>
                    <section className="mock-feedback-comment">
                      <h4>採点コメント</h4>
                      <p className="quiz-question-text">
                        {item.comment ||
                          (item.feedback_kind === 'question'
                            ? '問題全体へのコメントはありません。各解答の判定・補足と解答例を確認してください。'
                            : 'コメントはありません。正誤と解答例を確認してください。')}
                      </p>
                    </section>
                  </article>
                ))}
                <div className="mock-heading-row">
                  <Button
                    type="button"
                    disabled={questionIndex === 0}
                    onClick={() => setQuestionIndex((i) => i - 1)}
                  >
                    前の問題
                  </Button>
                  <span>
                    {questionIndex + 1} / {detail.length}問
                  </span>
                  <Button
                    type="button"
                    disabled={questionIndex + 1 >= detail.length}
                    onClick={() => setQuestionIndex((i) => i + 1)}
                  >
                    次の問題
                  </Button>
                </div>
                {detail.some((item) => item.unread) && (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={busy || detailLoading}
                    onClick={() => void confirm()}
                  >
                    この採点結果を確認済みにする
                  </Button>
                )}
              </>
            )}
            {!detailLoading && error && (
              <Button type="button" onClick={() => void openDelivery(selected)}>
                再読み込み
              </Button>
            )}
          </section>
        )}
        {!selected && (
          <div className="mock-heading-row">
            <Button
              type="button"
              disabled={page === 1 || busy || loading}
              onClick={() => {
                setPage((value) => value - 1);
                setLoading(true);
              }}
            >
              前へ
            </Button>
            <span>{page}ページ</span>
            <Button
              type="button"
              disabled={page * 20 >= total || busy || loading}
              onClick={() => {
                setPage((value) => value + 1);
                setLoading(true);
              }}
            >
              次へ
            </Button>
          </div>
        )}
      </Container>
    </div>
  );
}
