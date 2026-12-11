import type { WorkspaceRecord } from '../../api/importWorkspace';
import { formatEraYear } from '../../utils/era.ts';
export function scopedRecord(
  record: WorkspaceRecord,
  subNumber: number | null,
) {
  if (subNumber == null) return record;
  return {
    ...record,
    sub_questions: record.sub_questions?.filter(
      (sub) => sub.number === subNumber,
    ),
    blanks: record.blanks.filter(
      (blank) => blank.sub_question_number === subNumber,
    ),
    images: record.images?.filter(
      (image) =>
        image.sub_question_number == null ||
        image.sub_question_number === subNumber,
    ),
  };
}

export const sourceTitle = (record: WorkspaceRecord) =>
  `${record.grade}級${record.exam_type === 'first' ? '1次' : '2次'}・${formatEraYear(record.year)}${record.period ? `・${record.period}` : ''}・問題${record.number}`;
