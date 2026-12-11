import { ALL_QUESTIONS, type QuizStart } from './quizPreviewData';

/** 出題形式・出題数のプルダウン（QuizOptionFields）で選んだ値を読む。 */
export function readQuizOptions(
  data: FormData,
): Pick<QuizStart, 'count' | 'questionType' | 'examType' | 'period'> {
  return {
    // 年度別で上限を数えている途中など、値が空のときは全問にする
    count: ['all', '', null].includes(data.get('count') as string | null)
      ? ALL_QUESTIONS
      : Number(data.get('count')),
    questionType:
      (data.get('question_type') as QuizStart['questionType']) || undefined,
    examType: (data.get('exam_type') as QuizStart['examType']) || undefined,
    period: (data.get('period') as QuizStart['period']) || undefined,
  };
}
