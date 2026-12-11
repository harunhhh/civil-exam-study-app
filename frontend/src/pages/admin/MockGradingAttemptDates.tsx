import { resultPartName } from '../../api/mockExamResults';
import {
  formatGradingDate,
  gradingAttempts,
  type GradingQuestion,
} from './mockGradingView';

export default function MockGradingAttemptDates({
  questions,
}: {
  questions: GradingQuestion[];
}) {
  return (
    <div className="mock-grading-dates" aria-label="受験日時（日本時間）">
      {gradingAttempts(questions).map((question) => (
        <p key={question.attemptId} className="chart-footnote">
          <strong>{resultPartName(question.part)}</strong>
          <span>
            受験開始：
            {question.startedAt ? (
              <time dateTime={question.startedAt}>
                {formatGradingDate(question.startedAt)}
              </time>
            ) : (
              '—'
            )}
          </span>
          <span>
            提出：
            {question.finishedAt ? (
              <time dateTime={question.finishedAt}>
                {formatGradingDate(question.finishedAt)}
              </time>
            ) : (
              '—'
            )}
          </span>
          <small>日本時間</small>
        </p>
      ))}
    </div>
  );
}
