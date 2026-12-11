import { useEffect, useState } from 'react';
import { peekLearning } from '../api/learningSessions';
import { resumeSummary } from './resumeSummaryModel';

/** 「前回の続き」で、どの学習の続きかを示す（中断した日時・学び方・進み具合）。
 * 級が変わったら親で key を変えて作り直す。 */
export default function ResumeSummary({ grade }: { grade: number }) {
  const [state, setState] = useState<
    | { kind: 'loading' }
    | { kind: 'none' }
    | { kind: 'error' }
    | { kind: 'ready'; summary: ReturnType<typeof resumeSummary> }
  >({ kind: 'loading' });
  useEffect(() => {
    let active = true;
    peekLearning(grade)
      .then((snapshot) => {
        if (!active) return;
        setState(
          snapshot
            ? { kind: 'ready', summary: resumeSummary(snapshot) }
            : { kind: 'none' },
        );
      })
      .catch(() => active && setState({ kind: 'error' }));
    return () => {
      active = false;
    };
  }, [grade]);
  if (state.kind === 'loading')
    return <p role="status">中断した学習を確認しています…</p>;
  if (state.kind === 'none')
    return (
      <p role="status">
        {grade}
        級で中断した学習はありません。学び方を選んで学習を始めてください。
      </p>
    );
  if (state.kind === 'error')
    return (
      <p role="status">
        中断した学習の内容を読み込めませんでした。再開はそのままできます。
      </p>
    );
  const { summary } = state;
  return (
    <dl className="resume-summary">
      {summary.savedAt && (
        <>
          <dt>中断した日時</dt>
          <dd>{summary.savedAt}</dd>
        </>
      )}
      <dt>学び方</dt>
      <dd>{summary.way}</dd>
      <dt>進み具合</dt>
      <dd>
        {summary.progress}（{summary.score}）
      </dd>
    </dl>
  );
}
