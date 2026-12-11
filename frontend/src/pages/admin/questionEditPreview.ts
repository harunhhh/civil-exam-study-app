import type { BlankDraft, QuestionDraft } from './questionImport';
import { dateTimeFormat } from '../../utils/datetime.ts';
export type EditableQuestion = Omit<QuestionDraft, 'blanks'> & {
  id: number;
  questionType?: string;
  subQuestions?: { number: number; text: string; sub_question_id?: number }[];
  deletedAt: string | null;
  fieldId: number;
  diagram: boolean;
  image: File | null;
  // 登録済みの図（表示用）。保存では送らないので、図は今のまま残る
  imagePaths?: string[];
  // explanationImages：登録済みの解説の図の数。図だけの解説も「解説あり」とする
  blanks: (BlankDraft & { id: number; explanationImages?: number })[];
  // 編集画面を開いた時点の更新回数。保存で送り返すと、ほかの人が先に保存していたときに409になる
  version?: number;
};
export type EditFilters = {
  grade: string;
  year: string;
  field: string;
  missingOnly: boolean;
  deletedOnly: boolean;
};
export const initialEditFilters: EditFilters = {
  grade: 'all',
  year: 'all',
  field: 'all',
  missingOnly: false,
  deletedOnly: false,
};
/** 条件を選んでいるか。選ぶまでは一覧を出さない（全部の問題を並べない） */
export const hasEditFilter = (filters: EditFilters) =>
  filters.deletedOnly ||
  filters.missingOnly ||
  filters.grade !== 'all' ||
  filters.year !== 'all' ||
  filters.field !== 'all';
export const editSamples: EditableQuestion[] = [
  {
    id: 101,
    deletedAt: null,
    grade: '2',
    year: '2025',
    number: '1',
    field: '土工',
    fieldId: 1,
    text: '【操作確認用】図の上段は{{イ}}、下段は{{ロ}}です。',
    diagram: true,
    image: null,
    blanks: [
      {
        id: 1001,
        label: 'イ',
        answer: '計画',
        alternatives: '',
        choices: '計画\n確認\n記録\n共有',
        explanation: '上段には「計画」と書かれています。',
      },
      {
        id: 1002,
        label: 'ロ',
        answer: '確認',
        alternatives: '',
        choices: '確認\n共有\n計画\n記録',
        explanation: '',
      },
    ],
  },
  {
    id: 102,
    deletedAt: null,
    grade: '2',
    year: '2024',
    number: '2',
    field: 'コンクリート',
    fieldId: 2,
    text: '【操作確認用】「安全」を{{イ}}に入力してください。',
    diagram: false,
    image: null,
    blanks: [
      {
        id: 1003,
        label: 'イ',
        answer: '安全',
        alternatives: '',
        choices: '',
        explanation: '',
      },
    ],
  },
  {
    id: 103,
    deletedAt: null,
    grade: '1',
    year: '2025',
    number: '1',
    field: '施工管理',
    fieldId: 3,
    text: '【操作確認用】「記録」と同じ語句は{{イ}}です。',
    diagram: false,
    image: null,
    blanks: [
      {
        id: 1004,
        label: 'イ',
        answer: '記録',
        alternatives: '',
        choices: '共有\n記録\n計画',
        explanation: '指定された語句と同じ「記録」を選びます。',
      },
    ],
  },
  {
    id: 104,
    deletedAt: null,
    grade: '1',
    year: '2023',
    number: '2',
    field: '法規',
    fieldId: 4,
    text: '【操作確認用】「共有」を{{イ}}に入力してください。',
    diagram: false,
    image: null,
    blanks: [
      {
        id: 1005,
        label: 'イ',
        answer: '共有',
        alternatives: '',
        choices: '',
        explanation: '',
      },
    ],
  },
];
editSamples.push({
  ...cloneSample(),
  id: 105,
  year: '2023',
  number: '3',
  deletedAt: new Date(Date.now() - 7 * 86400000).toISOString(),
  blanks: editSamples[0].blanks.map((blank, index) => ({
    ...blank,
    id: 2001 + index,
  })),
});
function cloneSample(): EditableQuestion {
  return {
    ...editSamples[0],
    blanks: editSamples[0].blanks.map((blank) => ({ ...blank })),
  };
}
export const canRestoreQuestion = (
  question: EditableQuestion,
  now = Date.now(),
) =>
  question.deletedAt !== null &&
  Number.isFinite(Date.parse(question.deletedAt)) &&
  Date.parse(question.deletedAt) >= now - 365 * 86400000;
export const deletedQuestionDate = (date: string) =>
  dateTimeFormat.format(new Date(date));
export const reportSamples = [
  {
    id: 3,
    questionId: 105,
    blankId: 2001,
    title: '削除前の問題についての報告',
    body: '操作確認用：この問題は削除済みですが、報告は残しています。',
  },
  {
    id: 1,
    questionId: 101,
    blankId: 1002,
    title: '解説が見られません',
    body: '空欄（ロ）について、解説が表示されていません。操作確認用の報告です。',
  },
  {
    id: 2,
    questionId: 102,
    blankId: 1003,
    title: '正答の確認をお願いします',
    body: '空欄（イ）の正答と判定を確認したいです。操作確認用の報告です。',
  },
];
export const hasMissingExplanation = (question: EditableQuestion) =>
  question.blanks.some(
    (blank) =>
      !blank.explanation.trim() &&
      !blank.explanationImages &&
      !(blank as { images?: { purpose?: string }[] }).images?.some(
        (img) => (img.purpose ?? 'explanation') === 'explanation',
      ),
  );
export function isYearMatched(
  questionYear: string,
  filterYear: string,
  allYears: string[],
) {
  if (filterYear === 'all') return true;
  if (filterYear === 'past_3') {
    const recent = [...new Set(allYears)]
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, 3);
    return recent.includes(questionYear);
  }
  if (filterYear === 'past_5') {
    const recent = [...new Set(allYears)]
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, 5);
    return recent.includes(questionYear);
  }
  return questionYear === filterYear;
}

export function filterEditQuestions(
  questions: EditableQuestion[],
  filters: EditFilters,
) {
  const allYears = questions.map((q) => q.year);
  return questions.filter(
    (question) =>
      Boolean(question.deletedAt) === filters.deletedOnly &&
      (filters.grade === 'all' || question.grade === filters.grade) &&
      isYearMatched(question.year, filters.year, allYears) &&
      (filters.field === 'all' || question.field === filters.field) &&
      (!filters.missingOnly || hasMissingExplanation(question)),
  );
}
export const cloneEditQuestion = (
  question: EditableQuestion,
): EditableQuestion => ({
  ...question,
  blanks: question.blanks.map((blank) => ({ ...blank })),
});
