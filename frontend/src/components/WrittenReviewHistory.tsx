import { useEffect, useRef, useState } from 'react';
import {
  getReviewHistory,
  type ReviewEntry,
  type ReviewHistory,
  type ReviewKind,
} from '../api/writtenReview';
import type { ExperienceAnswer } from '../api/experience';
import { requestExperienceReview } from '../api/experienceQuestions';
import { usePageRoute } from '../navigation/usePageRoute';
import { Button, Select } from './ui';
import {
  QuestionPrompt,
  QuestionFigures,
  QuestionChoiceImages,
} from './question';
import ExperiencePaper from './ExperiencePaper';
import { formatEraYear } from '../utils/era';
import { REVIEW_REQUEST, REVIEW_STATUS } from './reviewWords';
import { dateTimeFormat } from '../utils/datetime.ts';

const dateTime = dateTimeFormat;
const entryId = (item: ReviewEntry) =>
  item.kind === 'experience' ? item.experience_answer_id : item.answer_log_id;
const titleOf = (item: ReviewEntry) =>
  item.kind === 'experience'
    ? `${item.title}（${item.grade}級）`
    : `${item.grade}級 ${formatEraYear(item.year)} 問題${item.number} ${item.label}`;
const resultOf = (item: ReviewEntry) =>
  item.kind === 'experience'
    ? (item.peer_review?.is_correct ?? null)
    : item.is_correct;

export default function WrittenReviewHistory({
  kind,
  reloadKey = 0,
  onEdit,
}: {
  kind: ReviewKind;
  reloadKey?: number;
  onEdit?: (item: ExperienceAnswer) => void;
}) {
  const { location, go } = usePageRoute();
  const query = location.split('?')[1] ?? '';
  const params = new URLSearchParams(query);
  const detail = params.has('answer');
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ReviewHistory;
  } | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [sending, setSending] = useState(false);
  const requestBusy = useRef(false);
  const [requestNotice, setRequestNotice] = useState('');
  async function sendReview(item: ExperienceAnswer) {
    if (
      requestBusy.current ||
      !window.confirm(
        REVIEW_REQUEST.confirm(
          '解答',
          '依頼したあとは、この解答を書き直せません。',
        ),
      )
    )
      return;
    requestBusy.current = true;
    setSending(true);
    setRequestNotice('');
    try {
      await requestExperienceReview(item);
      setRequestNotice(REVIEW_REQUEST.done);
      setRetry((value) => value + 1);
    } catch (reason) {
      setRequestNotice(
        reason instanceof Error ? reason.message : REVIEW_REQUEST.failed,
      );
    } finally {
      requestBusy.current = false;
      setSending(false);
    }
  }
  const heading = useRef<HTMLHeadingElement>(null);
  const key = `${kind}:${query}:${reloadKey}:${retry}`;
  const data = loaded?.key === key ? loaded.data : null;
  useEffect(() => {
    let active = true;
    const request = new URLSearchParams({ kind });
    if (detail)
      request.set('answer_id', new URLSearchParams(query).get('answer') ?? '');
    else
      for (const name of ['page', 'grade', 'year', 'feedback', 'result']) {
        const value = new URLSearchParams(query).get(name);
        if (value) request.set(name, value);
      }
    getReviewHistory(request)
      .then((value) => {
        if (!active) return;
        setLoaded({ key, data: value });
        setError('');
      })
      .catch((reason: unknown) => {
        if (active) {
          setLoaded({
            key,
            data: { items: [], total: 0, page: 1, per_page: 10, years: [] },
          });
          setError(
            reason instanceof Error
              ? reason.message
              : '履歴を取得できませんでした。',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [kind, query, detail, key]);
  useEffect(() => {
    if (!data) return;
    if (detail) heading.current?.focus();
    else {
      const y = sessionStorage.getItem(`written-review-scroll:${location}`);
      if (y !== null) {
        window.scrollTo(0, Number(y));
        sessionStorage.removeItem(`written-review-scroll:${location}`);
      }
    }
  }, [data, detail, location]);
  function change(name: string, value: string) {
    const next = new URLSearchParams(query);
    if (value) next.set(name, value);
    else next.delete(name);
    if (name !== 'page') next.delete('page');
    next.delete('answer');
    next.set('kind', kind);
    go(`/written-review?${next}`);
  }
  const listParams = new URLSearchParams(query);
  listParams.delete('answer');
  const listPath = `/written-review?${listParams}`;
  return (
    <section className="mypage-records" aria-label="解答履歴">
      {requestNotice && <p role="status">{requestNotice}</p>}
      {detail ? (
        <>
          <Button onClick={() => go(listPath)}>← 振り返り一覧へ</Button>
          <h2 ref={heading} tabIndex={-1}>
            問題と解答の振り返り
          </h2>
          <p>
            保存した解答を表示しています。閲覧しても解答回数・成績は変わりません。
          </p>
        </>
      ) : (
        <>
          <div
            className="written-review-filters"
            role="group"
            aria-label="解答履歴の絞り込み"
          >
            <Select
              label="フィードバック"
              value={params.get('feedback') ?? 'all'}
              onValueChange={(v) => change('feedback', v)}
            >
              <option value="all">すべて</option>
              <option value="yes">あり</option>
              <option value="no">なし</option>
            </Select>
            <Select
              label="判定"
              value={params.get('result') ?? 'all'}
              onValueChange={(v) => change('result', v)}
            >
              <option value="all">すべて</option>
              <option value="correct">正解</option>
              <option value="incorrect">不正解</option>
              <option value="pending">{REVIEW_STATUS.pending}</option>
            </Select>
            <Select
              label="級"
              value={params.get('grade') ?? ''}
              onValueChange={(v) => change('grade', v)}
            >
              <option value="">すべて</option>
              <option value="1">1級</option>
              <option value="2">2級</option>
            </Select>
            {(kind !== 'experience' ||
              Boolean(data?.years.length) ||
              params.has('year')) && (
              <Select
                label="年度"
                value={params.get('year') ?? ''}
                onValueChange={(v) => change('year', v)}
              >
                <option value="">すべての年度</option>
                {[
                  ...new Set([
                    ...(data?.years ?? []),
                    ...(params.get('year') ? [Number(params.get('year'))] : []),
                  ]),
                ]
                  .sort((a, b) => b - a)
                  .map((year) => (
                    <option key={year} value={year}>
                      {formatEraYear(year)}
                    </option>
                  ))}
              </Select>
            )}
            <Button onClick={() => go(`/written-review?kind=${kind}`)}>
              絞り込みをリセット
            </Button>
          </div>
          {kind === 'experience' && !data?.years.length && (
            <p className="chart-footnote">
              年度のないひな形の解答は、年度を指定すると表示されません。
            </p>
          )}
          <p className="chart-footnote">
            フィードバック「あり」は、採点者による判定が届いている解答です。コメントなしの採点も含みます。
          </p>
        </>
      )}
      {!data ? (
        <p role="status">解答履歴を読み込んでいます…</p>
      ) : error ? (
        <div role="alert">
          {error}
          <Button onClick={() => setRetry((v) => v + 1)}>再読み込み</Button>
        </div>
      ) : (
        <>
          {data.items.length === 0 ? (
            <p className="empty-records">
              条件に一致する解答履歴はありません。
            </p>
          ) : (
            <>
              {!detail && <p role="status">全{data.total}件</p>}
              <ul className="experience-answer-list">
                {data.items.map((item) => (
                  <li
                    className="experience-answer"
                    key={`${item.kind}:${entryId(item)}`}
                  >
                    <h3>{titleOf(item)}</h3>
                    <p>
                      {dateTime.format(
                        new Date(
                          item.kind === 'experience'
                            ? item.updated_at
                            : item.answered_at,
                        ),
                      )}
                    </p>
                    {detail ? (
                      <ReviewProblem item={item} />
                    ) : (
                      <a
                        className="ui-button ui-button--secondary"
                        href={`${listPath}&answer=${entryId(item)}`}
                        onClick={(event) => {
                          if (
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          )
                            return;
                          event.preventDefault();
                          sessionStorage.setItem(
                            `written-review-scroll:${location}`,
                            String(window.scrollY),
                          );
                          go(`${listPath}&answer=${entryId(item)}`);
                        }}
                      >
                        問題を見る
                      </a>
                    )}
                    <h4>自分の解答</h4>
                    {item.kind === 'experience' ? (
                      <dl>
                        {item.sections.map((section, index) => (
                          <div key={index}>
                            <dt>{section.label}</dt>
                            <dd>{item.answers[index] || '（未記入）'}</dd>
                          </div>
                        ))}
                      </dl>
                    ) : (
                      <p className="answer-history-text">
                        {item.answer || '（無解答）'}
                      </p>
                    )}
                    <p
                      className={`written-badge ${resultOf(item) === null ? 'is-pending' : resultOf(item) ? 'is-correct' : 'is-incorrect'}`}
                    >
                      判定：
                      {resultOf(item) === null
                        ? item.kind === 'experience' &&
                          item.mock_exam_id === null &&
                          !item.review_requested_at
                          ? REVIEW_STATUS.draft
                          : REVIEW_STATUS.pending
                        : resultOf(item)
                          ? '正解'
                          : '不正解'}
                    </p>
                    <ReviewFeedback item={item} />
                    {item.kind === 'experience' &&
                      item.mock_exam_id === null &&
                      !item.review_requested_at &&
                      !item.peer_review && (
                        <Button
                          disabled={sending}
                          onClick={() => void sendReview(item)}
                        >
                          {sending
                            ? REVIEW_REQUEST.sending
                            : REVIEW_REQUEST.button}
                        </Button>
                      )}
                    {((item.kind === 'experience' &&
                      item.review_requested_at) ||
                      (item.kind === 'second' && item.review_requested_at)) && (
                      <p>
                        採点依頼日時：
                        {dateTime.format(new Date(item.review_requested_at))}
                      </p>
                    )}
                    {item.kind === 'experience' &&
                      onEdit &&
                      !item.peer_review &&
                      !item.review_requested_at &&
                      !detail && (
                        <Button onClick={() => onEdit(item)}>書き直す</Button>
                      )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {!detail && data.total > data.per_page && (
            <div className="answer-history-pager">
              <Button
                disabled={data.page <= 1}
                onClick={() => change('page', String(data.page - 1))}
              >
                ← 新しい記録
              </Button>
              <span role="status">
                {data.page} / {Math.ceil(data.total / data.per_page)}ページ（全
                {data.total}件）
              </span>
              <Button
                disabled={data.page * data.per_page >= data.total}
                onClick={() => change('page', String(data.page + 1))}
              >
                古い記録 →
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ReviewFeedback({ item }: { item: ReviewEntry }) {
  const review =
    item.kind === 'experience'
      ? item.peer_review
      : item.review_type === 'peer'
        ? { comment: item.peer_comment, reviewed_at: item.reviewed_at }
        : null;
  return (
    <section className="experience-feedback" aria-label="採点フィードバック">
      <h4>採点フィードバック</h4>
      {review ? (
        <>
          {review.reviewed_at && (
            <p>採点日時：{dateTime.format(new Date(review.reviewed_at))}</p>
          )}
          <p className="experience-review-comment">
            {review.comment || '採点者からのコメントはありません。'}
          </p>
        </>
      ) : (
        <p>
          {resultOf(item) === null
            ? item.kind === 'experience' &&
              item.mock_exam_id === null &&
              !item.review_requested_at
              ? `${REVIEW_STATUS.draft}です。採点を希望するときは「${REVIEW_REQUEST.button}」を押してください。`
              : '採点後に判定とコメントが表示されます。'
            : '採点者からのフィードバックはありません。'}
        </p>
      )}
    </section>
  );
}

function ReviewProblem({ item }: { item: ReviewEntry }) {
  if (item.kind === 'experience')
    return (
      <>
        <QuestionFigures figures={item.problem_images} alt="経験記述問題の図" />
        <ExperiencePaper
          document={item.document}
          sections={item.sections}
          renderSection={(section, index) => (
            <div key={index}>
              <strong>{section.label}</strong>
              <p className="quiz-question-text">{section.hint}</p>
            </div>
          )}
        />
      </>
    );
  if (item.question_text === undefined)
    return <p role="alert">問題文を取得できませんでした。</p>;
  return (
    <div className="written-review-problem">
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
      <p className="chart-footnote">問題文は現在の登録内容です。</p>
    </div>
  );
}
