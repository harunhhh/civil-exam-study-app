import { Button } from './ui';
import ExperiencePaper from './ExperiencePaper';
import { useEffect, useState } from 'react';
import {
  EXPERIENCE_ANSWERS_PER_PAGE,
  type ExperienceAnswer,
  type ExperienceAnswerPage,
} from '../api/experience';
import '../styles/written-answers.css';
import { REVIEW_STATUS } from './reviewWords';
import { dateTimeFormat } from '../utils/datetime.ts';

const dateTime = dateTimeFormat;

// 経験記述の答えの一覧（F35）。学習者の振り返り（S07）と、管理者の成績確認で使う
export default function ExperienceAnswerList({
  load,
  emptyMessage,
  onEdit,
  reloadKey = 0,
}: {
  load: (page: number) => Promise<ExperienceAnswerPage>;
  emptyMessage: string;
  // 渡したときだけ「書き直す」を出す（本人の振り返り）
  onEdit?: (answer: ExperienceAnswer) => void;
  reloadKey?: number;
}) {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ExperienceAnswerPage | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    load(page)
      .then((value) => {
        if (!active) return;
        setData(value);
        setError('');
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '経験記述の答えを取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [load, page, retry, reloadKey]);
  if (error)
    return (
      <div role="alert">
        {error}
        <Button
          type="button"
          onClick={() => {
            setError('');
            setRetry((value) => value + 1);
          }}
        >
          再読み込み
        </Button>
      </div>
    );
  if (!data) return <p role="status">経験記述の答えを読み込んでいます…</p>;
  if (data.items.length === 0)
    return <p className="empty-records">{emptyMessage}</p>;
  const pages = Math.max(
    1,
    Math.ceil(data.total / EXPERIENCE_ANSWERS_PER_PAGE),
  );
  return (
    <>
      <ul className="experience-answer-list">
        {data.items.map((answer) => (
          <li key={answer.experience_answer_id} className="experience-answer">
            <div className="experience-answer-heading">
              <h3>
                {answer.title}（{answer.grade}級）
              </h3>
              {answer.mock_exam_id !== null && (
                <span className="written-badge">模擬試験</span>
              )}
              <ReviewBadge answer={answer} />
            </div>
            <p className="experience-answer-date">
              {answer.created_at === answer.updated_at
                ? `書いた日時：${dateTime.format(new Date(answer.created_at))}`
                : `書き直した日時：${dateTime.format(new Date(answer.updated_at))}`}
            </p>
            {answer.review_requested_at && (
              <p className="experience-answer-date">
                採点依頼日時：
                {dateTime.format(new Date(answer.review_requested_at))}
              </p>
            )}
            <details className="written-question-details">
              <summary>問題文を見る</summary>
              <ExperiencePaper
                document={answer.document}
                sections={answer.sections}
                renderSection={(section, index) => (
                  <div key={index}>
                    <strong>{section.label}</strong>
                    {section.hint && (
                      <p className="quiz-question-text">{section.hint}</p>
                    )}
                  </div>
                )}
              />
            </details>
            <dl>
              {answer.sections.map((section, index) => (
                <div key={index}>
                  <dt>{section.label}</dt>
                  <dd>
                    {answer.answers[index]?.trim() ? (
                      answer.answers[index]
                    ) : (
                      <span className="answer-history-empty">（未記入）</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <section
              className="experience-feedback"
              aria-label="採点フィードバック"
            >
              <h4>採点フィードバック</h4>
              {answer.peer_review ? (
                <>
                  <p>
                    判定：{answer.peer_review.is_correct ? '正解' : '不正解'}
                  </p>
                  <p>
                    採点日時：
                    {dateTime.format(new Date(answer.peer_review.reviewed_at))}
                  </p>
                  <p className="experience-review-comment">
                    {answer.peer_review.comment ||
                      '採点者からのコメントはありません。'}
                  </p>
                </>
              ) : (
                <p>
                  {answer.mock_exam_id !== null || answer.review_requested_at
                    ? `${REVIEW_STATUS.pending}（依頼済み）です。採点後に判定とコメントが表示されます。`
                    : '個人練習の記録です。採点者による判定・コメントはありません。'}
                </p>
              )}
            </section>
            {onEdit && !answer.peer_review && !answer.review_requested_at && (
              <Button type="button" onClick={() => onEdit(answer)}>
                書き直す
              </Button>
            )}
          </li>
        ))}
      </ul>
      {pages > 1 && (
        <div className="answer-history-pager">
          <Button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
          >
            ← 新しい記録
          </Button>
          <span role="status">
            {page} / {pages}ページ（全{data.total}件）
          </span>
          <Button
            type="button"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
          >
            古い記録 →
          </Button>
        </div>
      )}
    </>
  );
}

function ReviewBadge({ answer }: { answer: ExperienceAnswer }) {
  if (answer.peer_review)
    return (
      <span
        className={`written-badge ${answer.peer_review.is_correct ? 'is-correct' : 'is-incorrect'}`}
      >
        相互採点：{answer.peer_review.is_correct ? '正解' : '不正解'}
      </span>
    );
  if (answer.mock_exam_id !== null || answer.review_requested_at)
    return (
      <span className="written-badge is-pending">{REVIEW_STATUS.pending}</span>
    );
  return null;
}
