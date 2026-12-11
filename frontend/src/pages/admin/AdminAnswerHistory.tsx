import { useCallback, useEffect, useState } from 'react';
import {
  ANSWER_HISTORY_PER_PAGE,
  getLearnerAnswers,
  saveLearnerWrittenFeedback,
  type AdminAnswerHistory as History,
  type AdminAnswerItem,
} from '../../api/adminAnswers';
import {
  getLearnerExperienceAnswers,
  type ExperienceAnswer,
} from '../../api/experience';
import ExperienceAnswerList from '../../components/ExperienceAnswerList';
import { AutoTextarea, Button, Field } from '../../components/ui';
import {
  QuestionChoiceImages,
  QuestionFigures,
  QuestionPrompt,
} from '../../components/question';
import { formatEraYear } from '../../utils/era';
import { REVIEW_STATUS } from '../../components/reviewWords';
import { dateTimeFormat } from '../../utils/datetime.ts';

// 表示する問題の種類。「すべて」は短文記述の表の下に経験記述の答えを並べる（F35）
type Kind = 'all' | 'short_answer' | 'first_exam' | 'experience';
const KINDS: { value: Kind; label: string }[] = [
  { value: 'all', label: 'すべて（2次）' },
  { value: 'short_answer', label: '2次試験（短文記述）' },
  { value: 'first_exam', label: '1次試験（4択問題）' },
  { value: 'experience', label: '2次試験（経験記述）' },
];

const dateTime = dateTimeFormat;

type FeedbackDraft = {
  is_correct: boolean;
  comment: string;
};

// 成績確認で1人を選んだときに出す、記述問題・1次試験で学習者が答えた内容の一覧（F24・R23）
export default function AdminAnswerHistory({
  userId,
  userName,
  role,
}: {
  userId: number;
  userName?: string;
  role: 'learner' | 'admin';
}) {
  const [kind, setKind] = useState<Kind>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(role === 'learner');
  const [reload, setReload] = useState(0);
  const [expReloadKey, setExpReloadKey] = useState(0);
  const [expAnswers, setExpAnswers] = useState<ExperienceAnswer[]>([]);
  const [editingShortId, setEditingShortId] = useState<number | null>(null);
  const [shortDrafts, setShortDrafts] = useState<Record<number, FeedbackDraft>>(
    {},
  );
  const [editingExpId, setEditingExpId] = useState<number | null>(null);
  const [expDrafts, setExpDrafts] = useState<Record<number, FeedbackDraft>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const isFirst = kind === 'first_exam';
  const displayName = userName ?? data?.name ?? `ユーザID ${userId}`;
  const loadExperience = useCallback(
    async (at: number) => {
      const result = await getLearnerExperienceAnswers(userId, at);
      setExpAnswers(result.items);
      return result;
    },
    [userId],
  );
  useEffect(() => {
    if (role !== 'learner' || kind === 'experience') return;
    let active = true;
    getLearnerAnswers(userId, page, isFirst ? 'first' : 'second')
      .then((value) => {
        if (!active) return;
        setData(value);
        setError('');
      })
      .catch((reason: unknown) => {
        if (!active) return;
        setError(
          reason instanceof Error
            ? reason.message
            : '解答の記録を取得できませんでした。',
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [userId, role, kind, page, reload, isFirst]);
  const pages = data
    ? Math.max(1, Math.ceil(data.total / ANSWER_HISTORY_PER_PAGE))
    : 1;
  function go(next: number) {
    setLoading(true);
    setPage(next);
  }
  function choose(next: Kind) {
    if (next === kind) return;
    // 種類を変えたら先頭のページから読み直す（経験記述は一覧の部品が自分で読み込む）
    if (next !== 'experience') setLoading(true);
    setKind(next);
    setPage(1);
    setNotice('');
  }
  function openShortEditor(item: AdminAnswerItem) {
    setNotice('');
    setEditingShortId(item.answer_log_id);
    setShortDrafts((current) => ({
      ...current,
      [item.answer_log_id]: current[item.answer_log_id] ?? {
        is_correct: item.is_correct ?? true,
        comment: item.peer_comment ?? '',
      },
    }));
  }
  async function saveShortFeedback(item: AdminAnswerItem) {
    const draft = shortDrafts[item.answer_log_id];
    if (!draft || savingKey) return;
    setSavingKey(`short:${item.answer_log_id}`);
    setError('');
    setNotice('');
    try {
      await saveLearnerWrittenFeedback(userId, {
        answer_log_id: item.answer_log_id,
        is_correct: draft.is_correct,
        comment: draft.comment,
        expected_reviewed_at: item.reviewed_at ?? null,
      });
      setEditingShortId(null);
      setNotice(
        `${displayName}さんの短文記述フィードバックを保存しました。本人の振り返り画面にも反映されます。`,
      );
      setLoading(true);
      setReload((value) => value + 1);
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'フィードバックを保存できませんでした。',
      );
    } finally {
      setSavingKey(null);
    }
  }
  function openExpEditor(answer: ExperienceAnswer) {
    setNotice('');
    setEditingExpId(answer.experience_answer_id);
    setExpDrafts((current) => ({
      ...current,
      [answer.experience_answer_id]: current[answer.experience_answer_id] ?? {
        is_correct: answer.peer_review?.is_correct ?? true,
        comment: answer.peer_review?.comment ?? '',
      },
    }));
  }
  async function saveExpFeedback(answer: ExperienceAnswer) {
    const draft = expDrafts[answer.experience_answer_id];
    if (!draft || savingKey) return;
    setSavingKey(`exp:${answer.experience_answer_id}`);
    setError('');
    setNotice('');
    try {
      await saveLearnerWrittenFeedback(userId, {
        experience_answer_id: answer.experience_answer_id,
        is_correct: draft.is_correct,
        comment: draft.comment,
        expected_reviewed_at: answer.peer_review?.reviewed_at ?? null,
      });
      setEditingExpId(null);
      setNotice(
        `${displayName}さんの経験記述（${answer.title}）へのフィードバックを保存しました。本人の振り返り画面にも反映されます。`,
      );
      setExpReloadKey((value) => value + 1);
    } catch (reason: unknown) {
      setError(
        reason instanceof Error
          ? reason.message
          : '経験記述のフィードバックを保存できませんでした。',
      );
    } finally {
      setSavingKey(null);
    }
  }
  return (
    <section
      className="mypage-records answer-history"
      aria-labelledby="answer-history-title"
    >
      <div className="mypage-record-heading">
        <h2 id="answer-history-title">
          {displayName}さんの振り返り・解答の記録（2次記述・1次4択）
        </h2>
      </div>
      {role !== 'learner' ? (
        <p className="empty-records">
          管理者の解答の記録は表示しません。学習者を選ぶと、解答履歴を確認できます。
        </p>
      ) : (
        <>
          <p>
            <strong>対象ユーザ：{displayName}さん</strong> ／
            学習者が答えた内容・問題文と判定・フィードバックを確認し、管理者からフィードバックを入力・更新できます。
          </p>
          <div
            className="answer-history-kinds"
            role="group"
            aria-label="表示する問題種別"
          >
            {KINDS.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={kind === item.value}
                disabled={loading}
                onClick={() => choose(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {notice && (
            <p className="written-notice" role="status">
              {notice}
            </p>
          )}
          {kind === 'experience' ? (
            <>
              <ExperienceAnswerList
                key={userId}
                load={loadExperience}
                reloadKey={expReloadKey}
                emptyMessage="まだ経験記述の答えがありません。"
              />
              <AdminExperienceFeedbackControls
                answers={expAnswers}
                editingId={editingExpId}
                drafts={expDrafts}
                savingKey={savingKey}
                onOpen={openExpEditor}
                onCancel={() => setEditingExpId(null)}
                onChange={(id, patch) =>
                  setExpDrafts((current) => ({
                    ...current,
                    [id]: {
                      ...(current[id] ?? { is_correct: true, comment: '' }),
                      ...patch,
                    },
                  }))
                }
                onSave={(answer) => void saveExpFeedback(answer)}
              />
            </>
          ) : (
            <>
              {loading && <p role="status">解答の記録を読み込んでいます…</p>}
              {error && (
                <div role="alert">
                  {error}
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setLoading(true);
                      setReload((value) => value + 1);
                    }}
                  >
                    再読み込み
                  </Button>
                </div>
              )}
              {!loading && !error && data && data.items.length === 0 && (
                <p className="empty-records">
                  {isFirst
                    ? 'まだ1次試験（4択問題）の解答の記録がありません。'
                    : 'まだ記述問題の解答の記録がありません。'}
                </p>
              )}
              {!error && data && data.items.length > 0 && (
                <>
                  <div className="answer-history-table">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">解答日時</th>
                          <th scope="col">問題</th>
                          <th scope="col">
                            {isFirst ? '選んだ選択肢' : '書いた答え'}
                          </th>
                          <th scope="col">正答</th>
                          <th scope="col">結果・フィードバック</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.items.map((item) => {
                          const isEditing =
                            !isFirst && editingShortId === item.answer_log_id;
                          const draft = shortDrafts[item.answer_log_id];
                          return (
                            <tr key={item.answer_log_id}>
                              <td>
                                {dateTime.format(new Date(item.answered_at))}
                                {item.review_requested_at && (
                                  <div className="answer-history-field">
                                    採点依頼日時：
                                    {dateTime.format(
                                      new Date(item.review_requested_at),
                                    )}
                                  </div>
                                )}
                              </td>
                              <td>
                                {item.grade}級 {formatEraYear(item.year)} 問題
                                {item.number}{' '}
                                {isFirst ? item.label : `空欄${item.label}`}
                                <span className="answer-history-field">
                                  {item.field}
                                </span>
                                <HistoryProblem item={item} />
                              </td>
                              <td className="answer-history-text">
                                {item.answer || (
                                  <span className="answer-history-empty">
                                    （無解答）
                                  </span>
                                )}
                              </td>
                              <td className="answer-history-text">
                                {item.correct_answer || (
                                  <span className="answer-history-empty">
                                    （未登録）
                                  </span>
                                )}
                              </td>
                              <td className="answer-history-feedback-cell">
                                <div>
                                  <span
                                    className={
                                      item.is_correct === null
                                        ? 'answer-history-result is-pending'
                                        : item.is_correct
                                          ? 'answer-history-result is-correct'
                                          : 'answer-history-result'
                                    }
                                  >
                                    {item.is_correct === null
                                      ? REVIEW_STATUS.pending
                                      : item.is_correct
                                        ? '正解'
                                        : '不正解'}
                                  </span>
                                  {item.peer_comment && (
                                    <p className="experience-review-comment">
                                      {item.peer_comment}
                                    </p>
                                  )}
                                </div>
                                {!isFirst &&
                                  (isEditing && draft ? (
                                    <div className="admin-feedback-editor">
                                      <fieldset
                                        disabled={Boolean(savingKey)}
                                        className="admin-feedback-judgment"
                                      >
                                        <legend>判定</legend>
                                        {[true, false].map((val) => (
                                          <label key={String(val)}>
                                            <input
                                              type="radio"
                                              name={`short-judge-${item.answer_log_id}`}
                                              checked={draft.is_correct === val}
                                              onChange={() =>
                                                setShortDrafts((curr) => ({
                                                  ...curr,
                                                  [item.answer_log_id]: {
                                                    ...draft,
                                                    is_correct: val,
                                                  },
                                                }))
                                              }
                                            />
                                            {val ? '正解' : '不正解'}
                                          </label>
                                        ))}
                                      </fieldset>
                                      <Field>
                                        フィードバックコメント
                                        <AutoTextarea
                                          rows={2}
                                          maxLength={500}
                                          disabled={Boolean(savingKey)}
                                          value={draft.comment}
                                          onChange={(event) =>
                                            setShortDrafts((curr) => ({
                                              ...curr,
                                              [item.answer_log_id]: {
                                                ...draft,
                                                comment: event.target.value,
                                              },
                                            }))
                                          }
                                        />
                                      </Field>
                                      <div className="experience-form-actions">
                                        <Button
                                          type="button"
                                          variant="primary"
                                          disabled={Boolean(savingKey)}
                                          onClick={() =>
                                            void saveShortFeedback(item)
                                          }
                                        >
                                          {savingKey ===
                                          `short:${item.answer_log_id}`
                                            ? '保存中…'
                                            : 'フィードバックを保存'}
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="secondary"
                                          disabled={Boolean(savingKey)}
                                          onClick={() =>
                                            setEditingShortId(null)
                                          }
                                        >
                                          キャンセル
                                        </Button>
                                      </div>
                                    </div>
                                  ) : (
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      onClick={() => openShortEditor(item)}
                                    >
                                      {item.peer_comment ||
                                      item.review_type === 'peer'
                                        ? 'フィードバックを編集'
                                        : 'フィードバックを入力'}
                                    </Button>
                                  ))}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="answer-history-pager">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={loading || page <= 1}
                      onClick={() => go(page - 1)}
                    >
                      ← 新しい記録
                    </Button>
                    <span role="status">
                      {page} / {pages}ページ（全{data.total}件）
                    </span>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={loading || page >= pages}
                      onClick={() => go(page + 1)}
                    >
                      古い記録 →
                    </Button>
                  </div>
                </>
              )}
              {kind === 'all' && (
                <>
                  <h3 className="written-subtitle">経験記述</h3>
                  <ExperienceAnswerList
                    key={userId}
                    load={loadExperience}
                    reloadKey={expReloadKey}
                    emptyMessage="まだ経験記述の答えがありません。"
                  />
                  <AdminExperienceFeedbackControls
                    answers={expAnswers}
                    editingId={editingExpId}
                    drafts={expDrafts}
                    savingKey={savingKey}
                    onOpen={openExpEditor}
                    onCancel={() => setEditingExpId(null)}
                    onChange={(id, patch) =>
                      setExpDrafts((current) => ({
                        ...current,
                        [id]: {
                          ...(current[id] ?? {
                            is_correct: true,
                            comment: '',
                          }),
                          ...patch,
                        },
                      }))
                    }
                    onSave={(answer) => void saveExpFeedback(answer)}
                  />
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function AdminExperienceFeedbackControls({
  answers,
  editingId,
  drafts,
  savingKey,
  onOpen,
  onCancel,
  onChange,
  onSave,
}: {
  answers: ExperienceAnswer[];
  editingId: number | null;
  drafts: Record<number, FeedbackDraft>;
  savingKey: string | null;
  onOpen: (answer: ExperienceAnswer) => void;
  onCancel: () => void;
  onChange: (id: number, patch: Partial<FeedbackDraft>) => void;
  onSave: (answer: ExperienceAnswer) => void;
}) {
  if (!answers.length) return null;
  return (
    <section
      className="admin-exp-feedback-panel"
      aria-label="経験記述への管理者フィードバック入力"
    >
      <h4>経験記述への管理者フィードバック入力</h4>
      <ul className="admin-exp-feedback-list">
        {answers.map((answer) => {
          const isEditing = editingId === answer.experience_answer_id;
          const draft = drafts[answer.experience_answer_id];
          return (
            <li
              key={answer.experience_answer_id}
              className="admin-exp-feedback-item"
            >
              <div className="admin-exp-feedback-row">
                <span>
                  <strong>
                    {answer.title}（{answer.grade}級）
                  </strong>{' '}
                  ／ 更新日時：{dateTime.format(new Date(answer.updated_at))}
                </span>
                {!isEditing && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => onOpen(answer)}
                  >
                    {answer.peer_review
                      ? 'フィードバックを編集'
                      : 'フィードバックを入力'}
                  </Button>
                )}
              </div>
              {isEditing && draft && (
                <div className="admin-feedback-editor">
                  <fieldset
                    disabled={Boolean(savingKey)}
                    className="admin-feedback-judgment"
                  >
                    <legend>判定</legend>
                    {[true, false].map((val) => (
                      <label key={String(val)}>
                        <input
                          type="radio"
                          name={`exp-judge-${answer.experience_answer_id}`}
                          checked={draft.is_correct === val}
                          onChange={() =>
                            onChange(answer.experience_answer_id, {
                              is_correct: val,
                            })
                          }
                        />
                        {val ? '正解' : '不正解'}
                      </label>
                    ))}
                  </fieldset>
                  <Field>
                    フィードバックコメント
                    <AutoTextarea
                      rows={3}
                      maxLength={500}
                      disabled={Boolean(savingKey)}
                      value={draft.comment}
                      onChange={(event) =>
                        onChange(answer.experience_answer_id, {
                          comment: event.target.value,
                        })
                      }
                    />
                  </Field>
                  <div className="experience-form-actions">
                    <Button
                      type="button"
                      variant="primary"
                      disabled={Boolean(savingKey)}
                      onClick={() => onSave(answer)}
                    >
                      {savingKey === `exp:${answer.experience_answer_id}`
                        ? '保存中…'
                        : 'フィードバックを保存'}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={Boolean(savingKey)}
                      onClick={onCancel}
                    >
                      キャンセル
                    </Button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function HistoryProblem({ item }: { item: AdminAnswerItem }) {
  return (
    <details className="written-question-details">
      <summary>問題文を見る</summary>
      {item.question_text === undefined ? (
        <p>問題文を取得できませんでした。画面を再読み込みしてください。</p>
      ) : (
        <>
          <QuestionPrompt
            question={{
              question_id: item.question_id,
              grade: item.grade,
              year: item.year,
              number: item.number,
              field: item.field,
              text: item.question_text,
              diagram: false,
              blanks: [],
              sub_questions: item.sub_question_text
                ? [
                    {
                      number: item.sub_question_number ?? 0,
                      text: item.sub_question_text,
                    },
                  ]
                : [],
            }}
          />
          <QuestionFigures figures={item.question_images} alt="問題の図" />
          {item.question_choices?.length ? (
            <ul className="written-question-choices">
              {item.question_choices.map((choice) => (
                <li key={choice}>
                  <p>{choice}</p>
                  <QuestionChoiceImages
                    images={item.question_choice_images?.[choice]}
                  />
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
      <p className="chart-footnote">問題文は現在の登録内容です。</p>
    </details>
  );
}
