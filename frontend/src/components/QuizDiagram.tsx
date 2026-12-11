export default function QuizDiagram() {
  return (
    <figure className="quiz-diagram">
      <svg
        viewBox="0 0 400 180"
        role="img"
        aria-labelledby="demo-diagram-title"
      >
        <title id="demo-diagram-title">
          操作確認用の図：上段は計画、下段は確認
        </title>
        <rect x="100" y="10" width="200" height="60" rx="12" fill="#e5eed7" />
        <text x="200" y="48" textAnchor="middle" fill="#25334a" fontSize="24">
          計画
        </text>
        <path
          d="M200 75v25m-8-8 8 8 8-8"
          stroke="var(--color-primary)"
          strokeWidth="3"
          fill="none"
        />
        <rect x="100" y="110" width="200" height="60" rx="12" fill="#e5eed7" />
        <text x="200" y="148" textAnchor="middle" fill="#25334a" fontSize="24">
          確認
        </text>
      </svg>
      <figcaption>操作確認用の図（実際の問題図ではありません）</figcaption>
    </figure>
  );
}
