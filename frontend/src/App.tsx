import LiveApp from './LiveApp';
import {
  japanToday,
  nearestExam,
  sampleExamDates,
} from './pages/admin/examDatesPreview';
import { PreviewAccessContext } from './components/PreviewAccessContext';
import './styles/admin.css';
import { lazy, Suspense, useEffect, useState } from 'react';
import S01LoginPage from './pages/learner/S01LoginPage';
import S02HomePage from './pages/learner/S02HomePage';
import S06MyPage from './pages/learner/S06MyPage';
import S04QuizPage from './components/LazyQuizPage';
import { type QuizStart } from './pages/learner/quizPreviewData';
import './styles/quiz.css';
import './styles/home.css';
import './styles/mypage.css';

// 管理者の画面は、開いたときに読み込む（LiveApp と同じ。最初に読み込む量を減らす）
const A06ExamDatesPage = lazy(() => import('./pages/admin/A06ExamDatesPage'));
const A08GradesPage = lazy(() => import('./pages/admin/A08GradesPage'));
const A02UserManagementPage = lazy(
  () => import('./pages/admin/A02UserManagementPage'),
);
const A03QuestionEditPage = lazy(
  () => import('./pages/admin/A03QuestionEditPage'),
);
const A04QuestionAddPage = lazy(
  () => import('./pages/admin/A04QuestionAddPage'),
);
const A01AdminMenuPage = lazy(() => import('./pages/admin/A01AdminMenuPage'));

type PreviewPage =
  | 'home'
  | 'mypage'
  | 'quiz'
  | 'admin'
  | 'question-add'
  | 'exam-dates'
  | 'grades'
  | 'users'
  | 'question-edit'
  | null;
function PreviewApp() {
  const [page, setPage] = useState<PreviewPage>(() => {
    if (!import.meta.env.DEV) return null;
    const preview = new URLSearchParams(window.location.search).get('preview');
    return preview === 'home' ||
      preview === 'mypage' ||
      preview === 'quiz' ||
      ((preview === 'admin' ||
        preview === 'question-add' ||
        preview === 'question-edit' ||
        preview === 'users' ||
        preview === 'grades' ||
        preview === 'exam-dates') &&
        new URLSearchParams(window.location.search).get('role') === 'admin')
      ? preview
      : null;
  });
  const [isAdmin, setIsAdmin] = useState(
    () =>
      import.meta.env.DEV &&
      new URLSearchParams(window.location.search).get('role') === 'admin',
  );
  const [quizStart, setQuizStart] = useState<QuizStart>({
    grade: 2,
    mode: 'random',
    count: 10,
  });
  const [today, setToday] = useState(japanToday);
  const [exams, setExams] = useState(() => sampleExamDates(japanToday()));
  useEffect(() => {
    const timer = window.setInterval(() => setToday(japanToday()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [goal, setGoal] = useState('');
  useEffect(() => {
    if (page) document.querySelector<HTMLElement>('[data-page-title]')?.focus();
  }, [page]);
  function navigate(next: PreviewPage) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set('preview', next);
    else url.searchParams.delete('preview');
    if (next && isAdmin) url.searchParams.set('role', 'admin');
    else url.searchParams.delete('role');
    window.history.replaceState(null, '', url);
    setPage(next);
    window.scrollTo({ top: 0 });
  }
  function exitPreview() {
    setGoal('');
    setIsAdmin(false);
    window.location.assign('/');
  }
  function renderPage() {
    if (page === 'exam-dates' && isAdmin)
      return (
        <A06ExamDatesPage
          exams={exams}
          onChange={setExams}
          today={today}
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
        />
      );
    if (page === 'grades' && isAdmin)
      return (
        <A08GradesPage
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
        />
      );
    if (page === 'users' && isAdmin)
      return (
        <A02UserManagementPage
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
        />
      );
    if (page === 'question-edit' && isAdmin)
      return (
        <A03QuestionEditPage
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
          onAddMode={() => navigate('question-add')}
        />
      );
    if (page === 'question-add' && isAdmin)
      return (
        <A04QuestionAddPage
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
          onEditMode={() => navigate('question-edit')}
        />
      );
    if (page === 'admin' && isAdmin)
      return (
        <A01AdminMenuPage
          onAddQuestion={() => navigate('question-add')}
          onEditQuestion={() => navigate('question-edit')}
          onUserManagement={() => navigate('users')}
          onGrades={() => navigate('grades')}
          onExamDates={() => navigate('exam-dates')}
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
        />
      );
    // 認証の代用にはしない。開発サーバーでのみプレビューを表示する。
    if (page === 'home')
      return (
        <S02HomePage
          nextExam={nearestExam(exams, today)}
          onExit={exitPreview}
          onMyPage={() => navigate('mypage')}
          onStartQuiz={(start) => {
            setQuizStart(start);
            navigate('quiz');
          }}
        />
      );
    if (page === 'quiz')
      return (
        <S04QuizPage
          start={quizStart}
          onHome={() => navigate('home')}
          onMyPage={() => navigate('mypage')}
          onExit={exitPreview}
        />
      );
    if (page === 'mypage')
      return (
        <S06MyPage
          onHome={() => navigate('home')}
          onExit={exitPreview}
          goal={goal}
          onGoalChange={setGoal}
        />
      );
    return <S01LoginPage />;
  }
  return (
    <PreviewAccessContext.Provider
      value={{ isAdmin, currentUser: null, onAdmin: () => navigate('admin') }}
    >
      <Suspense
        fallback={
          <p className="live-loading" role="status">
            画面を読み込み中です…
          </p>
        }
      >
        {renderPage()}
      </Suspense>
    </PreviewAccessContext.Provider>
  );
}

export default function App() {
  return import.meta.env.DEV &&
    new URLSearchParams(window.location.search).has('preview') ? (
    <PreviewApp />
  ) : (
    <LiveApp />
  );
}
