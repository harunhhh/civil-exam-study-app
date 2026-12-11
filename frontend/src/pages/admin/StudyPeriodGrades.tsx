import { useState } from 'react';
import { getPeriodGrades, type PeriodGradeRow } from '../../api/studyPeriods';
import { jstDay } from '../../components/studyPeriodModel';
import { Button } from '../../components/ui';
import StudyPeriodEditor from './StudyPeriodEditor';

const daysAgo = (days: number) =>
  jstDay(new Date(Date.now() - days * 86400 * 1000).toISOString());

/**
 * 学習期間で集計する（試験日の設定に左右されない）。
 * 指定した期間に一度でも学習中だった人の、その期間のすべての解答を数える。
 */
export default function StudyPeriodGrades() {
  const [start, setStart] = useState(daysAgo(30));
  const [end, setEnd] = useState(daysAgo(0));
  const [data, setData] = useState<Awaited<
    ReturnType<typeof getPeriodGrades>
  > | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<PeriodGradeRow | null>(null);
  async function load() {
    setBusy(true);
    setError('');
    try {
      setData(await getPeriodGrades(start, end));
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : '集計できませんでした。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="mypage-records study-period-grades"
      aria-labelledby="study-period-grades-title"
    >
      <h2 id="study-period-grades-title">学習期間で集計</h2>
      <p className="chart-footnote">
        指定した期間に一度でも「学習中」だった人の、その期間のすべての解答を数えます。試験日を変えたり消したりしても、集計は変わりません。
      </p>
      <div className="study-period-range">
        <label>
          始まりの日
          <input
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          終わりの日
          <input
            type="date"
            value={end}
            onChange={(event) => setEnd(event.target.value)}
          />
        </label>
        <Button
          variant="primary"
          type="button"
          disabled={busy || !start || !end}
          onClick={() => void load()}
        >
          {busy ? '集計しています…' : 'この期間で集計する'}
        </Button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data &&
        (data.items.length === 0 ? (
          <p>この期間に学習中だった人はいません。</p>
        ) : (
          <div className="study-period-table">
            <table>
              <thead>
                <tr>
                  <th scope="col">ユーザ</th>
                  <th scope="col">受ける試験</th>
                  <th scope="col">解答数</th>
                  <th scope="col">正答率</th>
                  <th scope="col">採点待ち</th>
                  <th scope="col">学習期間</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => (
                  <tr key={row.user_id}>
                    <td>{row.name}</td>
                    <td>{row.exams.join('、') || '未定'}</td>
                    <td>{row.answered}問</td>
                    <td>
                      {row.accuracy_rate === null
                        ? '—'
                        : `${row.accuracy_rate}%（${row.correct}問）`}
                    </td>
                    <td>{row.pending}問</td>
                    <td>
                      <Button type="button" onClick={() => setEditing(row)}>
                        見る・直す
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>
                    全体（{data.items.length}人）
                  </th>
                  <td>{data.total.answered}問</td>
                  <td>
                    {data.total.accuracy_rate === null
                      ? '—'
                      : `${data.total.accuracy_rate}%`}
                  </td>
                  <td>{data.total.pending}問</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ))}
      {editing && (
        <StudyPeriodEditor
          userId={editing.user_id}
          userName={editing.name}
          onClose={() => setEditing(null)}
          onSaved={() => void load()}
        />
      )}
    </section>
  );
}
