export default function AnswerAlternatives({
  answers,
}: {
  answers?: string[];
}) {
  if (!answers?.length) return null;
  return (
    <div>
      <dt>別解</dt>
      <dd>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {answers.map((answer, index) => (
            <li key={index} style={{ whiteSpace: 'pre-wrap' }}>
              {answer}
            </li>
          ))}
        </ul>
      </dd>
    </div>
  );
}
