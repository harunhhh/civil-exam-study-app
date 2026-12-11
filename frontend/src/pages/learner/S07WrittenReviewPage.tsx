import { useState } from 'react';
import type { ExperienceAnswer } from '../../api/experience';
import type { ReviewKind } from '../../api/writtenReview';
import ExperienceAnswerForm from '../../components/ExperienceAnswerForm';
import ExperienceWritingForm from '../../components/ExperienceWritingForm';
import WrittenReviewHistory from '../../components/WrittenReviewHistory';
import LearnerHeader from '../../components/LearnerHeader';
import { usePageRoute } from '../../navigation/usePageRoute';
import '../../styles/admin-grades.css';
import '../../styles/written-answers.css';
import { Button } from '../../components/ui';

type Tab = 'short_answer' | 'first_exam' | 'experience';

// 記述・1次試験の振り返り（S07・F35）。自分が書いた短文記述・経験記述・1次4択の答えと、もらった判定を見直す
export default function S07WrittenReviewPage({
  onHome,
  onMyPage,
  onExit,
}: {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
}) {
  const { location, go } = usePageRoute();
  const requestedKind = new URLSearchParams(location.split('?')[1]).get('kind');
  const kind: ReviewKind =
    requestedKind === 'first' || requestedKind === 'experience'
      ? requestedKind
      : 'second';
  const tab: Tab =
    kind === 'first'
      ? 'first_exam'
      : kind === 'experience'
        ? 'experience'
        : 'short_answer';
  const detail = new URLSearchParams(location.split('?')[1]).has('answer');
  function setTab(next: Tab) {
    if (
      writing &&
      !window.confirm('保存していない答えは失われます。問題種別を変えますか？')
    )
      return;
    setWriting(null);
    go(
      `/written-review?kind=${next === 'first_exam' ? 'first' : next === 'experience' ? 'experience' : 'second'}`,
    );
  }
  const [writing, setWriting] = useState<ExperienceAnswer | 'new' | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [notice, setNotice] = useState('');
  return (
    <div className="home-page">
      <a className="skip-link" href="#written-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="mypage"
        onHome={onHome}
        onMyPage={onMyPage}
        onExit={onExit}
      />
      <main id="written-main" className="home-content mypage-content">
        <div className="mypage-title-row written-review-title-row">
          <div>
            <p className="home-eyebrow">書いた答えを、次の答えに生かそう。</p>
            <h1 data-page-title tabIndex={-1}>
              記述・解答の振り返り
            </h1>
            <p>
              自分が答えた2次試験（短文記述・経験記述）や1次試験（4択問題）の履歴と判定を見直せます。答えを見られるのは、あなたと管理者だけです。
            </p>
          </div>
          <Button type="button" onClick={onMyPage}>
            ← マイページへ
          </Button>
        </div>
        <div
          className="answer-history-kinds"
          role="group"
          aria-label="表示する問題種別"
        >
          <button
            type="button"
            aria-pressed={tab === 'short_answer'}
            onClick={() => setTab('short_answer')}
          >
            2次試験（短文記述）
          </button>
          <button
            type="button"
            aria-pressed={tab === 'first_exam'}
            onClick={() => setTab('first_exam')}
          >
            1次試験（4択問題）
          </button>
          <button
            type="button"
            aria-pressed={tab === 'experience'}
            onClick={() => setTab('experience')}
          >
            2次試験（経験記述）
          </button>
        </div>
        {notice && (
          <p className="written-notice" role="status">
            {notice}
          </p>
        )}
        {tab === 'short_answer' ? (
          <WrittenReviewHistory kind="second" />
        ) : tab === 'first_exam' ? (
          <WrittenReviewHistory kind="first" />
        ) : (
          <section className="mypage-records" aria-label="経験記述の答え">
            {!detail &&
              (writing ? (
                writing === 'new' ? (
                  <ExperienceWritingForm
                    onSaved={(saved) => {
                      setNotice(
                        saved.mock_exam_id === null
                          ? '経験記述を保存しました。解答の「採点を依頼する」から依頼できます。'
                          : '経験記述を保存しました。',
                      );
                      setWriting(null);
                      setReloadKey((value) => value + 1);
                    }}
                    onCancel={() => setWriting(null)}
                  />
                ) : (
                  <ExperienceAnswerForm
                    key={writing.experience_answer_id}
                    editing={writing}
                    onSaved={() => {
                      setNotice('経験記述を書き直しました。');
                      setWriting(null);
                      setReloadKey((value) => value + 1);
                    }}
                    onCancel={() => setWriting(null)}
                  />
                )
              ) : (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setNotice('');
                    setWriting('new');
                  }}
                >
                  経験記述を書く
                </Button>
              ))}
            {!writing && (
              <>
                {!detail && (
                  <h2 className="written-subtitle">書いた経験記述</h2>
                )}
                <WrittenReviewHistory
                  kind="experience"
                  reloadKey={reloadKey}
                  onEdit={(answer) => {
                    setNotice('');
                    setWriting(answer);
                    window.scrollTo({ top: 0 });
                  }}
                />
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
