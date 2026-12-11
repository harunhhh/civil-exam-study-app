import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client';
import type {
  AnnouncementQuestionSelection,
  NoticeReviewerAssignment,
} from '../api/announcements';
import { Button, Select } from './ui';
import './NoticePairSettings.css';

type Person = {
  user_id: number;
  name: string;
  role: string;
  is_studying: boolean;
};
type Options = {
  available: boolean;
  candidates: Person[];
  examinees: Person[];
};
export default function NoticePairSettings({
  questionIds,
  mockExamIds,
  selections,
  audience,
  value,
  onChange,
  disabled = false,
}: {
  questionIds: number[];
  mockExamIds: number[];
  selections?: AnnouncementQuestionSelection[];
  audience: 'learners' | 'all';
  value?: NoticeReviewerAssignment[] | null;
  onChange: (value: NoticeReviewerAssignment[] | null) => void;
  disabled?: boolean;
}) {
  const [options, setOptions] = useState<Options | null>(null);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const current = useRef({ value, onChange });
  useEffect(() => {
    current.current = { value, onChange };
  }, [value, onChange]);
  const request = JSON.stringify({
    question_ids: questionIds,
    mock_exam_ids: mockExamIds,
    question_selections: selections ?? [],
    target_audience: audience,
  });
  useEffect(() => {
    if (!questionIds.length && !mockExamIds.length) return;
    let active = true;
    api<Options>('/admin/announcements/reviewer-options', {
      method: 'POST',
      body: request,
    })
      .then((data) => {
        if (!active) return;
        setOptions(data);
        setError('');
        if (!data.available && current.current.value?.length)
          current.current.onChange([]);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '採点ペアの対象を取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [request, retry, questionIds.length, mockExamIds.length]);
  if (!questionIds.length && !mockExamIds.length) return null;
  if (error)
    return (
      <p role="alert">
        {error}
        <Button
          type="button"
          disabled={disabled}
          onClick={() => setRetry((n) => n + 1)}
        >
          再読み込み
        </Button>
      </p>
    );
  if (!options?.available) return null;
  const enabled = Boolean(value?.length);
  const learnerIds = new Set(options.examinees.map((person) => person.user_id));
  const rows = [
    ...options.examinees,
    ...options.candidates.filter(
      (person) =>
        value?.some((row) => row.examinee_user_id === person.user_id) &&
        !learnerIds.has(person.user_id),
    ),
  ];
  function assign(id: number, reviewer: number | null, mutual = false) {
    const updated = new Map(
      (value ?? []).map((row) => [row.examinee_user_id, row.reviewer_user_id]),
    );
    updated.set(id, reviewer);
    if (mutual && reviewer != null) updated.set(reviewer, id);
    onChange(
      [...updated].map(([examinee_user_id, reviewer_user_id]) => ({
        examinee_user_id,
        reviewer_user_id,
      })),
    );
  }
  return (
    <section className="notice-pair-settings" aria-label="配信前の採点ペア設定">
      <h3>記述問題の採点ペア</h3>
      <label>
        <input
          type="checkbox"
          checked={enabled}
          disabled={disabled || !rows.length}
          onChange={(event) =>
            onChange(
              event.target.checked
                ? rows.map((person) => ({
                    examinee_user_id: person.user_id,
                    reviewer_user_id: null,
                  }))
                : [],
            )
          }
        />
        このお知らせの記述解答をペア・管理者で採点する
      </label>
      {value == null && mockExamIds.length > 0 && (
        <p>
          未変更の場合は、現在の模擬試験の採点ペアを引き継ぎます。ここで指定すると、この配信の採点ペアだけを変更します。
        </p>
      )}
      <p>
        お知らせの登録・予約と同時に保存します。4択・選択式は自動採点し、自由記述の解答だけ担当者へ届きます。採点者を指定しない人は管理者が担当します。
      </p>
      {enabled && (
        <>
          <div className="notice-pair-heading">
            <strong>回答する人</strong>
            <strong>採点する人</strong>
            <span />
          </div>
          {rows.map((person) => {
            const reviewer = value?.find(
              (row) => row.examinee_user_id === person.user_id,
            )?.reviewer_user_id;
            return (
              <div className="notice-pair-row" key={person.user_id}>
                <strong>{person.name}</strong>
                <Select
                  label={`${person.name}の採点者`}
                  value={reviewer ?? ''}
                  disabled={disabled}
                  onValueChange={(next) =>
                    assign(person.user_id, next ? Number(next) : null)
                  }
                >
                  <option value="">管理者が担当</option>
                  {options.candidates
                    .filter((candidate) => candidate.user_id !== person.user_id)
                    .map((candidate) => (
                      <option key={candidate.user_id} value={candidate.user_id}>
                        {candidate.name}
                        {candidate.role === 'admin' ? '（管理者）' : ''}
                      </option>
                    ))}
                </Select>
                <Button
                  type="button"
                  disabled={
                    disabled || reviewer == null || !learnerIds.has(reviewer)
                  }
                  onClick={() => assign(person.user_id, reviewer ?? null, true)}
                >
                  相互に設定
                </Button>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
