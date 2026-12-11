type QuestionRef = { question_id: number; grade: number };
export function appendAnnouncementQuestions(
  selected: number[],
  candidates: QuestionRef[],
  all: QuestionRef[],
) {
  const ids = [
    ...new Set([...selected, ...candidates.map((row) => row.question_id)]),
  ];
  const rows = ids.map((id) => all.find((row) => row.question_id === id));
  if (rows.some((row) => !row))
    throw new Error('選択済みの問題を読み直してください。');
  if (new Set(rows.map((row) => row!.grade)).size > 1)
    throw new Error('同じ級の問題だけを選べます。「級」で絞り込んでください。');
  return ids;
}

export function appendAnnouncementMocks(
  selected: number[],
  candidates: { mock_exam_id: number; is_published: boolean }[],
  all: { mock_exam_id: number; is_published: boolean }[],
) {
  const ids = [
    ...new Set([...selected, ...candidates.map((row) => row.mock_exam_id)]),
  ];
  if (
    ids.some((id) => !all.find((row) => row.mock_exam_id === id)?.is_published)
  )
    throw new Error('公開中の模擬試験を選んでください。');
  return ids;
}
