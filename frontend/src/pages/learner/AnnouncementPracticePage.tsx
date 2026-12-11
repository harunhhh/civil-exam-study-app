import { useEffect, useState } from 'react';
import {
  completeAnnouncement,
  resumeAnnouncementPractice,
  type AnnouncementLearningClient,
} from '../../api/announcements';
import { restoredStart } from '../../api/learningSessions';
import {
  createQuiz,
  getQuizFilters,
  gradeQuiz,
  type ApiFilters,
} from '../../api/quiz';
import S04QuizPage from '../../components/LazyQuizPage';
import '../../styles/notice-actions.css';

// 開始の確認とPOSTはホームで一度だけ行う。この画面は再読み込みでも保存状態を開く。
export default function AnnouncementPracticePage({
  id,
  ...props
}: {
  id: number;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const [client, setClient] = useState<AnnouncementLearningClient | null>(null);
  const [filters, setFilters] = useState<ApiFilters | null>(null);
  const [error, setError] = useState('');
  const [checkError, setCheckError] = useState('');
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);
  const valid = Number.isSafeInteger(id) && id > 0;
  useEffect(() => {
    if (!valid) return;
    let active = true;
    resumeAnnouncementPractice(id, (message) => {
      if (active) setCheckError(message);
    })
      .then(async (value) => {
        if (!active) return;
        setClient(value);
        const conditions = await getQuizFilters(
          value.snapshot.start.grade,
          value.snapshot.start.examType,
        );
        if (active) {
          setFilters(conditions);
          setError('');
        }
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : 'リンク先の問題を開けませんでした。',
          );
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [id, retry, valid]);
  return (
    <>
      {checkError && (
        <p className="notice-practice-state" role="alert">
          {checkError}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if (!client) return;
              setBusy(true);
              try {
                await completeAnnouncement(id, client.snapshot.session_id);
                setCheckError('');
              } catch {
                setCheckError('お知らせのチェックを保存できませんでした。');
              } finally {
                setBusy(false);
              }
            }}
          >
            チェックを再試行
          </button>
        </p>
      )}
      {client && filters ? (
        <S04QuizPage
          start={restoredStart(client.snapshot)}
          {...props}
          live={{
            initialQuestions: client.snapshot.questions,
            filters,
            getFilters: (grade) =>
              getQuizFilters(grade, client.snapshot.start.examType),
            createSession: createQuiz,
            grade: gradeQuiz,
            persistence: client,
          }}
        />
      ) : (
        <main className="home-content notice-practice-state">
          {valid && !error ? (
            <p role="status">リンク先の問題を開いています…</p>
          ) : (
            <>
              <h1>リンク先の問題を開けませんでした</h1>
              <p role="alert">
                {valid
                  ? error
                  : 'お知らせのリンクが正しくありません。ホームのお知らせから開き直してください。'}
              </p>
              {valid && (
                <button
                  type="button"
                  className="notice-button-primary"
                  disabled={busy}
                  onClick={() => {
                    setError('');
                    setBusy(true);
                    setRetry((n) => n + 1);
                  }}
                >
                  再読み込み
                </button>
              )}
            </>
          )}
          <button type="button" onClick={props.onHome}>
            ホームへ戻る
          </button>
        </main>
      )}
    </>
  );
}
