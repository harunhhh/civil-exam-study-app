// 試験日の級のラベル。級がない試験日（1級・2級の共通）は「共通」と出す。
// 試験日の管理画面（A06）だけは、管理者に分かるよう「共通（1級・2級）」と出す（examDatesPreview.ts）。
export const examGradeLabel = (grade: '1' | '2' | null | undefined) =>
  grade ? `${grade}級` : '共通';
