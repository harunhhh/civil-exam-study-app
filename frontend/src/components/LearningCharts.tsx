import { useLayoutEffect, useRef } from 'react';
import type { aggregatePreview } from '../pages/learner/mypagePreviewData';

// 数え方は試験で違う（1 次は四肢択一で 1 問ずつ、2 次は空欄ずつ）ので、文言を分ける。
const LIVE_WORDING = {
  second: {
    subtitle: '日ごとに解答した空欄の数',
    footnote:
      '空欄ごとの解答を1件として数えます。未回答の送信と復習も含みます。',
    column: '空欄の解答数',
  },
  first: {
    subtitle: '日ごとに解答した問題の数',
    footnote: '1問の解答を1件として数えます。復習も含みます。',
    column: '問題の解答数',
  },
  all: {
    subtitle: '日ごとの解答数',
    footnote:
      '2次試験は空欄ごと、1次試験は1問ごとに1件として数えます。復習も含みます。',
    column: '解答数',
  },
} as const;

export default function LearningCharts({
  stats,
  dates,
  live = false,
  examType = 'second',
}: {
  stats: ReturnType<typeof aggregatePreview>;
  dates: string[];
  live?: boolean;
  examType?: keyof typeof LIVE_WORDING;
}) {
  const wording = LIVE_WORDING[examType];
  const activityRef = useRef<HTMLDivElement>(null);
  const endDate = dates.at(-1);
  const hasRecords = stats.answered > 0;
  useLayoutEffect(() => {
    const activity = activityRef.current;
    if (activity) activity.scrollLeft = activity.scrollWidth;
  }, [endDate, hasRecords]);
  const unit = live ? '件' : '問';
  const dailyActivity = dates.map((date) => ({
    date,
    answered: stats.daily.find((day) => day.date === date)?.answered ?? 0,
  }));
  const axisMax = Math.max(
    10,
    Math.ceil(Math.max(...dailyActivity.map((day) => day.answered)) / 10) * 10,
  );
  return (
    <>
      {stats.answered === 0 ? (
        <p className="empty-records">この条件の学習記録はありません。</p>
      ) : (
        <div className="mypage-chart-grid">
          <article className="record-card">
            <h3>学習の積み重ね</h3>
            <p className="chart-subtitle">
              {live ? wording.subtitle : '日ごとに解いた問題数'}
            </p>
            <div className="activity-total">
              <span>この期間の解答</span>
              <strong>
                {stats.answered}
                <small>回</small>
              </strong>
            </div>
            <div
              className="activity-scroll"
              ref={activityRef}
              tabIndex={0}
              aria-label="日別の問題数グラフ。横にスクロールできます。"
            >
              <div
                className="daily-chart daily-chart-fortnight"
                role="img"
                aria-label={dailyActivity
                  .map((day) => `${day.date}：${day.answered}${unit}`)
                  .join('、')}
              >
                <div className="daily-axis" aria-hidden="true">
                  <span>
                    {axisMax}
                    {unit}
                  </span>
                  <span>
                    {axisMax / 2}
                    {unit}
                  </span>
                  <span>0{unit}</span>
                </div>
                <div className="daily-bars">
                  {dailyActivity.map((day) => (
                    <div className="daily-column" key={day.date}>
                      <div className="daily-track">
                        <div
                          className="daily-fill"
                          style={{
                            height: `${(day.answered / axisMax) * 100}%`,
                          }}
                        >
                          <span>{day.answered}</span>
                        </div>
                      </div>
                      <span className="daily-label">
                        {Number(day.date.slice(5, 7))}/
                        {Number(day.date.slice(8))}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="chart-footnote">
              {live
                ? wording.footnote
                : '1回の解答を1問として数えます。復習も含みます。学習しなかった日は0問です。'}
            </p>
            <details className="daily-data">
              <summary>日別の件数を見る</summary>
              <table>
                <caption>日別の解答数{!live && '（サンプル）'}</caption>
                <thead>
                  <tr>
                    <th scope="col">学習日</th>
                    <th scope="col">{live ? wording.column : '問題数'}</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyActivity.map((day) => (
                    <tr key={day.date}>
                      <th scope="row">{day.date}</th>
                      <td>
                        {day.answered}
                        {unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </article>
          <article className="record-card">
            <h3>正答率</h3>
            <p className="chart-subtitle">選んだ範囲の正答・不正答</p>
            <div
              className="accuracy-ring"
              style={{
                background: `conic-gradient(var(--color-primary) ${stats.rate}%, #e6ebdf ${stats.rate}% 100%)`,
              }}
              role="img"
              aria-label={`正答率${stats.rate}%`}
            >
              <div>
                <strong>
                  {stats.rate}
                  <small>%</small>
                </strong>
                <span>正答率</span>
              </div>
            </div>
            <div className="accuracy-legend">
              <span>
                <i className="correct-dot" />
                正答 {stats.correct}回
              </span>
              <span>
                <i className="incorrect-dot" />
                不正答 {stats.incorrect}回
              </span>
            </div>
            <p className="chart-footnote">解答回数に対する正答の割合です。</p>
          </article>
          <article className="record-card">
            <h3>分野別の傾向</h3>
            <p className="chart-subtitle">正答率が低い分野から表示</p>
            <div className="field-trends">
              {stats.fields.map((row) => (
                <div className="field-trend" key={row.field}>
                  <div>
                    <strong>{row.field}</strong>
                    <span>{row.rate}%</span>
                  </div>
                  <progress
                    max={100}
                    value={row.rate}
                    aria-label={`${row.field}の正答率${row.rate}%`}
                  />
                  <small>
                    正答 {row.correct} / 解答 {row.answered}回
                  </small>
                </div>
              ))}
            </div>
            <p className="chart-footnote">
              苦手な分野を復習の参考にしましょう。
            </p>
          </article>
        </div>
      )}
    </>
  );
}
