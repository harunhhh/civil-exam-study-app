import { useState } from 'react';
import ChoiceImages from './ChoiceImages';
import type { QuizQuestion } from '../pages/learner/quizPreviewData';

type Blank = QuizQuestion['blanks'][number];

/** 同じ語群を使う空欄が2つ以上あるとき、語群を1回だけ並べて選ばせる。 */
export default function SharedChoiceAnswer({
  blanks,
  answers,
  onChange,
  disabled,
}: {
  blanks: Blank[];
  answers: Record<number, string>;
  onChange: (blankId: number, value: string) => void;
  disabled: boolean;
}) {
  // 語句を入れる先の空欄。最初は1つ目
  const [active, setActive] = useState(blanks[0].blank_id);
  const activeBlank = blanks.find((blank) => blank.blank_id === active);
  const ownerOf = (choice: string) =>
    blanks.find((blank) => answers[blank.blank_id] === choice);
  function pick(choice: string) {
    const owner = ownerOf(choice);
    // 選んだ語句をもう一度押すと外し、その空欄を選び直せるようにする
    if (owner) {
      onChange(owner.blank_id, '');
      setActive(owner.blank_id);
      return;
    }
    onChange(active, choice);
    const next = blanks.find(
      (blank) => blank.blank_id !== active && !answers[blank.blank_id],
    );
    if (next) setActive(next.blank_id);
  }
  return (
    <fieldset className="quiz-answer" disabled={disabled}>
      <legend>空欄を選んでから、入る語句を選ぶ</legend>
      <div className="quiz-slots">
        {blanks.map((blank) => (
          <button
            key={blank.blank_id}
            type="button"
            className={`quiz-slot${active === blank.blank_id ? ' is-active' : ''}`}
            aria-pressed={active === blank.blank_id}
            onClick={() => setActive(blank.blank_id)}
          >
            <span className="quiz-choice-label">{blank.label}</span>
            <span>{answers[blank.blank_id] || '未選択'}</span>
          </button>
        ))}
      </div>
      <div className="quiz-choices quiz-choices-shared">
        {blanks[0].choices!.map((choice) => {
          const owner = ownerOf(choice);
          return (
            <button
              key={choice}
              type="button"
              className={owner ? 'is-selected' : ''}
              aria-pressed={Boolean(owner)}
              aria-label={
                owner ? `${choice}（空欄${owner.label}に選択中）` : choice
              }
              onClick={() => pick(choice)}
            >
              {owner && (
                <span className="quiz-choice-label">{owner.label}</span>
              )}
              <span>
                {choice}
                <ChoiceImages images={activeBlank?.choice_images?.[choice]} />
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
