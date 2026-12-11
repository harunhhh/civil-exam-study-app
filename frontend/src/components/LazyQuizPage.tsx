import { lazy, Suspense, type ComponentProps } from 'react';
import type S04QuizPage from '../pages/learner/S04QuizPage';

const QuizPage = lazy(() => import('../pages/learner/S04QuizPage'));

export default function LazyQuizPage(
  props: ComponentProps<typeof S04QuizPage>,
) {
  return (
    <Suspense
      fallback={
        <p className="live-loading" role="status">
          学習画面を読み込み中…
        </p>
      }
    >
      <QuizPage {...props} />
    </Suspense>
  );
}
