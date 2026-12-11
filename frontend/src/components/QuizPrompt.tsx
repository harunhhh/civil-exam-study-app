import type { QuizQuestion } from '../pages/learner/quizPreviewData';

export default function QuizPrompt({ question }: { question: QuizQuestion }) {
  const renderText = (text: string) =>
    text.split(/(\{\{[^}]+\}\})/g).map((part, i) =>
      part.startsWith('{{') ? (
        <strong className="quiz-blank" key={i}>
          （{part.slice(2, -2)}）
        </strong>
      ) : (
        part
      ),
    );
  return (
    <>
      {question.text.trim() && (
        <p className="quiz-question-text">{renderText(question.text)}</p>
      )}
      {question.sub_questions?.map((sub) => (
        <div key={sub.number}>
          <p className="quiz-question-text">{renderText(sub.text)}</p>
        </div>
      ))}
    </>
  );
}
