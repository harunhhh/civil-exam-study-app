import { useEffect, useState } from 'react';
import { getExamDateGrades, type ExamDateGradeData } from '../../api/progress';
import { Button } from '../../components/ui';
import {
  describePeriod,
  examGradeLabel,
  sumExamDate,
} from './examDateGradeSummary';
import { formatExamDate } from '../../utils/datetime.ts';

// 成績確認で、試験日を選んでその試験日ごとの成績を見る（F23）。
// 数えるユーザは、成績確認の「確認する対象」で絞り込んだ人に合わせる
export default function ExamDateGrades({
  userIds,
  target,
  examType = 'second',
}: {
  userIds: Set<number>;
  target: string;
  examType?: 'all' | 'second' | 'first';
}) {
  const [data, setData] = useState<ExamDateGradeData | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const [chosen, setChosen] = useState<number[]>([]);
  useEffect(() => {
    let active = true;
    getExamDateGrades(examType)
      .then((value) => {
        if (active) {
          setData(value);
          setError('');
        }
      })
      .catch((error: unknown) => {
        if (active)
          setError(
            error instanceof Error
              ? error.message
              : '試験日ごとの成績を取得できませんでした。',
          );
      });
    return () => {
      active = false;
    };
  }, [reload, examType]);
  // 新しい試験日を上に出す
  const exams = [...(data?.exam_dates ?? [])].reverse();
  const shown = exams.filter((exam) => chosen.includes(exam.exam_date_id));
  return (
    <section
      className="mypage-records exam-date-grades"
      aria-labelledby="exam-date-grades-title"
    >
      <div className="mypage-record-heading">
        <h2 id="exam-date-grades-title">試験日ごとの成績</h2>
      </div>
      <p className="chart-footnote">
        試験日を選ぶと、同じ級の前の試験日から、その試験日の前日までの学習を数えます。前の試験日の当日の学習は、新しい方の試験日に数えます。
      </p>
      {error ? (
        <div role="alert">
          {error}
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setError('');
              setReload((value) => value + 1);
            }}
          >
            再読み込み
          </Button>
        </div>
      ) : !data ? (
        <p role="status">試験日を読み込んでいます…</p>
      ) : exams.length === 0 ? (
        <p className="empty-records">
          試験日が登録されていません。「試験日の設定」から登録してください。
        </p>
      ) : (
        <>
          <fieldset className="exam-date-choices">
            <legend>見る試験日（複数選べます）</legend>
            {exams.map((exam) => (
              <label key={exam.exam_date_id}>
                <input
                  type="checkbox"
                  checked={chosen.includes(exam.exam_date_id)}
                  onChange={() =>
                    setChosen((ids) =>
                      ids.includes(exam.exam_date_id)
                        ? ids.filter((id) => id !== exam.exam_date_id)
                        : [...ids, exam.exam_date_id],
                    )
                  }
                />
                {formatExamDate(exam.exam_date)} {exam.name}（
                {examGradeLabel(exam.grade)}）
              </label>
            ))}
          </fieldset>
          {shown.length === 0 ? (
            <p className="empty-records">成績を見る試験日を選んでください。</p>
          ) : (
            <>
              <p className="aggregate-caption" role="status">
                表示中：{target}
              </p>
              <div className="answer-history-table">
                <table>
                  <thead>
                    <tr>
                      <th scope="col">試験日</th>
                      <th scope="col">級</th>
                      <th scope="col">数える期間</th>
                      <th scope="col">解答</th>
                      <th scope="col">正答</th>
                      <th scope="col">不正答</th>
                      <th scope="col">採点待ち</th>
                      <th scope="col">正答率</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((exam) => {
                      const sum = sumExamDate(
                        exam.exam_date_id,
                        data.records,
                        userIds,
                      );
                      return (
                        <tr key={exam.exam_date_id}>
                          <th scope="row">
                            {formatExamDate(exam.exam_date)}
                            <span className="answer-history-field">
                              {exam.name}
                            </span>
                          </th>
                          <td>{examGradeLabel(exam.grade)}</td>
                          <td>
                            {describePeriod(exam.period_start, exam.period_end)}
                          </td>
                          <td>{sum.answered}回</td>
                          <td>{sum.correct}回</td>
                          <td>{sum.incorrect}回</td>
                          <td>{sum.pending}回</td>
                          <td>{sum.rate === null ? '―' : `${sum.rate}%`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="chart-footnote">
                採点待ちは、模擬試験の記述問題で、採点者がまだ判定していない答えです。正答率は、判定が済んだ答えだけで計算します。
              </p>
            </>
          )}
        </>
      )}
    </section>
  );
}
