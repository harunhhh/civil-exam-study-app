import LearnerHeader from '../../components/LearnerHeader';
import '../../styles/mock-exam-settings.css';

/**
 * 模擬試験の結果・採点の画面を、試験や学習者を指定せずに開いたときの案内。
 * API を呼ばずに、どこから選べばよいかを示す。
 */
export default function MockExamTargetMissing({
  examId,
  onHome,
  onMyPage,
  onExit,
}: {
  /** 試験は分かっていて学習者だけが足りないとき */
  examId: number | null;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  return (
    <div className="home-page">
      <LearnerHeader
        activePage="home"
        onHome={onHome}
        onMyPage={onMyPage}
        onExit={onExit}
      />
      <main className="home-content mock-settings">
        <h1 data-page-title tabIndex={-1}>
          {examId ? '学習者を選んでください' : '試験を選んでください'}
        </h1>
        <section className="quiz-card" role="status">
          {examId ? (
            <>
              <p>
                採点する学習者が指定されていません。試験の結果の一覧から、採点する学習者を選んでください。
              </p>
              <p>
                <a
                  className="dialog-primary"
                  href={`/admin/mock-exam-results?exam=${examId}`}
                >
                  この試験の結果を開く
                </a>
              </p>
            </>
          ) : (
            <>
              <p>
                模擬試験が指定されていません。ホームの「配信された問題と採点のお知らせ」の各試験にある「結果・個人成績を確認する」から開いてください。
              </p>
              <p className="mock-heading-row">
                <a className="dialog-primary" href="/home">
                  ホームへ
                </a>
                <a className="dialog-secondary" href="/admin/mock-exams">
                  模擬試験の設定へ
                </a>
              </p>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
