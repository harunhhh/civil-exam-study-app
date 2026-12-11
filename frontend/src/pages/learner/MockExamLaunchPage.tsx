import { useEffect, useState, type MouseEvent } from 'react';
import { usePageRoute } from '../../navigation/usePageRoute';
import LearnerHeader from '../../components/LearnerHeader';
import {
  getPublicMockExams,
  type PublicMockExam,
} from '../../api/mockExamAttempts';
import '../../styles/mock-exam-settings.css';
import { Button } from '../../components/ui';
export default function MockExamLaunchPage({
  examId,
  ...props
}: {
  examId: number;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const [exam, setExam] = useState<PublicMockExam | null>(null);
  const [error, setError] = useState('');
  const { go } = usePageRoute();
  // ふつうのクリックは、アプリを読み込み直さずに画面だけ移る（ログインの確認などの通信を繰り返さない）。
  // Ctrl・Shift などを押したときや中クリックは、今までどおりブラウザに任せる（新しいタブで開くなど）
  const openInApp = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    go(event.currentTarget.getAttribute('href') ?? '/mock-exams');
  };
  useEffect(() => {
    let active = true;
    getPublicMockExams()
      .then((data) => {
        if (!active) return;
        const found = data.items.find((row) => row.mock_exam_id === examId);
        if (!found) setError('この模擬試験は現在公開されていません。');
        else setExam(found);
      })
      .catch(() => {
        if (active) setError('模擬試験を取得できませんでした。');
      });
    return () => {
      active = false;
    };
  }, [examId]);
  return (
    <div className="home-page">
      <LearnerHeader activePage="home" {...props} />
      <main className="home-content mock-settings mock-launch">
        <h1 data-page-title tabIndex={-1}>
          {exam?.title ?? '模擬試験'}
        </h1>
        {error && <p role="alert">{error}</p>}
        {exam && (
          <section className="quiz-card">
            <p>
              {exam.grade}級・{exam.exam_stage}次試験
            </p>
            {exam.sections.map((part) => (
              <p key={part.key}>
                <a
                  className="mock-launch-button"
                  href={`/mock-exam-practice?exam=${exam.mock_exam_id}&section=${part.key}`}
                  onClick={openInApp}
                >
                  「{exam.title}」
                  {part.key === 'main'
                    ? ''
                    : part.key === 'morning'
                      ? '・午前の部'
                      : '・午後の部'}
                  {part.finished
                    ? 'の解答を確認する'
                    : part.attempt_id
                      ? 'を再開する'
                      : 'を始める'}
                </a>
                <small className="mock-launch-duration">
                  制限時間：{part.time_limit_minutes}分
                </small>
              </p>
            ))}
            {exam.legacy_exam_id && (
              <p>
                <a
                  href={`/mock-exams?exam=${exam.legacy_exam_id}`}
                  onClick={openInApp}
                >
                  以前の受験記録を開く
                </a>
              </p>
            )}
          </section>
        )}
        <Button type="button" onClick={props.onHome}>
          ホームへ戻る
        </Button>
      </main>
    </div>
  );
}
