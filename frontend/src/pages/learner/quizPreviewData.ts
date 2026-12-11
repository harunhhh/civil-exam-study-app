// 開発プレビュー専用。実際の過去問・学習履歴は含まない。
export type QuizStart = {
  grade: number;
  mode: 'field' | 'year' | 'wrong' | 'random' | 'test';
  field?: string;
  // 分野の中の小分類で絞るとき（field と一緒に使う）
  subfieldId?: number;
  year?: number;
  // 複数年度または過去何年分かの年度一覧
  years?: number[];
  // ALL_QUESTIONS のときは条件に合う問題をすべて出す
  count: number;
  // 省略時はすべての形式（短文記述・誤りを正すは自己採点）
  questionType?: 'fill_in' | 'short_answer';
  examType?: 'first' | 'second';
  period?: '' | 'A' | 'B' | '前期' | '後期';
};
export const ALL_QUESTIONS = Number.POSITIVE_INFINITY;
export type QuizQuestion = {
  question_id: number;
  grade: number;
  year: number;
  field: string;
  number?: number;
  text: string;
  // 短文記述（short_answer）・誤りを正す（correction）は自己採点で答える
  question_type?: string;
  peer_review_required?: boolean;
  exam_type?: 'first' | 'second';
  period?: string | null;
  sub_questions?: { number: number; text: string }[];
  diagram: boolean;
  images?: {
    label: string | null;
    url: string;
    sub_question_number?: number | null;
  }[];
  blanks: {
    blank_id: number;
    label: string;
    choices: string[] | null;
    choice_images?: Record<string, { label: string | null; url: string }[]>;
    sub_question_number?: number | null;
  }[];
};
export type AnswerResult = {
  blank_id: number;
  is_correct: boolean | null;
  correct_answer: string;
  alt_answers?: string[];
  explanation: string | null;
  images?: {
    label: string | null;
    url: string;
    purpose?: 'explanation' | 'alternative';
    sub_question_number?: number | null;
  }[];
};
export const demoQuestions: QuizQuestion[] = [
  {
    question_id: 1,
    grade: 2,
    year: 2025,
    field: '土工',
    text: '【操作確認用】図の上段に書かれた語句は{{イ}}、下段に書かれた語句は{{ロ}}です。',
    diagram: true,
    blanks: [
      { blank_id: 11, label: 'イ', choices: ['確認', '計画', '記録', '共有'] },
      { blank_id: 12, label: 'ロ', choices: ['共有', '記録', '計画', '確認'] },
    ],
  },
  {
    question_id: 2,
    grade: 2,
    year: 2024,
    field: 'コンクリート',
    text: '【操作確認用】「安全」という語句を空欄{{イ}}に入力してください。',
    diagram: false,
    blanks: [{ blank_id: 21, label: 'イ', choices: null }],
  },
  {
    question_id: 3,
    grade: 2,
    year: 2023,
    field: '施工管理',
    text: '【操作確認用】「記録」と同じ語句を空欄{{イ}}の選択肢から選んでください。',
    diagram: false,
    blanks: [
      { blank_id: 31, label: 'イ', choices: ['計画', '共有', '記録', '確認'] },
    ],
  },
];
const demoKeys: Record<number, { answer: string; explanation: string | null }> =
  {
    11: {
      answer: '計画',
      explanation:
        '図の上段に「計画」と書かれています。これは操作確認用の解説です。',
    },
    12: {
      answer: '確認',
      explanation:
        '図の下段に「確認」と書かれています。空欄ごとに結果と解説を表示します。',
    },
    21: {
      answer: '安全',
      explanation:
        '指定された「安全」を入力します。これは実際の検定問題ではありません。',
    },
    31: { answer: '記録', explanation: null },
  };
// 本番の採点はPOST /api/answersで実施する。この関数は開発時のみ利用する。
export function gradeDemo(
  question: QuizQuestion,
  answers: Record<number, string>,
): AnswerResult[] {
  if (!import.meta.env.DEV)
    throw new Error('開発用の判定は本番では利用できません');
  return question.blanks.map((blank) => {
    const key = demoKeys[blank.blank_id];
    const value = answers[blank.blank_id] ?? '';
    const normalize = (text: string) =>
      text.normalize('NFKC').replace(/\s/g, '');
    return {
      blank_id: blank.blank_id,
      is_correct: blank.choices
        ? value === key.answer
        : normalize(value) === normalize(key.answer),
      correct_answer: key.answer,
      explanation: key.explanation,
    };
  });
}
export function createDemoSession(start: QuizStart): QuizQuestion[] {
  // 条件に一致するサンプルだけを使う。履歴のない復習は模擬セットであることを画面に明記。
  const rows = demoQuestions.filter(
    (q) =>
      (start.mode !== 'field' || q.field === start.field) &&
      (start.mode !== 'year' ||
        (start.years && start.years.length > 0
          ? start.years.includes(q.year)
          : q.year === start.year)),
  );
  return rows.slice(0, start.count).map((q) => ({
    ...q,
    grade: start.grade,
    ...(start.examType === 'first'
      ? { exam_type: 'first' as const, question_type: 'choice' }
      : {}),
  }));
}
