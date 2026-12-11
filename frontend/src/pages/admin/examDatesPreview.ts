export type ExamGrade = '1' | '2' | null;
export const examGradeLabel = (grade: ExamGrade | undefined) =>
  grade ? `${grade}級` : '共通（1級・2級）';
export type ExamDate = {
  id: number;
  name: string;
  date: string;
  grade?: ExamGrade;
  // 編集画面を開いた時点の更新回数。保存で送り返すと、ほかの人が先に保存していたときに409になる
  version?: number;
};
export type ExamDraft = Omit<ExamDate, 'id'>;
export function japanToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const value = (type: string) =>
    parts.find((part) => part.type === type)?.value;
  return `${value('year')}-${value('month')}-${value('day')}`;
}
export function isValidExamDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '2000-01-01') return false;
  const parsed = new Date(`${date}T00:00:00Z`);
  return (
    !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date
  );
}
export function nearestExam(exams: ExamDate[], today: string) {
  const next = exams
    .filter((exam) => isValidExamDate(exam.date) && exam.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)[0];
  return next
    ? {
        ...next,
        days: Math.round(
          (Date.parse(`${next.date}T00:00:00Z`) -
            Date.parse(`${today}T00:00:00Z`)) /
            86400000,
        ),
      }
    : null;
}
/**
 * 試験名に書いた級と「対象の級」が食い違うときの説明。食い違わなければ ''。
 * 成績の集計は「対象の級」で決まるので、名前だけ「1級」でも共通なら両方の級を数える。
 */
export function gradeNameMismatch(name: string, grade: ExamGrade | undefined) {
  const named = ['1', '2'].filter((value) =>
    name.normalize('NFKC').includes(`${value}級`),
  );
  if (named.length !== 1) return '';
  const label = `${named[0]}級`;
  if (!grade)
    return `試験名に「${label}」とありますが、対象の級は「共通（1級・2級）」です。成績確認では1級・2級の両方の学習を集計します。`;
  if (grade !== named[0])
    return `試験名に「${label}」とありますが、対象の級は「${grade}級」です。成績確認では${grade}級の学習を集計します。`;
  return '';
}
export function validateExam(
  draft: ExamDraft,
  exams: ExamDate[],
  excludeId?: number,
) {
  const errors: string[] = [];
  if (!draft.name.trim()) errors.push('試験名を入力してください。');
  if (draft.name.trim().length > 120)
    errors.push('試験名は120文字以内にしてください。');
  if (!isValidExamDate(draft.date))
    errors.push('正しい試験日を入力してください（2000年以降）。');
  if (
    exams.some(
      (exam) =>
        exam.id !== excludeId &&
        exam.name === draft.name.trim() &&
        exam.date === draft.date,
    )
  )
    errors.push('同じ試験名・試験日が既に登録されています。');
  return errors;
}
export function sampleExamDates(today: string): ExamDate[] {
  const offset = (days: number) =>
    new Date(Date.parse(`${today}T00:00:00Z`) + days * 86400000)
      .toISOString()
      .slice(0, 10);
  return [
    {
      id: 1,
      name: '操作確認用：2級 土木施工管理技士 第二次検定',
      date: offset(10),
      grade: '2',
    },
    {
      id: 2,
      name: '操作確認用：1級 土木施工管理技士 第二次検定',
      date: offset(35),
      grade: '1',
    },
  ];
}
