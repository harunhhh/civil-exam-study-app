import {
  candidateFromRecord,
  type WorkspaceRecord,
} from '../../api/importWorkspace';
import { QuestionPreview } from '../../components/question';
import { scopedRecord } from './mockExamSources';

export default function MockExamQuestionDetails({
  record,
  subNumber,
}: {
  record: WorkspaceRecord;
  subNumber: number | null;
}) {
  const question = scopedRecord(record, subNumber);
  return (
    <QuestionPreview
      key={`${record.exam_type}:${record.question_id}:${subNumber}`}
      candidate={candidateFromRecord(question)}
      gallery={[]}
      onClose={() => {}}
      inline
    />
  );
}
