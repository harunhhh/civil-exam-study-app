import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { PreviewAccessContext } from '../../src/components/PreviewAccessContext';
import MascotNotice from '../../src/components/MascotNotice';
import HomeNoticeBox from '../../src/components/HomeNoticeBox';
import LearnerHeader from '../../src/components/LearnerHeader';
import MockExamQuestionDetails from '../../src/pages/admin/MockExamQuestionDetails';
import AnnouncementLearningProgress from '../../src/components/AnnouncementLearningProgress';
import MockExamHomePanel from '../../src/components/MockExamHomePanel';
import A09AnnouncementsPage from '../../src/pages/admin/A09AnnouncementsPage';
import S02HomePage from '../../src/pages/learner/S02HomePage';
import type { WorkspaceRecord } from '../../src/api/importWorkspace';
import '../../src/styles/global.css';
import '../../src/styles/home.css';
const noop = () => {};
const choiceImages = Object.fromEntries(
  [1, 2, 3, 4].map((i) => [
    `${i}．`,
    [{ label: `選択肢${i}`, url: `/api/fixture/choice-${i}.svg` }],
  ]),
);
const record: WorkspaceRecord = {
  question_id: 1,
  version: 1,
  deleted_at: null,
  exam_type: 'first',
  question_type: 'choice',
  grade: 1,
  year: 2026,
  number: 1,
  field_id: null,
  text: '',
  images: [{ image_path: 'images/problem.svg', label: '問題図' }],
  blanks: [
    {
      label: '1',
      correct_answer: '2．',
      choices: ['1．', '2．', '3．', '4．'],
      choice_images: choiceImages,
      alt_answers: [],
      images: [{ image_path: 'images/explanation.svg', label: '解説図' }],
    },
  ],
};
export default function Fixture() {
  const [mode, setMode] = useState('preview');
  const admin = mode === 'admin' || mode === 'answers';
  return (
    <PreviewAccessContext.Provider
      value={{
        isAdmin: admin,
        currentUser: {
          id: 2,
          email: 'fixture@example.com',
          name: '架空利用者',
          role: admin ? 'admin' : 'learner',
        },
        onAdmin: noop,
      }}
    >
      <nav aria-label="検証画面">
        {[
          'preview',
          'second',
          'answers',
          'notices',
          'panel',
          'admin',
          'home',
        ].map((value) => (
          <button key={value} onClick={() => setMode(value)}>
            {value}
          </button>
        ))}
      </nav>
      {mode === 'preview' && (
        <MockExamQuestionDetails record={record} subNumber={null} />
      )}
      {mode === 'second' && (
        <MockExamQuestionDetails
          record={{
            ...record,
            question_id: 2,
            exam_type: 'second',
            question_type: 'fill_in',
            text: '大問の文章',
            sub_questions: [
              { number: 1, text: '空欄{{イ}}の文章' },
              { number: 2, text: '空欄{{ロ}}の文章' },
            ],
            blanks: [
              {
                label: 'イ',
                sub_question_number: 1,
                correct_answer: '計画',
                choices: ['計画', '確認'],
                alt_answers: [],
              },
              {
                label: 'ロ',
                sub_question_number: 2,
                correct_answer: '安全',
                choices: null,
                alt_answers: [],
              },
            ],
          }}
          subNumber={null}
        />
      )}
      {mode === 'answers' && <AnnouncementLearningProgress noticeId={1} />}
      {mode === 'notices' && (
        <>
          <LearnerHeader
            activePage="home"
            onHome={noop}
            onMyPage={noop}
            onExit={noop}
          />
          <MascotNotice canCheck onPractice={noop} />
          <HomeNoticeBox canCheck onPractice={noop} />
        </>
      )}
      {mode === 'panel' && <MockExamHomePanel />}
      {mode === 'admin' && (
        <A09AnnouncementsPage onHome={noop} onMyPage={noop} onExit={noop} />
      )}
      {mode === 'home' && (
        <S02HomePage
          nextExam={null}
          onExit={noop}
          onMyPage={noop}
          onStartQuiz={noop}
          onNoticePractice={noop}
          getFilters={async () => ({ fields: [], years: [] })}
        />
      )}
    </PreviewAccessContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
