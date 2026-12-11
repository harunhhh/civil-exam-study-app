import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import YearMultiSelect from '../../src/components/YearMultiSelect';
import WrittenReviewHistory from '../../src/components/WrittenReviewHistory';
import PermanentDeleteButton from '../../src/components/PermanentDeleteButton';
import NoticePairSettings from '../../src/components/NoticePairSettings';
import QuestionLinkPicker from '../../src/components/QuestionLinkPicker';
import S02HomePage from '../../src/pages/learner/S02HomePage';
import S04QuizPage from '../../src/pages/learner/S04QuizPage';
import { PreviewAccessContext } from '../../src/components/PreviewAccessContext';
import type {
  NoticeReviewerAssignment,
  AnnouncementQuestionSelection,
} from '../../src/api/announcements';
import type {
  QuizQuestion,
  QuizStart,
} from '../../src/pages/learner/quizPreviewData';
import '../../src/styles/global.css';
import '../../src/styles/home.css';
import '../../src/styles/written-answers.css';
const noop = () => {};
const filters = {
  grades: [1, 2],
  fields: ['土工'],
  years: [2026, 2025, 2024, 2018],
  subfields: [{ field: '土工', subfield_id: 12, theme: '', name: '施工計画' }],
};
const question: QuizQuestion = {
  question_id: 1,
  grade: 2,
  year: 2026,
  number: 1,
  field: '土工',
  text: '自由記述を答えてください。',
  diagram: false,
  question_type: 'short_answer',
  peer_review_required: true,
  blanks: [{ blank_id: 1, label: 'イ', choices: null }],
};
export default function Fixture() {
  const [mode, setMode] = useState('years');
  const [years, setYears] = useState<number[]>([]);
  const [start, setStart] = useState<QuizStart | null>(null);
  const [pairs, setPairs] = useState<NoticeReviewerAssignment[] | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [questions, setQuestions] = useState<number[]>([1]);
  const [selections, setSelections] = useState<AnnouncementQuestionSelection[]>(
    [],
  );
  return (
    <PreviewAccessContext.Provider
      value={{
        isAdmin: mode === 'pairs' || mode === 'delete' || mode === 'picker',
        currentUser: {
          id: 2,
          email: 'fixture@example.com',
          role: 'learner',
          name: '架空学習者',
        },
        onAdmin: noop,
      }}
    >
      <nav aria-label="検証画面">
        {['years', 'home', 'review', 'pairs', 'delete', 'picker', 'quiz'].map(
          (value) => (
            <button key={value} onClick={() => setMode(value)}>
              {value}
            </button>
          ),
        )}
      </nav>
      {mode === 'years' && (
        <>
          <YearMultiSelect
            years={filters.years}
            selectedYears={years}
            onChange={setYears}
          />
          <output aria-label="選択年度">{years.join(',')}</output>
        </>
      )}
      {mode === 'home' && (
        <>
          <S02HomePage
            nextExam={null}
            onMyPage={noop}
            onExit={noop}
            onNoticePractice={noop}
            onStartQuiz={setStart}
            getFilters={async () => filters}
          />
          <output aria-label="出題条件">{JSON.stringify(start)}</output>
        </>
      )}
      {mode === 'review' && <WrittenReviewHistory kind="second" />}
      {mode === 'pairs' && (
        <>
          <NoticePairSettings
            questionIds={[1]}
            mockExamIds={[]}
            audience="learners"
            value={pairs}
            onChange={setPairs}
          />
          <output aria-label="採点者の設定">{JSON.stringify(pairs)}</output>
        </>
      )}
      {mode === 'delete' &&
        (deleted ? (
          <p>削除済み一覧から取り除きました</p>
        ) : (
          <PermanentDeleteButton
            kind="questions"
            recordId={1}
            onDeleted={() => setDeleted(true)}
          />
        ))}
      {mode === 'picker' && (
        <QuestionLinkPicker
          selected={questions}
          onChange={setQuestions}
          questionSelections={selections}
          onQuestionSelectionsChange={setSelections}
        />
      )}
      {mode === 'quiz' && (
        <S04QuizPage
          start={{ grade: 2, mode: 'random', count: 1 }}
          onHome={noop}
          onMyPage={noop}
          onExit={noop}
          live={{
            initialQuestions: [question],
            filters,
            createSession: async () => [question],
            grade: async () => [
              {
                blank_id: 1,
                correct_answer: '模範解答',
                is_correct: null,
                explanation: null,
              },
            ],
          }}
        />
      )}
    </PreviewAccessContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
