import { useEffect, useState } from 'react';
import { getOwnStudyPeriods, type StudyPeriod } from '../api/studyPeriods';
import { periodLabel } from './studyPeriodModel';

/** マイページ：学習期間ごとの成績（学習中にした日から外した日まで） */
export default function StudyPeriodSummary() {
  const [items, setItems] = useState<StudyPeriod[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getOwnStudyPeriods()
      .then((value) => active && setItems(value.items))
      .catch(() => active && setError('学習期間を読み込めませんでした。'));
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="mypage-records" aria-labelledby="study-periods-title">
      <h2 id="study-periods-title">学習期間ごとの成績</h2>
      <p className="chart-footnote">
        「学習中」にした日から外した日までを1つの期間として、その間に解いた問題を数えます。
      </p>
      {error ? (
        <p role="alert">{error}</p>
      ) : !items ? (
        <p role="status">学習期間を読み込んでいます…</p>
      ) : items.length === 0 ? (
        <p>
          まだ学習期間はありません。「受験・学習の設定」で学習中にすると始まります。
        </p>
      ) : (
        <div className="study-period-table">
          <table>
            <thead>
              <tr>
                <th scope="col">期間</th>
                <th scope="col">受ける試験</th>
                <th scope="col">解答数</th>
                <th scope="col">正答率</th>
              </tr>
            </thead>
            <tbody>
              {items.map((period) => (
                <tr key={period.period_id}>
                  <td>{periodLabel(period.started_at, period.ended_at)}</td>
                  <td>
                    {period.exam_name
                      ? `${period.exam_name}${period.exam_day ? `（${period.exam_day}）` : ''}`
                      : '未定'}
                  </td>
                  <td>{period.answered}問</td>
                  <td>
                    {period.accuracy_rate === null
                      ? '—'
                      : `${period.accuracy_rate}%（${period.correct}問正解）`}
                    {period.pending > 0 && `／採点待ち${period.pending}問`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
