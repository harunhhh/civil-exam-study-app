import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { PreviewAccessContext } from '../../src/components/PreviewAccessContext';
import A09AnnouncementsPage from '../../src/pages/admin/A09AnnouncementsPage';
import A10MockExamsPage from '../../src/pages/admin/A10MockExamsPage';
import A11ExperienceFormatsPage from '../../src/pages/admin/A11ExperienceFormatsPage';
import MockExamResultsPage from '../../src/pages/admin/MockExamResultsPage';
import MockExamGradingPage from '../../src/pages/admin/MockExamGradingPage';
import { paperTemplate } from '../../src/experience/paperTemplate';
import type { Announcement } from '../../src/api/announcements';
import type { MockExam } from '../../src/api/mockExams';
import { Button, Select } from '../../src/components/ui';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/styles/admin.css';
import '../../src/styles/home.css';
import '../../src/styles/quiz.css';

const now = '2026-11-05T01:00:00Z';
const calls: { url: string; method: string; body: unknown }[] = [];
const notices: Announcement[] = [];
const format = {
  ...paperTemplate(),
  experience_format_id: 1,
  title: '確認用の経験記述',
  updated_at: now,
  answer_count: 0,
};
const record = {
  question_id: 1,
  exam_type: 'second',
  grade: 2,
  year: 2025,
  number: 1,
  text: '確認用の問題文\n改行した説明 {{イ}}',
  question_type: 'fill_in',
  version: 1,
  images: [],
  sub_questions: [],
  blanks: [
    {
      blank_id: 1,
      label: 'イ',
      correct_answer: '確認用正答',
      alt_answers: [],
      choices: ['確認用正答', '別の選択肢'],
      explanation: '確認用の解説',
      images: [],
    },
  ],
};
const mock: MockExam = {
  mock_exam_id: 1,
  title: '確認用の模擬試験',
  grade: '2',
  exam_stage: '2',
  grading_mode: 'peer',
  time_limit_minutes: 135,
  reviewer_user_id: 1,
  is_published: false,
  updated_at: now,
  question_ids: [1],
  question_summaries: [{ question_id: 1, grade: 2, year: 2025, number: 1 }],
  sections: [
    {
      key: 'main',
      time_limit_minutes: 135,
      items: [{ question_id: 1, experience_format_id: null }],
    },
  ],
};
const people = [
  {
    user_id: 1,
    name: '確認用管理者',
    email: 'admin@example.invalid',
    role: 'admin',
    is_studying: false,
  },
  {
    user_id: 2,
    name: '確認用学習者',
    email: 'learner@example.invalid',
    role: 'learner',
    is_studying: true,
  },
];
let lastBody: unknown = null;
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.origin);
  const route = url.pathname.replace(/^\/api/, '');
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  calls.push({ url: url.pathname + url.search, method, body });
  if (method !== 'GET') lastBody = body;
  const json = (value: unknown) =>
    new Response(JSON.stringify(value), {
      headers: { 'Content-Type': 'application/json' },
    });
  if (route === '/admin/announcements') {
    if (method === 'POST') {
      notices.push({
        ...body,
        announcement_id: notices.length + 1,
        version: 1,
        created_at: now,
        published_at: now,
        deleted_at: null,
        status: 'published',
        checked: false,
        question_ids: body.question_ids ?? [],
        first_exam_question_ids: body.first_exam_question_ids ?? [],
        mock_exam_id: null,
      });
      return json(notices.at(-1));
    }
    return json({ items: notices, has_more: false });
  }
  if (route === '/admin/import-workspace/record-years')
    return json({
      first: { '1': [2025], '2': [2025] },
      second: { '1': [2025], '2': [2025] },
    });
  if (route === '/admin/fields')
    return json({ items: [{ field_id: 1, name: '確認用分野' }], total: 1 });
  if (route === '/admin/subfields') return json({ items: [], total: 0 });
  if (route === '/admin/import-workspace/records')
    return json({ items: [record], total: 1 });
  if (route === '/admin/mock-exams/first-question-sources')
    return json({ items: [], has_more: false });
  if (route === '/admin/mock-exams')
    return json(
      method === 'GET'
        ? { items: [mock], has_more: false }
        : { ...mock, ...body },
    );
  if (route === '/admin/mock-exams/1') return json({ ...mock, ...body });
  if (route === '/admin/mock-exams/1/reviewer-assignments')
    return json({
      mock_exam_id: 1,
      title: mock.title,
      updated_at: now,
      default_reviewer: people[0],
      is_published: false,
      grading_mode: 'peer',
      candidates: people,
      examinees: [
        {
          ...people[1],
          reviewer: people[0],
          answer_count: 1,
          pending_count: 0,
        },
      ],
    });
  if (route === '/admin/mock-exams/1/results')
    return json({
      mock_exam_id: 1,
      title: mock.title,
      studying_count: 1,
      completed_count: 1,
      started_count: 1,
      total: 1,
      items: [
        {
          ...people[1],
          sections: [{ key: 'main', purpose: 'assigned', status: 'completed' }],
        },
      ],
    });
  if (route === '/admin/mock-exams/1/results/2')
    return json({
      user_id: 2,
      name: people[1].name,
      mock_exam_title: mock.title,
      sections: [
        {
          key: 'main',
          purpose: 'assigned',
          attempt_id: 'fixture-attempt',
          started_at: now,
          finished_at: '2026-11-05T02:00:00Z',
          grading_mode: 'peer',
          units: [
            {
              unit_index: 0,
              title: '確認用問題1',
              text: record.text,
              images: [],
              sub_questions: [],
              answers: [
                { label: 'イ', answer: '確認用の回答', is_correct: true },
              ],
              model_answer: '確認用正答',
              grading_items: [],
              feedback: null,
            },
          ],
        },
      ],
    });
  if (route.endsWith('/feedback'))
    return json({
      sent_count: body.items.length,
      updated_count: body.items.length,
    });
  if (route === '/admin/experience-formats')
    return json(method === 'GET' ? [format] : { ...format, ...body });
  if (route === '/admin/experience-formats/1')
    return json({ ...format, ...body });
  return json({ detail: `未定義の架空API: ${route}` });
};

export function Fixture() {
  const [screen, setScreen] = useState(
    new URLSearchParams(location.search).get('screen') ?? 'notices',
  );
  const [trace, setTrace] = useState('');
  const navigation = { onHome() {}, onMyPage() {}, onExit() {} };
  return (
    <PreviewAccessContext.Provider
      value={{
        isAdmin: true,
        currentUser: {
          id: 1,
          email: people[0].email,
          name: people[0].name,
          role: 'admin',
        },
        onAdmin() {},
      }}
    >
      <aside style={{ padding: 16, background: '#eef5e8' }}>
        <p>担当Cの確認画面：架空APIのみ・実DBに接続しません。</p>
        <Select label="確認する画面" value={screen} onValueChange={setScreen}>
          <option value="notices">お知らせ</option>
          <option value="mocks">模擬試験管理</option>
          <option value="results">受験状況</option>
          <option value="grading">管理者採点</option>
          <option value="experience">経験記述編集</option>
        </Select>
        <Button
          type="button"
          onClick={() => setTrace(JSON.stringify({ calls, lastBody }, null, 2))}
        >
          API記録を表示
        </Button>
        {trace && (
          <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {trace}
          </pre>
        )}
      </aside>
      <section key={screen}>
        {screen === 'notices' ? (
          <A09AnnouncementsPage {...navigation} />
        ) : screen === 'mocks' ? (
          <A10MockExamsPage {...navigation} />
        ) : screen === 'results' ? (
          <MockExamResultsPage examId={1} {...navigation} />
        ) : screen === 'grading' ? (
          <MockExamGradingPage examId={1} learnerId={2} {...navigation} />
        ) : (
          <A11ExperienceFormatsPage {...navigation} />
        )}
      </section>
    </PreviewAccessContext.Provider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
