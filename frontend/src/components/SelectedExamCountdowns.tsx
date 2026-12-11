import { useEffect, useState } from 'react';
import type { LearnerExamDate } from '../api/learnerExamSettings';
import { examDaysRemaining } from '../utils/examCountdown';
import '../styles/selected-exam-countdowns.css';
import { formatExamDate } from '../utils/datetime.ts';
export default function SelectedExamCountdowns({
  exams,
}: {
  exams: LearnerExamDate[];
}) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const update = () => setNow(new Date());
    const timer = window.setInterval(update, 30_000);
    window.addEventListener('focus', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const sorted = [...exams].sort(
    (a, b) =>
      a.exam_date.localeCompare(b.exam_date) || a.exam_date_id - b.exam_date_id,
  );
  return (
    <section className="selected-exams" aria-labelledby="selected-exams-title">
      <h2 id="selected-exams-title">試験までの残り日数</h2>
      {sorted.length ? (
        <ul className="selected-exams-list">
          {sorted.map((exam) => {
            const days = examDaysRemaining(exam.exam_date, now);
            return (
              <li
                key={exam.exam_date_id}
                className={days < 0 ? 'exam-ended' : ''}
              >
                <div className="selected-exam-details">
                  <span className="selected-exam-grade">
                    {exam.grade ? `${exam.grade}級` : '共通'}
                  </span>
                  <h3>{exam.name}</h3>
                  <p>
                    試験日：
                    <time dateTime={exam.exam_date}>
                      {formatExamDate(exam.exam_date)}
                    </time>
                  </p>
                </div>
                <p className="selected-exam-remaining">
                  {days < 0 ? (
                    <strong>終了</strong>
                  ) : days === 0 ? (
                    <strong>本日</strong>
                  ) : (
                    <>
                      <span>残り</span>
                      <strong>{days}</strong>
                      <span>日</span>
                    </>
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>
          試験日が選択されていません。下の「受験・学習の設定」から、受ける試験日を選んでください。
        </p>
      )}
    </section>
  );
}
