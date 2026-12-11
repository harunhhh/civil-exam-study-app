import type { QuizQuestion, QuizStart } from './quizPreviewData';

export function singleAnswerQuestions(
  questions: QuizQuestion[],
  start?: Pick<QuizStart, 'mode' | 'count'>,
): QuizQuestion[] {
  // 小問ごとに1問にする。小問の中の空欄は全部答えてからまとめて採点する
  const expanded = questions.flatMap((question): QuizQuestion[] => {
    const subs = question.sub_questions ?? [];
    const numbers = new Set(subs.map((sub) => sub.number));
    // 小問に属さない空欄（小問の番号が見つからない空欄も）は、問題全体で1問にする
    const common = question.blanks.filter(
      (blank) =>
        blank.sub_question_number == null ||
        !numbers.has(blank.sub_question_number),
    );
    const units: QuizQuestion[] = [];
    if (common.length)
      units.push({
        ...question,
        blanks: common,
        images: question.images?.filter(
          (image) => image.sub_question_number == null,
        ),
      });
    for (const sub of subs) {
      // その小問の空欄と、前の小問と同じ記号で本文に出てくる空欄
      const blanks = question.blanks.filter(
        (blank) =>
          blank.sub_question_number === sub.number ||
          (blank.sub_question_number != null &&
            Boolean(blank.label) &&
            Boolean(sub.text?.includes(`{{${blank.label}}}`))),
      );
      // 空欄のない説明だけの小問は出題しない
      if (!blanks.length) continue;
      units.push({
        ...question,
        blanks,
        images: question.images?.filter(
          (image) =>
            image.sub_question_number == null ||
            image.sub_question_number === sub.number,
        ),
        sub_questions: [sub],
      });
    }
    return units;
  });
  if (start?.mode === 'random') {
    for (let i = expanded.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [expanded[i], expanded[j]] = [expanded[j], expanded[i]];
    }
  }
  return start ? expanded.slice(0, start.count) : expanded;
}
