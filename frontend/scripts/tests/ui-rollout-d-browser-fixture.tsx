// 開発検証専用。通常ルートには接続せず、保存APIも使用しない。
import { createRoot } from 'react-dom/client';
import S04QuizPage from '../../src/pages/learner/S04QuizPage';
import type { QuizQuestion } from '../../src/pages/learner/quizPreviewData';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/styles/home.css';
import '../../src/styles/quiz.css';
import '../../src/styles/mypage.css';
import '../../src/styles/report.css';
// 誤って送信操作をしても、実APIへ通信しない。
window.fetch = async () =>
  new Response(JSON.stringify({ detail: '確認画面では保存しません。' }), {
    status: 503,
    headers: { 'Content-Type': 'application/json' },
  });
const choices = ['1．', '2．', '3．', '4．'];
const question: QuizQuestion = {
  question_id: 1,
  grade: 2,
  year: 2025,
  number: 1,
  field: '確認用',
  exam_type: 'first',
  question_type: 'choice',
  text: '画像の番号が2の選択肢を選んでください。',
  diagram: false,
  images: [],
  blanks: [
    {
      blank_id: 1,
      label: '解答',
      choices,
      choice_images: Object.fromEntries(
        choices.map((choice, index) => [
          choice,
          [
            {
              label: `選択肢${index + 1}`,
              url: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="#eef5e8"/><text x="65" y="52" font-size="40">${index + 1}</text></svg>`)}`,
            },
          ],
        ]),
      ),
    },
  ],
};
createRoot(document.getElementById('root')!).render(
  <S04QuizPage
    start={{ grade: 2, mode: 'random', count: 1, examType: 'first' }}
    onHome={() => {}}
    onMyPage={() => {}}
    onExit={() => {}}
    live={{
      initialQuestions: [question],
      filters: {
        grades: [1, 2],
        years: [2025],
        fields: ['確認用'],
        subfields: [],
      },
      createSession: async () => [question],
      grade: async (_, answers) => [
        {
          blank_id: 1,
          is_correct: answers[1] === choices[1],
          correct_answer: choices[1],
          explanation: '画像2が正解です。',
        },
      ],
    }}
  />,
);
