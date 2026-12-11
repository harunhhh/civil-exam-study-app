import { useEffect, useState } from 'react';
import { getMyProgressSummary, type ProgressSummary } from '../api/progress';
import { Select } from './ui';

export default function HomeProgressSummary() {
  const [examType, setExamType] = useState<'all' | 'second' | 'first'>('all');
  const [summary, setSummary] = useState<ProgressSummary | null>(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    getMyProgressSummary(examType)
      .then((value) => {
        if (active) {
          setSummary(value);
          setFailed(false);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [examType, retry]);
  return (
    <section className="home-study-period" aria-label="学習の進捗（全級）">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.5rem',
          flexWrap: 'wrap',
        }}
      >
        <span className="period-label">学習の進捗（全級）</span>
        <div className="home-progress-type">
          <Select
            label="進捗の試験種別"
            value={examType}
            onValueChange={(value) => {
              const next = value as 'all' | 'second' | 'first';
              if (next === examType) return;
              setSummary(null);
              setFailed(false);
              setExamType(next);
            }}
          >
            <option value="all">1次・2次</option>
            <option value="second">2次試験（記述・穴埋め）</option>
            <option value="first">1次試験（4択問題）</option>
          </Select>
        </div>
      </div>
      {failed ? (
        <>
          <p role="status">
            進捗を取得できませんでした。学習はそのまま始められます。
          </p>
          <button
            type="button"
            className="mypage-back"
            onClick={() => setRetry((value) => value + 1)}
          >
            再読み込み
          </button>
        </>
      ) : summary ? (
        <>
          <div>
            <strong>取り組んだ大問：{summary.question_count}問</strong>
          </div>
          <p>
            {examType === 'first'
              ? '4択の正答率：'
              : examType === 'all'
                ? '正答率：'
                : '空欄の正答率：'}
            {summary.answered_count
              ? `${Math.floor(summary.accuracy)}％`
              : '未解答'}
            <br />
            {examType === 'first'
              ? '4択の解答回数：'
              : examType === 'all'
                ? '解答回数：'
                : '空欄の解答回数：'}
            {summary.answered_count}回
          </p>
        </>
      ) : (
        <p role="status">進捗を読み込んでいます…</p>
      )}
    </section>
  );
}
