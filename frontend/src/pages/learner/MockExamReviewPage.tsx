import { useEffect, useRef, useState } from 'react';
import {
  getReviews,
  submitReviews,
  type PeerReview,
  type ReviewDraft,
  type LearnerReviewTotal,
} from '../../api/mockExamAttempts';
import LearnerHeader from '../../components/LearnerHeader';
import PeerAnswer from '../../components/PeerAnswer';
import {
  changeReviewDraft,
  filterReviewsByLearner,
  groupReviewsByLearner,
  reviewKey as keyOf,
  reviewStatusText,
} from './reviewDrafts';
import { useHistoryLeave } from '../../navigation/usePageRoute';
import '../../styles/mock-exam-settings.css';
import '../../styles/mock-feedback.css';
import { AutoTextarea, Button, Field, Select } from '../../components/ui';
import { REVIEW_STATUS } from '../../components/reviewWords';
import { dateTimeFormat } from '../../utils/datetime.ts';

const reviewDateTime = dateTimeFormat;

export default function MockExamReviewPage(props: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  /** 管理者メニューから開いたときの戻り先（あれば「管理者メニューへ」を出す） */
  onAdminMenu?: () => void;
}) {
  const [items, setItems] = useState<PeerReview[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('pending');
  const [selectedUserKey, setSelectedUserKey] = useState('all');
  const [learnerTotals, setLearnerTotals] = useState<LearnerReviewTotal[]>([]);
  // 回答者は API で絞る（表示中の20件だけで数えない）。匿名の回答者は今の表示の中で絞る
  const selectedLearnerId = selectedUserKey.startsWith('user:')
    ? Number(selectedUserKey.slice(5))
    : null;
  const [activeReviewKey, setActiveReviewKey] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [drafts, setDrafts] = useState<Record<string, ReviewDraft>>({});
  const entries = Object.values(drafts);
  const learnerGroups = groupReviewsByLearner(items);
  const effectiveUserKey =
    selectedUserKey === 'all' ||
    selectedLearnerId !== null ||
    learnerGroups.some((group) => group.userKey === selectedUserKey)
      ? selectedUserKey
      : 'all';
  const anonymousGroups = learnerGroups.filter(
    (group) => group.learnerUserId === null,
  );
  const filteredItems = filterReviewsByLearner(items, effectiveUserKey);
  const activeIndex = activeReviewKey
    ? filteredItems.findIndex((item) => keyOf(item) === activeReviewKey)
    : -1;
  const activeItem = activeIndex >= 0 ? filteredItems[activeIndex] : null;
  useEffect(() => {
    let active = true;
    getReviews(page, status, selectedLearnerId)
      .then((value) => {
        if (active) {
          setItems(value.items);
          setTotal(value.total);
          setLearnerTotals(value.learner_totals ?? []);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '回答を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, status, reload, selectedLearnerId]);
  useEffect(() => {
    if (!entries.length && !busy) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [entries.length, busy]);
  function leave(action: () => void) {
    if (working.current) return;
    if (
      entries.length &&
      !window.confirm('未送信の採点があります。送信せずに移動しますか？')
    )
      return;
    action();
  }
  useHistoryLeave(leave);
  function change(item: PeerReview, value: Partial<ReviewDraft>) {
    setNotice('');
    setDrafts((current) => changeReviewDraft(current, item, value));
  }
  async function send() {
    if (working.current || !entries.length) return;
    const incomplete = entries.find((entry) => entry.correct === undefined);
    if (incomplete) {
      setError(
        `${incomplete.item.question_title}の正誤を選んでください。まだ送信していません。`,
      );
      return;
    }
    working.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await submitReviews(entries);
      setDrafts({});
      setNotice(
        `${result.sent_count}件の採点結果をまとめて送信しました。受験者のホームに通知されます。`,
      );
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
      <main className="home-content mock-settings mock-review-page">
        <div className="mock-heading-row">
          <h1 data-page-title tabIndex={-1}>
            模擬問題・記述の採点
          </h1>
          <Button
            type="button"
            disabled={busy}
            onClick={() => leave(props.onAdminMenu ?? props.onHome)}
          >
            {props.onAdminMenu ? '← 管理者メニューへ' : 'ホームへ戻る'}
          </Button>
        </div>
        <p>
          対象ユーザと問題を選んで1問ずつ正誤とコメントを入力し、最後にまとめて送信してください。一覧や前後の問題に切り替えても未送信の入力は保持します。
        </p>
        <div className="mock-heading-row">
          <Field as="div" className="mock-review-status">
            表示
            <Select
              label="表示"
              value={status}
              disabled={busy}
              onValueChange={(value) => {
                setStatus(value);
                setActiveReviewKey(null);
                setPage(1);
                setLoading(true);
              }}
            >
              <option value="pending">{REVIEW_STATUS.pending}</option>
              <option value="reviewed">{REVIEW_STATUS.reviewed}</option>
              <option value="all">すべて</option>
            </Select>
          </Field>
          {(learnerTotals.length > 0 || anonymousGroups.length > 0) && (
            <Field as="div" className="mock-review-status">
              回答者
              <Select
                label="回答者"
                value={effectiveUserKey}
                disabled={busy}
                onValueChange={(value) => {
                  setSelectedUserKey(value);
                  setActiveReviewKey(null);
                  setPage(1);
                  setLoading(true);
                }}
              >
                <option value="all">
                  すべての回答者（
                  {learnerTotals.reduce((sum, row) => sum + row.total, 0) +
                    anonymousGroups.reduce(
                      (sum, group) => sum + group.items.length,
                      0,
                    )}
                  件）
                </option>
                {learnerTotals.map((row) => (
                  <option
                    key={row.learner_user_id}
                    value={`user:${row.learner_user_id}`}
                  >
                    {row.learner_name}（全{row.total}件／未採点
                    {row.pending_count}件）
                  </option>
                ))}
                {anonymousGroups.map((group) => (
                  <option key={group.userKey} value={group.userKey}>
                    {group.learnerName}（このページの{group.items.length}件）
                  </option>
                ))}
              </Select>
            </Field>
          )}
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
        </div>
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
        {loading && <p role="status">回答を読み込み中…</p>}
        {!loading && !filteredItems.length && (
          <p>この表示条件で確認する回答はありません。</p>
        )}
        {!loading && !activeItem && filteredItems.length > 0 && (
          <section
            className="quiz-card mock-review-request-list"
            aria-label="採点・フィードバック待ち一覧"
          >
            <div className="mock-heading-row">
              <div>
                <h2>採点・フィードバック依頼一覧</h2>
                <p>
                  ユーザまたは問題を選んで1問ずつ採点できます（表示中{' '}
                  {filteredItems.length}件）。
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                disabled={busy}
                onClick={() => setActiveReviewKey(keyOf(filteredItems[0]))}
              >
                先頭から1問ずつ採点する
              </Button>
            </div>
            <div className="mock-review-table-wrap">
              <table className="mock-review-request-table">
                <thead>
                  <tr>
                    <th scope="col">ユーザ</th>
                    <th scope="col">依頼・解答日時</th>
                    <th scope="col">問題</th>
                    <th scope="col">種別</th>
                    <th scope="col">状態</th>
                    <th scope="col">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const key = keyOf(item);
                    const draft = drafts[key];
                    return (
                      <tr key={key}>
                        <td>{item.learner_name ?? '対象者（匿名）'}</td>
                        <td>
                          {item.answered_at
                            ? reviewDateTime.format(new Date(item.answered_at))
                            : '—'}
                        </td>
                        <td>
                          <strong>{item.question_title}</strong>
                          <div className="mock-review-exam-sub">
                            {item.mock_exam_title}
                          </div>
                        </td>
                        <td>
                          {item.kind === 'experience' ? '経験記述' : '短文記述'}
                        </td>
                        <td>
                          <span
                            className={`mock-feedback-badge ${draft || item.is_correct === null ? 'is-unread' : ''}`}
                          >
                            {reviewStatusText(item, draft)}
                          </span>
                        </td>
                        <td>
                          <Button
                            type="button"
                            disabled={busy}
                            onClick={() => setActiveReviewKey(key)}
                          >
                            この問題を採点
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {activeItem &&
          (() => {
            const item = activeItem;
            const key = keyOf(item);
            const draft = drafts[key];
            const correct = draft?.correct ?? item.is_correct;
            return (
              <article className="quiz-card mock-review-card" key={key}>
                <div className="mock-heading-row mock-review-step-header">
                  <div>
                    <p className="mock-review-step-meta">
                      <strong>
                        回答者：{item.learner_name ?? '対象者（匿名）'}
                      </strong>
                      {' ／ '}
                      {item.kind === 'experience' ? '経験記述' : '短文記述'}
                      {item.answered_at &&
                        ` ／ 解答日時：${reviewDateTime.format(new Date(item.answered_at))}`}
                      {` ／ ${activeIndex + 1} / ${filteredItems.length}問`}
                    </p>
                    <h2>{item.mock_exam_title}</h2>
                    <h3>{item.question_title}</h3>
                  </div>
                  <div className="mock-review-step-actions">
                    <Button
                      type="button"
                      disabled={busy}
                      onClick={() => setActiveReviewKey(null)}
                    >
                      依頼一覧へ戻る
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || activeIndex <= 0}
                      onClick={() =>
                        setActiveReviewKey(
                          keyOf(filteredItems[activeIndex - 1]),
                        )
                      }
                    >
                      前の問題
                    </Button>
                    <Button
                      type="button"
                      disabled={busy || activeIndex >= filteredItems.length - 1}
                      onClick={() =>
                        setActiveReviewKey(
                          keyOf(filteredItems[activeIndex + 1]),
                        )
                      }
                    >
                      次の問題
                    </Button>
                  </div>
                </div>
                {item.question_text && (
                  <p className="quiz-question-text">
                    {item.question_text.replace(/\{\{([^}]+)\}\}/g, '（$1）')}
                  </p>
                )}
                {item.question_images?.map((image, index) => (
                  <img
                    key={index}
                    className="mock-review-figure"
                    src={image.url}
                    alt={image.label ?? '問題の図'}
                    loading="lazy"
                  />
                ))}
                <div className="mock-review-columns">
                  <section>
                    <h4>受験者の回答</h4>
                    <PeerAnswer answer={item.learner_answer} />
                  </section>
                  <section>
                    <h4>模範解答・採点の参考</h4>
                    <p className="quiz-question-text">{item.model_answer}</p>
                    {item.explanation && <p>{item.explanation}</p>}
                    {!!item.key_points.length && (
                      <ul>
                        {item.key_points.map((point, index) => (
                          <li key={index}>{point}</li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
                {item.can_review === false ? (
                  <p>
                    自分の回答は閲覧のみです。別の管理者に採点を依頼してください。
                  </p>
                ) : (
                  <>
                    <fieldset
                      disabled={busy || loading}
                      className="mock-review-judgment"
                    >
                      <legend>判定</legend>
                      {[true, false].map((value) => (
                        <label key={String(value)}>
                          <input
                            type="radio"
                            name={`judgment-${key}`}
                            checked={correct === value}
                            onChange={() => change(item, { correct: value })}
                          />
                          {value ? '正解' : '不正解'}
                        </label>
                      ))}
                    </fieldset>
                    <Field>
                      受験者へのコメント（任意・500文字以内・現在
                      {(draft?.comment ?? item.comment ?? '').length}文字）
                      <AutoTextarea
                        rows={3}
                        maxLength={500}
                        disabled={busy || loading}
                        value={draft?.comment ?? item.comment ?? ''}
                        onChange={(event) =>
                          change(item, { comment: event.target.value })
                        }
                      />
                    </Field>
                    {draft && (
                      <div className="mock-heading-row">
                        <span className="mock-draft-label">未送信</span>
                        <Button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            setDrafts((current) => {
                              const copy = { ...current };
                              delete copy[key];
                              return copy;
                            })
                          }
                        >
                          この入力を取り消す
                        </Button>
                      </div>
                    )}
                  </>
                )}
              </article>
            );
          })()}
        {activeItem ? (
          <div className="mock-heading-row">
            <Button
              type="button"
              disabled={busy || activeIndex <= 0}
              onClick={() =>
                setActiveReviewKey(keyOf(filteredItems[activeIndex - 1]))
              }
            >
              前の問題
            </Button>
            <span>
              {activeIndex + 1} / {filteredItems.length}問
            </span>
            <Button
              type="button"
              disabled={busy || activeIndex >= filteredItems.length - 1}
              onClick={() =>
                setActiveReviewKey(keyOf(filteredItems[activeIndex + 1]))
              }
            >
              次の問題
            </Button>
          </div>
        ) : (
          <div className="mock-heading-row">
            <Button
              type="button"
              disabled={page === 1 || busy || loading}
              onClick={() => {
                setPage((value) => value - 1);
                setActiveReviewKey(null);
                setLoading(true);
              }}
            >
              前のページ
            </Button>
            <span>{page}ページ</span>
            <Button
              type="button"
              disabled={page * 20 >= total || busy || loading}
              onClick={() => {
                setPage((value) => value + 1);
                setActiveReviewKey(null);
                setLoading(true);
              }}
            >
              次のページ
            </Button>
          </div>
        )}
        <div className="quiz-card mock-batch-footer">
          <p>
            未送信の入力：<strong>{entries.length}件</strong>
          </p>
          <Button
            type="button"
            variant="primary"
            disabled={!entries.length || busy || loading}
            onClick={() => void send()}
          >
            {busy ? '送信中…' : `${entries.length}件をまとめて送信する`}
          </Button>
        </div>
      </main>
    </div>
  );
}
