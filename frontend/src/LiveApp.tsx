import MockExamLaunchPage from './pages/learner/MockExamLaunchPage';
import MockExamTargetMissing from './pages/admin/MockExamTargetMissing';
import { positiveId } from './pages/admin/mockExamTarget';
import MockExamPracticePage from './pages/learner/MockExamPracticePage';
import MockExamReviewPage from './pages/learner/MockExamReviewPage';
import MockFeedbackPage from './pages/learner/MockFeedbackPage';
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { usePageRoute } from './navigation/usePageRoute';
import {
  accessiblePage,
  pageForPath,
  PAGE_PATHS,
  type Page,
} from './navigation/routes';
import S01LoginPage from './pages/learner/S01LoginPage';
import S02HomePage from './pages/learner/S02HomePage';
import S06MyPage from './pages/learner/S06MyPage';
import { japanToday } from './pages/admin/examDatesPreview';
import { reportStage } from './pages/admin/reportDisplay';
import S04QuizPage from './components/LazyQuizPage';
import type { QuizStart, QuizQuestion } from './pages/learner/quizPreviewData';
import { PreviewAccessContext } from './components/PreviewAccessContext';
import {
  api,
  ApiError,
  SESSION_ENDED_EVENT,
  type CurrentUser,
} from './api/client';
import {
  getQuizFilters,
  createQuiz,
  gradeQuiz,
  type ApiFilters,
} from './api/quiz';
import type { LearningSessionClient } from './api/learningSessions';
import './styles/live.css';
import AnnouncementPracticePage from './pages/learner/AnnouncementPracticePage';
import S07WrittenReviewPage from './pages/learner/S07WrittenReviewPage';
type NextExam = {
  exam_date_id: number;
  name: string;
  exam_date: string;
  days_remaining: number;
} | null;
const QuestionBrowsePage = lazy(
  () => import('./pages/learner/QuestionBrowsePage'),
);
// 管理者の画面は、開いたときに読み込む（学習者が最初に読み込む量を減らす）
const MockExamResultsPage = lazy(
  () => import('./pages/admin/MockExamResultsPage'),
);
const MockExamGradingPage = lazy(
  () => import('./pages/admin/MockExamGradingPage'),
);
const A04QuestionAddPage = lazy(
  () => import('./pages/admin/A04QuestionAddPage'),
);
const A06ExamDatesPage = lazy(() => import('./pages/admin/A06ExamDatesPage'));
const A08GradesPage = lazy(() => import('./pages/admin/A08GradesPage'));
const A03QuestionEditPage = lazy(
  () => import('./pages/admin/A03QuestionEditPage'),
);
const A12ReportListPage = lazy(() => import('./pages/admin/A12ReportListPage'));
const A02UserManagementPage = lazy(
  () => import('./pages/admin/A02UserManagementPage'),
);
const A01AdminMenuPage = lazy(() => import('./pages/admin/A01AdminMenuPage'));
const A10MockExamsPage = lazy(() => import('./pages/admin/A10MockExamsPage'));
const A09AnnouncementsPage = lazy(
  () => import('./pages/admin/A09AnnouncementsPage'),
);
const A11ExperienceFormatsPage = lazy(
  () => import('./pages/admin/A11ExperienceFormatsPage'),
);
export default function LiveApp() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [ready, setReady] = useState(false);
  const { location, go } = usePageRoute();
  const pathname = location.split('?')[0];
  // 模擬試験の結果・採点の画面で使う ID（未指定・0 は null）
  const mockQuery = new URLSearchParams(location.split('?')[1]);
  const mockExamId = positiveId(mockQuery.get('exam'));
  const mockLearnerId = positiveId(mockQuery.get('learner'));
  const requestedPage = pageForPath(pathname);
  const page = accessiblePage(requestedPage, user?.role ?? null);
  const returnTo = useRef(
    requestedPage && requestedPage !== 'login' ? location : '/home',
  );
  const requestVersion = useRef(0);
  useEffect(() => {
    requestVersion.current += 1;
  }, [location, user]);
  useEffect(() => {
    if (!ready) return;
    if (pathname !== PAGE_PATHS[page]) {
      const query =
        requestedPage === page ? location.slice(pathname.length) : '';
      go(PAGE_PATHS[page] + query, true);
    }
  }, [ready, pathname, page, requestedPage, location, go]);
  const [today, setToday] = useState(japanToday);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(japanToday()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [exam, setExam] = useState<NextExam>(null);
  const [quiz, setQuiz] = useState<{
    route: string;
    start: QuizStart;
    questions: QuizQuestion[];
    filters: ApiFilters;
    persistence?: LearningSessionClient;
  } | null>(null);
  const activeQuiz = quiz?.route === location ? quiz : null;
  useEffect(() => {
    let active = true;
    api<CurrentUser>('/auth/me')
      .then((value) => {
        if (active) setUser(value);
      })
      .catch((error) => {
        if (active && (!(error instanceof ApiError) || error.status !== 401))
          setNotice(error.message);
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    // 別の場所でのログインや期限切れで使えなくなったら、理由を出してログイン画面へ戻す
    function onSessionEnded(event: Event) {
      requestVersion.current += 1;
      setUser(null);
      setQuiz(null);
      setExam(null);
      go('/login', true);
      setNotice(
        (event as CustomEvent<string>).detail ||
          'ログインが無効になりました。もう一度ログインしてください。',
      );
    }
    window.addEventListener(SESSION_ENDED_EVENT, onSessionEnded);
    return () =>
      window.removeEventListener(SESSION_ENDED_EVENT, onSessionEnded);
  }, [go]);
  useEffect(() => {
    if (!user) return;
    let active = true;
    api<NextExam>('/exam-dates/next')
      .then((value) => {
        if (active) setExam(value);
      })
      .catch((error) => {
        if (active) setNotice(error.message);
      });
    return () => {
      active = false;
    };
  }, [user, quiz, page, today]);
  async function logout() {
    if (busy) return;
    setBusy(true);
    try {
      await api<void>('/auth/logout', { method: 'POST' });
      requestVersion.current += 1;
      setUser(null);
      go('/login', true);
      setQuiz(null);
      setExam(null);
      setNotice('');
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : 'ログアウトできませんでした。',
      );
    } finally {
      setBusy(false);
    }
  }
  async function startQuiz(start: QuizStart) {
    const version = requestVersion.current;
    if (start.mode === 'test') {
      const [questions, filters] = await Promise.all([
        createQuiz(start),
        getQuizFilters(start.grade),
      ]);
      if (requestVersion.current !== version) return;
      setQuiz({
        route: `/practice?grade=${start.grade}&mode=test`,
        start,
        questions,
        filters,
      });
      go(`/practice?grade=${start.grade}&mode=test`);
      setNotice('');
      window.scrollTo({ top: 0 });
      return;
    }
    const { startLearning } = await import('./api/learningSessions');
    const filters = await getQuizFilters(
      start.grade,
      start.examType === 'first' ? 'first' : undefined,
    );
    const persistence = await startLearning(start);
    if (requestVersion.current !== version) return;
    setQuiz({
      route: `/practice?grade=${start.grade}`,
      start,
      questions: persistence.snapshot.questions,
      filters,
      persistence,
    });
    go(`/practice?grade=${start.grade}`);
    setNotice('');
    window.scrollTo({ top: 0 });
  }
  async function resumeQuiz(grade: number) {
    const version = requestVersion.current;
    const { resumeLearning, restoredStart } =
      await import('./api/learningSessions');
    const [persistence, filters] = await Promise.all([
      resumeLearning(grade),
      getQuizFilters(grade),
    ]);
    if (requestVersion.current !== version) return;
    setQuiz({
      route: `/practice?grade=${grade}`,
      start: restoredStart(persistence.snapshot),
      questions: persistence.snapshot.questions,
      filters,
      persistence,
    });
    go(`/practice?grade=${grade}`);
    setNotice('');
    window.scrollTo({ top: 0 });
  }
  useEffect(() => {
    if (!ready || !user || page !== 'practice' || activeQuiz) return;
    let active = true;
    const query = new URLSearchParams(location.split('?')[1]);
    const grade = Number(query.get('grade'));
    void (async () => {
      try {
        if (![1, 2].includes(grade) || query.get('mode') === 'test') {
          throw new Error(
            '学習ホームから学習を開始してください。模擬テストは再読み込みでリセットされます。',
          );
        }
        const { resumeLearning, restoredStart } =
          await import('./api/learningSessions');
        const [persistence, filters] = await Promise.all([
          resumeLearning(grade),
          getQuizFilters(grade),
        ]);
        if (active)
          setQuiz({
            route: location,
            start: restoredStart(persistence.snapshot),
            questions: persistence.snapshot.questions,
            filters,
            persistence,
          });
      } catch (error) {
        if (!active) return;
        go('/home', true);
        setNotice(
          error instanceof Error
            ? error.message
            : '学習を再開できませんでした。',
        );
      }
    })();
    return () => {
      active = false;
    };
  }, [ready, user, page, activeQuiz, location, go]);
  if (!ready)
    return (
      <p className="live-loading" role="status">
        ログイン状態を確認しています…
      </p>
    );
  if (!user)
    return (
      <>
        {notice && (
          <p className="live-notice" role="alert">
            {notice}
          </p>
        )}
        <S01LoginPage
          onSuccess={(value) => {
            setUser(value);
            const target = pageForPath(returnTo.current.split('?')[0]);
            const destination = accessiblePage(target, value.role);
            go(
              destination === target
                ? returnTo.current
                : PAGE_PATHS[destination],
              true,
            );
            returnTo.current = '/home';
            setNotice('');
          }}
        />
      </>
    );
  function navigate(next: Page) {
    requestVersion.current += 1;
    setQuiz(null);
    go(PAGE_PATHS[next]);
    setNotice('');
    window.scrollTo({ top: 0 });
  }
  return (
    <PreviewAccessContext.Provider
      value={{
        isAdmin: user.role === 'admin',
        currentUser: user,
        onAdmin: () => {
          if (user.role === 'admin') navigate('admin');
        },
      }}
    >
      {notice && (
        <p className="live-notice" role="status">
          {notice}
        </p>
      )}
      <Suspense
        fallback={
          <p className="live-loading" role="status">
            画面を読み込み中です…
          </p>
        }
      >
        {page === 'browse' ? (
          <Suspense
            fallback={
              <p className="live-loading" role="status">
                問題閲覧を読み込み中です…
              </p>
            }
          >
            <QuestionBrowsePage
              key={location}
              query={location.split('?')[1] ?? 'grade=2'}
              onHome={() => navigate('home')}
              onMyPage={() => navigate('mypage')}
              onExit={() => void logout()}
            />
          </Suspense>
        ) : page === 'practice' ? (
          activeQuiz ? (
            <S04QuizPage
              start={activeQuiz.start}
              onHome={() => navigate('home')}
              onMyPage={() => navigate('mypage')}
              onExit={() => void logout()}
              live={{
                initialQuestions: activeQuiz.questions,
                filters: activeQuiz.filters,
                getFilters: getQuizFilters,
                createSession: createQuiz,
                grade: gradeQuiz,
                persistence: activeQuiz.persistence,
              }}
            />
          ) : (
            <p className="live-loading" role="status">
              学習を再開しています…
            </p>
          )
        ) : page === 'mypage' ? (
          <S06MyPage
            key={user.id}
            live
            onHome={() => navigate('home')}
            onExit={() => void logout()}
          />
        ) : page === 'question-add' && user.role === 'admin' ? (
          <A04QuestionAddPage
            key={location}
            location={location}
            live
            onManageDetails={() => navigate('question-edit')}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'exam-dates' && user.role === 'admin' ? (
          <A06ExamDatesPage
            live
            exams={[]}
            onChange={() => {}}
            today={today}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'grades' && user.role === 'admin' ? (
          <A08GradesPage
            live
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'reports' && user.role === 'admin' ? (
          <A12ReportListPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
            onEditQuestion={(report, record) => {
              const stage = record?.exam_type ?? reportStage(report);
              go(
                `/admin/questions?report=${report.report_id}&question=${report.question_id}&stage=${stage}`,
              );
            }}
          />
        ) : page === 'question-edit' && user.role === 'admin' ? (
          <A03QuestionEditPage
            live
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
            onAddMode={() => navigate('question-add')}
          />
        ) : page === 'users' && user.role === 'admin' ? (
          <A02UserManagementPage
            live
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
            onSessionChange={async () => {
              try {
                setUser(await api<CurrentUser>('/auth/me'));
              } catch (error) {
                if (error instanceof ApiError && error.status === 401) {
                  setUser(null);
                  setQuiz(null);
                  setExam(null);
                  go('/login', true);
                  setNotice(
                    'アカウントの変更によりログインが無効になりました。再度ログインしてください。',
                  );
                } else
                  setNotice(
                    '変更は保存済みですが、ログイン状態を確認できませんでした。接続状態を確認してください。',
                  );
              }
            }}
          />
        ) : page === 'admin' && user.role === 'admin' ? (
          <A01AdminMenuPage
            live
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
            onAddQuestion={() => navigate('question-add')}
            onEditQuestion={() => navigate('question-edit')}
            onUserManagement={() => navigate('users')}
            onGrades={() => navigate('grades')}
            onExamDates={() => navigate('exam-dates')}
          />
        ) : page === 'announcements' && user.role === 'admin' ? (
          <A09AnnouncementsPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'notice-practice' ? (
          <AnnouncementPracticePage
            key={`${user.id}:${location}`}
            id={Number(
              new URLSearchParams(location.split('?')[1]).get('notice'),
            )}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : (page === 'mock-exam-grading' || page === 'mock-exam-results') &&
          user.role === 'admin' &&
          // 試験（採点は学習者も）の指定がなければ API を呼ばずに案内する（未指定で 422 になっていた）
          (!mockExamId || (page === 'mock-exam-grading' && !mockLearnerId)) ? (
          <MockExamTargetMissing
            examId={mockExamId}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-exam-grading' && user.role === 'admin' ? (
          <MockExamGradingPage
            key={location}
            examId={mockExamId!}
            learnerId={mockLearnerId!}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-exam-results' && user.role === 'admin' ? (
          <MockExamResultsPage
            key={location}
            examId={mockExamId!}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-exam-settings' && user.role === 'admin' ? (
          <A10MockExamsPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'experience-formats' && user.role === 'admin' ? (
          <A11ExperienceFormatsPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-exam-practice' ? (
          <MockExamPracticePage
            key={location}
            attemptId={
              new URLSearchParams(location.split('?')[1]).get('attempt') ??
              undefined
            }
            individual={
              new URLSearchParams(location.split('?')[1]).get('individual') ===
              '1'
            }
            retake={
              new URLSearchParams(location.split('?')[1]).get('retake') === '1'
            }
            randomize={
              new URLSearchParams(location.split('?')[1]).get('randomize') ===
              '1'
            }
            examId={Number(
              new URLSearchParams(location.split('?')[1]).get('exam'),
            )}
            sectionKey={
              new URLSearchParams(location.split('?')[1]).get('section') ??
              'main'
            }
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-exam-launch' ? (
          <MockExamLaunchPage
            key={location}
            examId={Number(
              new URLSearchParams(location.split('?')[1]).get('exam'),
            )}
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'mock-feedback' ? (
          <MockFeedbackPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : page === 'peer-reviews' ? (
          <MockExamReviewPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
            onAdminMenu={
              user.role === 'admin' &&
              new URLSearchParams(location.split('?')[1]).get('from') ===
                'admin'
                ? () => navigate('admin')
                : undefined
            }
          />
        ) : page === 'written-review' ? (
          <S07WrittenReviewPage
            onHome={() => navigate('home')}
            onMyPage={() => navigate('mypage')}
            onExit={() => void logout()}
          />
        ) : (
          <S02HomePage
            onExit={() => void logout()}
            nextExam={
              exam
                ? {
                    id: exam.exam_date_id,
                    name: exam.name,
                    date: exam.exam_date,
                    days: exam.days_remaining,
                  }
                : null
            }
            onMyPage={() => navigate('mypage')}
            onStartQuiz={startQuiz}
            onResumeQuiz={resumeQuiz}
            onNoticePractice={(id) => go(`/notice-practice?notice=${id}`)}
            getFilters={getQuizFilters}
            onBrowse={(query) => {
              requestVersion.current += 1;
              setQuiz(null);
              go(`/questions?${query}`);
            }}
          />
        )}
      </Suspense>
    </PreviewAccessContext.Provider>
  );
}
