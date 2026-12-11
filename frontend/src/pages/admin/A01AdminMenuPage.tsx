import { useState } from 'react';
import LearnerHeader from '../../components/LearnerHeader';
import FloatingNotice from '../../components/FloatingNotice';
import LocalImage from '../../components/LocalImage';
import { Button } from '../../components/ui';
const items = [
  {
    title: '問題追加・編集',
    description: '問題の登録・編集・CSV出力を行う',
    icon: '✎',
  },
  {
    title: 'ユーザ管理',
    description: '社員の登録・編集・削除を行う',
    icon: '人',
  },
  {
    title: '成績参照',
    description: '学習者の取り組みと成績を確認する',
    icon: '▥',
  },
  {
    title: '試験日の設定',
    description: '試験名と日程を登録・編集する',
    icon: '▦',
  },
];
export default function A01AdminMenuPage({
  onHome,
  onMyPage,
  onExit,
  onAddQuestion,
  onUserManagement,
  onGrades,
  onExamDates,
  live = false,
}: {
  live?: boolean;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAddQuestion: () => void;
  onEditQuestion: () => void;
  onUserManagement: () => void;
  onGrades: () => void;
  onExamDates: () => void;
}) {
  const [notice, setNotice] = useState('');
  return (
    <div className="home-page">
      <a className="skip-link" href="#admin-main">
        本文へ移動
      </a>
      <LearnerHeader
        activePage="admin"
        onHome={onHome}
        onMyPage={onMyPage}
        onExit={onExit}
      />
      <main id="admin-main" className="home-content admin-content">
        <div className="home-preview-note">
          {live ? (
            <>管理者メニュー</>
          ) : (
            <>
              開発用プレビュー <span>認証・管理APIには接続していません。</span>
            </>
          )}
        </div>
        <div className="admin-title-row">
          <div>
            <p className="home-eyebrow">みんなの学びを支える。</p>
            <h1 data-page-title tabIndex={-1}>
              管理者メニュー
            </h1>
            <p>管理したい項目を選んでください。</p>
          </div>
          <Button
            className="mypage-back"
            type="button"
            variant="secondary"
            onClick={onHome}
          >
            ← 学習ホームへ
          </Button>
        </div>
        <section className="admin-options" aria-label="管理機能">
          <div className="admin-menu-grid">
            {items.map((item) => (
              <button
                className="admin-menu-card"
                type="button"
                key={item.title}
                onClick={() =>
                  item.title === '問題追加・編集'
                    ? onAddQuestion()
                    : item.title === 'ユーザ管理'
                      ? onUserManagement()
                      : item.title === '成績参照'
                        ? onGrades()
                        : item.title === '試験日の設定'
                          ? onExamDates()
                          : setNotice(
                              `${item.title}の画面は準備中です。順次追加します。`,
                            )
                }
              >
                <span className="admin-card-icon" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="admin-card-text">
                  <strong>{item.title}</strong>
                  <span>{item.description}</span>
                  {item.title !== '問題追加・編集' &&
                    item.title !== 'ユーザ管理' &&
                    item.title !== '成績参照' &&
                    item.title !== '試験日の設定' && <small>準備中</small>}
                </span>
                <span aria-hidden="true">→</span>
              </button>
            ))}
            {live &&
              [
                {
                  title: 'お知らせ管理',
                  description: 'お知らせの登録・表示期間の変更・復元を行う',
                  icon: '✉',
                  href: '/admin/announcements',
                },
                {
                  title: '模擬試験の設定',
                  description: '模擬試験の問題・時間制限を設定する',
                  icon: '▤',
                  href: '/admin/mock-exams',
                },
                {
                  title: '記述・経験記述の採点',
                  description:
                    '採点待ちの記述・経験記述をユーザ別に確認・採点する',
                  icon: '✓',
                  href: '/peer-reviews?from=admin',
                },
                {
                  title: '経験記述のフォーマット',
                  description: '経験記述のフォーマットを登録・編集する',
                  icon: '▧',
                  href: '/admin/experience-formats',
                },
              ].map((item) => (
                <a className="admin-menu-card" href={item.href} key={item.href}>
                  <span className="admin-card-icon" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="admin-card-text">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </a>
              ))}
          </div>
          <FloatingNotice message={notice} onDismiss={() => setNotice('')} />
        </section>
        <section
          className="admin-thanks"
          aria-label="マスコットからのメッセージ"
        >
          <LocalImage
            filename="mascot.png"
            alt="マスコット"
            className="admin-thanks-mascot"
          />
          <div>
            <p className="home-eyebrow">マスコットから、ありがとう。</p>
            <p className="admin-thanks-message">
              いつも管理してくれてありがとう！
              <br />
              みんなの学びを支えてくれているね。
            </p>
            <p>管理者さんも、学習ホームから問題に挑戦できるよ！</p>
          </div>
        </section>
      </main>
      <footer className="home-footer">
        <span>〇〇建設株式会社</span>
        <span>施工管理技士 学習アプリ</span>
      </footer>
    </div>
  );
}
