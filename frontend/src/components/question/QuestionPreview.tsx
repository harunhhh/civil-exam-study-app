import { useEffect, useId, useRef, useState } from 'react';
import { orderedWorkspaceImages } from '../../pages/admin/workspaceImageOrder';
import FigureList from '../FigureList';
import QuizAnswerField from '../QuizAnswerField';
import QuizPrompt from '../QuizPrompt';
import ChoiceImages from '../ChoiceImages';
import AnswerAlternatives from '../AnswerAlternatives';
import { firstChoicePreviewImages } from '../../pages/admin/firstExamImages';
import type { Candidate, GalleryImage } from '../../api/importWorkspace';
import type { FirstExamQuestion } from '../../api/firstExam';
import { formatEraYear } from '../../utils/era';
import { DialogHeader } from '../ui';
import './question-preview.css';
export type QuestionPreviewProps = {
  candidate: Candidate;
  gallery: GalleryImage[];
  warnings?: string[];
  onClose: () => void;
  initialLabel?: string;
  initialSubNumber?: number | null;
  inline?: boolean;
  /** Kept for existing callers. The part switcher is now always buttons. */
  workspaceControls?: boolean;
  /**
   * 問題を編集する人の確認用。開いた時点から正答・解説を表示し、
   * 小問を切り替えても開いたままにする。学習者の出題には使わない。
   */
  answersInitiallyOpen?: boolean;
  /** Compatibility for the existing editor and legacy preview callers. */
  legacyAppearance?: boolean;
};

/** 編集画面の小問ボタンと同じ「小問1（(1)）」の形。小問の無い解答は「解答（イ）」。 */
function previewPartLabel(blank: {
  label: string;
  sub_question_number?: number | null;
}) {
  return blank.sub_question_number != null
    ? `小問${blank.sub_question_number}（${blank.label}）`
    : `解答（${blank.label}）`;
}

export function QuestionPreview({
  candidate,
  gallery,
  onClose,
  initialLabel,
  initialSubNumber,
  inline = false,
  answersInitiallyOpen = false,
  warnings = [],
  legacyAppearance = false,
}: QuestionPreviewProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const partsRef = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      candidate.question.blanks.findIndex((blank) =>
        initialLabel
          ? blank.label === initialLabel
          : initialSubNumber != null &&
            blank.sub_question_number === initialSubNumber,
      ),
    ),
  );
  const [showAnswer, setShowAnswer] = useState(answersInitiallyOpen);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const titleId = useId();
  const Container = inline ? 'section' : 'dialog';
  const question = candidate.question;
  const blank = question.blanks[index];
  const isNumberedChoice =
    Boolean(candidate.first_exam) || question.question_type === 'choice';
  // 学習画面の API と同じく番号を付ける。画像だけの選択肢は文字が空で、
  // 文字をキーにすると画像が最後の選択肢のもので上書きされるため。
  const firstExamChoices = candidate.first_exam
    ? (blank?.choices ?? ['', '', '', '']).map(
        (choice, i) => `${i + 1}．${choice}`,
      )
    : null;
  useEffect(() => {
    if (!inline) ref.current?.showModal();
  }, [inline]);
  // 狭い画面でボタンが横にはみ出すときも、選んでいる小問が見えるようにする
  useEffect(() => {
    partsRef.current
      ?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [index]);
  function previewFigures(
    target: string | null,
    purpose: 'explanation' | 'alternative' = 'explanation',
  ) {
    return orderedWorkspaceImages(candidate, target).flatMap((row) => {
      const item = row.image ?? row.attachment!;
      if (target !== null && (item.purpose ?? 'explanation') !== purpose)
        return [];
      if (
        target === null &&
        item.sub_question_number != null &&
        item.sub_question_number !== blank?.sub_question_number
      )
        return [];
      const galleryImage = row.attachment
        ? gallery.find((image) => image.id === row.attachment?.galleryId)
        : null;
      const url = row.image
        ? `/api/admin/import-workspace/image?path=${encodeURIComponent(row.image.image_path)}`
        : galleryImage?.url;
      return url
        ? [
            {
              url,
              label: row.image?.label ?? galleryImage?.displayName ?? null,
            },
          ]
        : [];
    });
  }

  return (
    <Container
      ref={inline ? undefined : ref}
      className={[
        inline ? 'workspace-inline-preview' : 'import-question-dialog',
        !legacyAppearance ? 'ui-question-preview' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      onClose={onClose}
      aria-labelledby={titleId}
    >
      {inline ? (
        <div className={legacyAppearance ? 'dialog-top' : 'ui-dialog-header'}>
          <h2 id={titleId}>問題画面のプレビュー</h2>
        </div>
      ) : (
        // ほかのダイアログと同じ共通の × で閉じる（A6）
        <DialogHeader
          titleId={titleId}
          title="問題画面のプレビュー"
          closeLabel="問題プレビューを閉じる"
          unstyled={legacyAppearance}
          onClose={() => ref.current?.close()}
        />
      )}
      <p className="chart-footnote">
        問題を解く画面と同じ表示で確認できます。プレビューの解答は保存されません。
      </p>
      {warnings.length > 0 && (
        <details className="question-preview-warnings">
          <summary>入力の確認事項（{warnings.length}件）</summary>
          <ul>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      {question.blanks.length > 0 && (
        <div
          ref={partsRef}
          className="question-preview-parts"
          role="group"
          aria-label="表示する解答"
        >
          {question.blanks.map((item, i) => (
            <button
              type="button"
              key={item.label}
              aria-pressed={i === index}
              onClick={() => {
                setIndex(i);
                if (!answersInitiallyOpen) setShowAnswer(false);
              }}
            >
              {previewPartLabel(item)}
            </button>
          ))}
        </div>
      )}
      <section className="quiz-card">
        <div className="quiz-meta">
          {question.grade}級・{formatEraYear(question.year)}・問題
          {question.number}
        </div>
        <QuizPrompt
          question={{
            question_id: 0,
            grade: question.grade,
            year: question.year,
            field: '',
            text: question.text,
            sub_questions:
              blank?.sub_question_number == null
                ? question.sub_questions
                : question.sub_questions?.filter(
                    (sub) => sub.number === blank.sub_question_number,
                  ),
            blanks: [],
            diagram: false,
          }}
        />
        <FigureList
          figures={previewFigures(null)}
          alt="問題図"
          hideCaption={isNumberedChoice}
        />
        {blank && (
          <QuizAnswerField
            key={index}
            blank={{
              blank_id: index,
              label: blank.label,
              choices:
                firstExamChoices ??
                blank.choices ??
                (isNumberedChoice ? ['', '', '', ''] : null),
              choice_images: firstExamChoices
                ? Object.fromEntries(
                    firstExamChoices.map((choice, i) => [
                      choice,
                      firstChoicePreviewImages(candidate, gallery, i + 1),
                    ]),
                  )
                : blank.choice_images,
            }}
            numbered={isNumberedChoice}
            answer={answers[index] ?? ''}
            onChange={(value) =>
              setAnswers((previous) => ({ ...previous, [index]: value }))
            }
          />
        )}
        <button
          type="button"
          className={
            legacyAppearance ? 'dialog-primary' : 'ui-button ui-button--primary'
          }
          aria-expanded={showAnswer}
          onClick={() => setShowAnswer((value) => !value)}
        >
          {showAnswer ? '正答・解説を閉じる' : '正答・解説を表示'}
        </button>
      </section>
      {showAnswer && blank && (
        <section className="quiz-card">
          <article className="quiz-blank-result">
            <h3>{previewPartLabel(blank)}</h3>
            <dl>
              <div>
                <dt>正答</dt>
                <dd>
                  {candidate.first_exam ? (
                    <div>
                      <p className="import-preserve-text">
                        <strong>
                          {candidate.first_exam.correct_choice}
                          {candidate.first_exam[
                            `choice_${candidate.first_exam.correct_choice}` as keyof FirstExamQuestion
                          ]
                            ? `. ${candidate.first_exam[`choice_${candidate.first_exam.correct_choice}` as keyof FirstExamQuestion]}`
                            : ''}
                        </strong>
                      </p>
                      <ChoiceImages
                        images={firstChoicePreviewImages(
                          candidate,
                          gallery,
                          candidate.first_exam.correct_choice,
                        )}
                      />
                    </div>
                  ) : (
                    <>
                      <p className="import-preserve-text">
                        {blank.correct_answer?.trim()
                          ? blank.correct_answer
                          : previewFigures(blank.label, 'explanation').length >
                              0
                            ? '（下の図を参照）'
                            : '未登録'}
                      </p>
                      {isNumberedChoice &&
                        candidate.question.question_type === 'choice' &&
                        (() => {
                          const choiceIdx = blank.choices?.findIndex(
                            (c) => c === blank.correct_answer,
                          );
                          if (choiceIdx != null && choiceIdx >= 0) {
                            const choiceNum = choiceIdx + 1;
                            const choiceImgs =
                              blank.choice_images?.[blank.correct_answer] ??
                              firstChoicePreviewImages(
                                candidate,
                                gallery,
                                choiceNum,
                              );
                            return choiceImgs.length > 0 ? (
                              <ChoiceImages images={choiceImgs} />
                            ) : null;
                          }
                          return null;
                        })()}
                    </>
                  )}
                </dd>
              </div>
              {candidate.first_exam ? (
                (() => {
                  const altNums = (candidate.first_exam.alt_choices ?? '')
                    .split(',')
                    .map((s) => Number(s.trim()))
                    .filter(
                      (num) =>
                        num >= 1 &&
                        num <= 4 &&
                        num !== candidate.first_exam!.correct_choice,
                    );
                  if (altNums.length === 0) return null;
                  return (
                    <div>
                      <dt>別解</dt>
                      <dd>
                        {altNums.map((num) => {
                          const text = candidate.first_exam![
                            `choice_${num}` as keyof FirstExamQuestion
                          ] as string | undefined;
                          const imgs = firstChoicePreviewImages(
                            candidate,
                            gallery,
                            num,
                          );
                          return (
                            <div key={num} style={{ marginBottom: '0.5rem' }}>
                              <p className="import-preserve-text">
                                <strong>
                                  {num}
                                  {text ? `. ${text}` : ''}
                                </strong>
                              </p>
                              {imgs.length > 0 && (
                                <ChoiceImages images={imgs} />
                              )}
                            </div>
                          );
                        })}
                      </dd>
                    </div>
                  );
                })()
              ) : (
                <AnswerAlternatives
                  answers={blank.alt_answers.filter((text) => text.trim())}
                />
              )}
            </dl>
            <FigureList
              figures={previewFigures(blank.label, 'explanation')}
              alt="解答の図"
            />
            {previewFigures(blank.label, 'alternative').length > 0 && (
              <>
                <h4>別解画像</h4>
                <FigureList
                  figures={previewFigures(blank.label, 'alternative')}
                  alt="別解の図"
                />
              </>
            )}
            {(candidate.first_exam
              ? candidate.first_exam.explanation
              : candidate.explanations[blank.label]
            )?.trim() && (
              <>
                <h4>解説</h4>
                <p className="import-preserve-text">
                  {candidate.first_exam
                    ? candidate.first_exam.explanation
                    : candidate.explanations[blank.label]}
                </p>
              </>
            )}
          </article>
        </section>
      )}
      {!inline && (
        <button
          className={
            legacyAppearance ? 'mypage-back' : 'ui-button ui-button--secondary'
          }
          type="button"
          onClick={() => ref.current?.close()}
        >
          {legacyAppearance ? '編集に戻る' : '閉じる'}
        </button>
      )}
    </Container>
  );
}
