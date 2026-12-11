import { useId } from 'react';
import ChoiceImages from './ChoiceImages';
import type { QuizQuestion } from '../pages/learner/quizPreviewData';

/** Live learner and editor previews deliberately share this renderer. */
export default function QuizAnswerField({
  blank,
  numbered = false,
  experience = false,
  answer,
  disabled = false,
  onChange,
}: {
  blank: QuizQuestion['blanks'][number];
  numbered?: boolean;
  experience?: boolean;
  answer: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset
      className="quiz-answer quiz-answer-display"

      disabled={disabled}
    >
      <legend>
        {numbered
          ? '選択肢から1つ選ぶ'
          : `空欄（${blank.label}）${blank.choices ? 'の語句を選ぶ' : 'に語句を入力'}`}
      </legend>
      {blank.choices ? (
        <div
          className={`quiz-choices${numbered ? ' quiz-choices-vertical' : ''}`}
        >
          {blank.choices.map((choice, choiceIndex) => {
            const isFirstChoice = numbered;
            const trimmed = choice.trim();
            const displayChoice = isFirstChoice
              ? !trimmed ||
                trimmed === String(choiceIndex + 1) ||
                /^[1-4][.．]$/.test(trimmed) ||
                /^[(（][1-4][)）]$/.test(trimmed)
                ? `${choiceIndex + 1}.`
                : /^[1-4][.．]\s*/.test(trimmed)
                  ? trimmed.replace(/^([1-4])[.．]\s*/, '$1. ')
                  : /^[(（][1-4][)）]\s*/.test(trimmed)
                    ? trimmed.replace(/^[(（]([1-4])[)）]\s*/, '$1. ')
                    : `${choiceIndex + 1}. ${trimmed}`
              : choice;
            return (
              <label
                key={choiceIndex}
                className={answer === choice ? 'is-selected' : ''}
              >
                <input
                  type="radio"
                  name={name}
                  value={choice}
                  checked={answer === choice}
                  onChange={() => onChange(choice)}
                />
                <span>
                  {displayChoice}
                  <ChoiceImages images={blank.choice_images?.[choice]} />
                </span>
              </label>
            );
          })}
        </div>
      ) : experience ? (
        <textarea
          className="quiz-text-answer"
          rows={16}
          placeholder="経験記述の解答をメモ・記入できます（本番同様に記述練習にご活用ください）"
          aria-label="経験記述の解答"
          value={answer ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          className="quiz-text-answer"
          type="text"
          maxLength={200}
          autoComplete="off"
          aria-label={`空欄${blank.label}の解答`}
          value={answer ?? ''}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </fieldset>
  );
}
