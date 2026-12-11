import type { PeerReview } from '../api/mockExamAttempts';

export default function PeerAnswer({
  answer,
}: {
  answer: PeerReview['learner_answer'];
}) {
  if (typeof answer === 'string')
    return <p className="quiz-question-text">{answer || '（無回答）'}</p>;
  return (
    <>
      {answer.map((row, index) => (
        <section key={index}>
          <h4>{row.label}</h4>
          {row.hint && <p>{row.hint}</p>}
          <p className="quiz-question-text">{row.answer || '（無回答）'}</p>
        </section>
      ))}
    </>
  );
}
