import type { QuizQuestion } from './quizPreviewData';

type Blank = QuizQuestion['blanks'][number];

/** 空欄が2つ以上あり、どれも同じ語群の選択式なら true（語群を1回だけ並べる）。 */
export function sharesWordBank(blanks: Blank[]): boolean {
  if (blanks.length < 2 || blanks.some((blank) => !blank.choices?.length))
    return false;
  const first = [...blanks[0].choices!].sort().join('\n');
  return blanks.every(
    (blank) => [...blank.choices!].sort().join('\n') === first,
  );
}
