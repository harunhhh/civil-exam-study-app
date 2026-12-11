import { Button, EmptyState } from '../../components/ui';
import { useEffect, useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import {
  getMockResults,
  resultPartName,
  type MockResults,
} from '../../api/mockExamResults';
import '../../styles/mock-exam-settings.css';
import '../../styles/mock-exam-results.css';

const statusName = {
  not_started: '未受験',
  in_progress: '受験中',
  completed: '受験完了',
};
export default function MockExamResultsPage({
  examId,
  ...props
}: {
  examId: number;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const [data, setData] = useState<MockResults | null>(null);
  const [page, setPage] = useState(1);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getMockResults(examId, page)
      .then((value) => {
        if (active) {
          setData(value);
          setError('');
        }
      })
      .catch((reason: unknown) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : '結果を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [examId, page, reload]);
  function refresh() {
    setLoading(true);
    setReload((value) => value + 1);
  }
  return (
    <div className="home-page">
      <LearnerHeader activePage="home" {...props} />
      <main className="home-content mock-settings mock-results">
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">学習の進み具合を確かめる。</p>
            <h1 data-page-title tabIndex={-1}>
              模擬試験の結果
            </h1>
            <p>{data?.title}</p>
          </div>
          <Button type="button" onClick={props.onHome}>
            ホームへ戻る
          </Button>
        </div>
        <section className="quiz-card">
          <div className="mock-heading-row">
            <h2>受験状況</h2>
            <Button type="button" disabled={loading} onClick={refresh}>
              再読み込み
            </Button>
          </div>
          {loading && <p role="status">読み込み中…</p>}
          {error && (
            <p role="alert" className="mock-error">
              {error}
            </p>
          )}
          {data && (
            <>
              <div className="mock-results-summary">
                <p>
                  学習中の学習者 <strong>{data.studying_count}人</strong>
                </p>
                <p>
                  受験完了 <strong>{data.completed_count}人</strong>
                </p>
                <p>
                  未完了{' '}
                  <strong>
                    {data.studying_count - data.completed_count}人
                  </strong>
                </p>
              </div>
              <p className="chart-footnote">
                人数は現在「学習中」の学習者が対象です。午前・午後がある試験は、両方を終了すると受験完了になります。一覧には学習中以外の利用者も表示します。
              </p>
              <div className="mock-results-people">
                {data.items.map((person) => (
                  <article key={person.user_id} className="mock-results-person">
                    <div>
                      <h3>{person.name}</h3>
                      <small>
                        {person.is_studying
                          ? '学習中・人数の集計対象'
                          : '人数の集計対象外'}
                      </small>
                    </div>
                    <div className="mock-result-statuses">
                      {person.sections.map((part) => (
                        <span
                          key={`${part.purpose ?? 'assigned'}:${part.key}`}
                          className={`mock-result-status is-${part.status}`}
                        >
                          {part.purpose === 'personal' ? '個人採点・' : ''}
                          {resultPartName(part.key)}：{statusName[part.status]}
                          {part.status === 'completed' &&
                            part.score_summary && (
                              <strong className="mock-result-score">
                                {' '}
                                （{part.score_summary.score}点・
                                {part.score_summary.correct_items}/
                                {part.score_summary.total_items}問正解）
                              </strong>
                            )}
                        </span>
                      ))}
                    </div>
                    <Button
                      variant="primary"
                      type="button"
                      className="mock-primary"
                      disabled={
                        !person.sections.some(
                          (part) => part.status === 'completed',
                        )
                      }
                      onClick={() =>
                        window.location.assign(
                          `/admin/mock-exam-grading?exam=${examId}&learner=${person.user_id}`,
                        )
                      }
                    >
                      提出済みの結果を見る
                    </Button>
                  </article>
                ))}
              </div>
              {!data.items.length && (
                <EmptyState>対象の利用者はいません。</EmptyState>
              )}
              <div className="mock-heading-row mock-results-pagination">
                <Button
                  type="button"
                  disabled={page === 1 || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((value) => value - 1);
                  }}
                >
                  前へ
                </Button>
                <span>{page}ページ</span>
                <Button
                  type="button"
                  disabled={page * 20 >= data.total || loading}
                  onClick={() => {
                    setLoading(true);
                    setPage((value) => value + 1);
                  }}
                >
                  次へ
                </Button>
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
