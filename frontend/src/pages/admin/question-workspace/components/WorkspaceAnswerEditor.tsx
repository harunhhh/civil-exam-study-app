import type { ImportBlank } from '../../../../api/importWorkspace';
import AutoTextarea from '../../../../components/ExperienceAutoTextarea';
import type { SecondExamEditorContext } from '../workspaceTypes';
import {
  WorkspaceButton,
  WorkspaceField,
  WorkspaceInput,
} from './WorkspaceControls';

export default function WorkspaceAnswerEditor({
  workspace,
  blank,
  index,
}: {
  workspace: SecondExamEditorContext;
  blank: ImportBlank;
  index: number;
}) {
  const {
    candidate,
    question,
    removePart,
    format,
    updateBlank,
    update,
    activeSub,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <section className="import-answer-editor" key={blank.label}>
      <div className="import-answer-title">
        <h3>解答（{blank.label}）</h3>
        <WorkspaceButton
          type="button"
          variant="secondary"
          disabled={false}
          title="この解答を削除（保存履歴・学習履歴は保持）"
          onClick={() => removePart(blank.label)}
        >
          解答を削除
        </WorkspaceButton>
      </div>
      <WorkspaceField as="label">
        {format === 'experience'
          ? '参考例（任意・自動採点しません）'
          : '正答・模範解答（任意）'}
        <AutoTextarea
          rows={format === 'short_answer' || format === 'experience' ? 3 : 1}
          maxLength={5000}
          value={blank.correct_answer}
          onChange={(event) =>
            updateBlank(index, {
              correct_answer: event.target.value,
            })
          }
        />
      </WorkspaceField>
      {format === 'correction' && (
        <WorkspaceField as="label">
          下線部の語句（CSV出力用）
          <WorkspaceInput
            maxLength={5000}
            value={candidate.csv_source?.answers[blank.label]?.underlined ?? ''}
            onChange={(event) =>
              update({
                csv_source: {
                  questions: candidate.csv_source?.questions ?? [],
                  answers: {
                    ...candidate.csv_source?.answers,
                    [blank.label]: {
                      ...candidate.csv_source?.answers[blank.label],
                      underlined: event.target.value,
                    },
                  },
                },
              })
            }
          />
        </WorkspaceField>
      )}
      {blank.alt_answers.map((answer, altIndex) => (
        <div className="import-repeat-field" key={altIndex}>
          <WorkspaceField as="label">
            別解{altIndex + 1}
            <AutoTextarea
              rows={1}
              maxLength={5000}
              value={answer}
              onChange={(event) =>
                updateBlank(index, {
                  alt_answers: blank.alt_answers.map((value, i) =>
                    i === altIndex ? event.target.value : value,
                  ),
                })
              }
            />
          </WorkspaceField>
          <WorkspaceButton
            type="button"
            variant="secondary"
            onClick={() =>
              updateBlank(index, {
                alt_answers: blank.alt_answers.filter((_, i) => i !== altIndex),
              })
            }
          >
            削除
          </WorkspaceButton>
        </div>
      ))}
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={blank.alt_answers.length >= 100}
        onClick={() =>
          updateBlank(index, {
            alt_answers: [...blank.alt_answers, ''],
          })
        }
      >
        ＋ 別解
      </WorkspaceButton>
      {format === 'choice' && (
        <div className="import-choice-panel">
          <div className="import-choice-summary">
            <strong>
              選択肢{' '}
              {blank.choices?.filter((choice) => choice.trim()).length ?? 0}件
            </strong>
            <ul>
              {(blank.choices ?? [])
                .filter((choice) => choice.trim())
                .map((choice, i) => (
                  <li key={i} title={choice}>
                    {i + 1}. {choice}
                  </li>
                ))}
            </ul>
          </div>
          <details className="import-choice-editor">
            <summary>選択肢を編集</summary>
            <h4>選択肢（正答を含めて2件以上）</h4>
            {(() => {
              const sub1Blank =
                activeSub !== 1
                  ? question.blanks.find(
                      (b) =>
                        b.sub_question_number === 1 &&
                        (b.choices?.filter((c) => c.trim()).length ?? 0) >= 2,
                    )
                  : null;
              const otherSourceBlank = !sub1Blank
                ? question.blanks.find(
                    (b) =>
                      b !== blank &&
                      (b.choices?.filter((c) => c.trim()).length ?? 0) >= 2,
                  )
                : null;
              const sourceBlank = sub1Blank ?? otherSourceBlank;
              if (!sourceBlank) return null;
              const sourceSub = sourceBlank.sub_question_number;
              const buttonLabel =
                sourceSub === 1
                  ? '小問1から選択肢を追加'
                  : sourceSub != null
                    ? `小問${sourceSub}から選択肢を追加`
                    : '他の解答から選択肢を追加';
              return (
                <div className="import-choice-copy-bar">
                  <WorkspaceButton
                    type="button"
                    variant="secondary"
                    className="import-choice-copy-btn"
                    onClick={() => {
                      const cleanChoices = (sourceBlank.choices ?? []).filter(
                        (c) => c.trim(),
                      );
                      updateBlank(index, {
                        choices: [...cleanChoices],
                      });
                    }}
                    title={`${buttonLabel}（${sourceBlank.choices?.filter((c) => c.trim()).length ?? 0}件をコピー）`}
                  >
                    {buttonLabel}
                  </WorkspaceButton>
                </div>
              );
            })()}
            {(blank.choices ?? []).map((choice, choiceIndex) => (
              <div className="import-repeat-field" key={choiceIndex}>
                <WorkspaceField as="label">
                  選択肢{choiceIndex + 1}
                  <AutoTextarea
                    rows={2}
                    maxLength={255}
                    value={choice}
                    onChange={(event) =>
                      updateBlank(index, {
                        choices: blank.choices?.map((value, i) =>
                          i === choiceIndex ? event.target.value : value,
                        ),
                      })
                    }
                  />
                </WorkspaceField>
                <WorkspaceButton
                  type="button"
                  variant="secondary"
                  onClick={() =>
                    updateBlank(index, {
                      choices: blank.choices?.filter(
                        (_, i) => i !== choiceIndex,
                      ),
                    })
                  }
                >
                  削除
                </WorkspaceButton>
              </div>
            ))}
            <WorkspaceButton
              type="button"
              variant="secondary"
              disabled={(blank.choices?.length ?? 0) >= 100}
              onClick={() =>
                updateBlank(index, {
                  choices: [...(blank.choices ?? []), ''],
                })
              }
            >
              ＋ 選択肢
            </WorkspaceButton>
          </details>
        </div>
      )}
      {format === 'short_answer' && (
        <details className="import-answer-settings">
          <summary>回答数・採点ポイント</summary>
          <WorkspaceField as="label">
            回答数
            <WorkspaceInput
              type="number"
              min={1}
              max={20}
              value={blank.answer_count ?? 1}
              onChange={(event) =>
                updateBlank(index, {
                  answer_count: Number(event.target.value),
                })
              }
            />
          </WorkspaceField>
          <WorkspaceField as="label">
            採点ポイント（1行に1つ）
            <AutoTextarea
              rows={3}
              value={(blank.key_points ?? []).join('\n')}
              onChange={(event) =>
                updateBlank(index, {
                  key_points: event.target.value.split('\n'),
                })
              }
            />
          </WorkspaceField>
        </details>
      )}
      <WorkspaceField as="label">
        解説（任意）
        <AutoTextarea
          rows={3}
          maxLength={100000}
          value={candidate.explanations[blank.label] ?? ''}
          onChange={(event) =>
            update({
              explanations: {
                ...candidate.explanations,
                [blank.label]: event.target.value,
              },
            })
          }
        />
        <small>空欄で保存した場合、登録済みの解説はそのまま保持します。</small>
      </WorkspaceField>
    </section>
  );
}
