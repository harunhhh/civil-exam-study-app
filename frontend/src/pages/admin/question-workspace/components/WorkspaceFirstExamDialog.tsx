import AutoTextarea from '../../../../components/ExperienceAutoTextarea';
import WorkspaceSelect from '../../WorkspaceSelect';
import {
  WorkspaceButton,
  WorkspaceField,
  WorkspaceInput,
} from './WorkspaceControls';
import WorkspaceDialogHeader from './WorkspaceDialogHeader';

import { type FirstExamQuestion } from '../../../../api/firstExam';
import { firstPeriods } from '../../../../api/questionSearch';
import type { WorkspaceController } from '../workspaceTypes';

export default function WorkspaceFirstExamDialog({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'firstExamDialog'
    | 'firstExamEditing'
    | 'firstExamFormError'
    | 'firstExamSaving'
    | 'handleDeleteFirstExam'
    | 'handleSaveFirstExam'
    | 'setFirstExamEditing'
    | 'toggleAltChoice'
  >;
}) {
  const {
    firstExamDialog,
    firstExamEditing,
    firstExamFormError,
    firstExamSaving,
    handleDeleteFirstExam,
    handleSaveFirstExam,
    setFirstExamEditing,
    toggleAltChoice,
  } = workspace;

  return (
    <dialog
      ref={firstExamDialog}
      className="paired-files-dialog"
      aria-labelledby="first-exam-dialog-title"
    >
      <WorkspaceDialogHeader
        titleId="first-exam-dialog-title"
        title={
          <>
            {firstExamEditing?.id === 0
              ? '1次試験（4択問題）の新規登録'
              : '1次試験（4択問題）の編集'}
          </>
        }
        closeLabel="ダイアログを閉じる"
        onClose={() => firstExamDialog.current?.close()}
      />

      {firstExamEditing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveFirstExam();
          }}
          style={{ display: 'flex', flexDirection: 'column', gap: '0.9rem' }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))',
              gap: '0.75rem',
            }}
          >
            <WorkspaceField as="div">
              級
              <WorkspaceSelect
                label="級"
                value={firstExamEditing.grade}
                onValueChange={(value) =>
                  setFirstExamEditing({
                    ...firstExamEditing,
                    grade: Number(value) as 1 | 2,
                  })
                }
              >
                <option value="1">1級</option>
                <option value="2">2級</option>
              </WorkspaceSelect>
            </WorkspaceField>
            <WorkspaceField as="label">
              年度 (西暦)
              <WorkspaceInput
                type="number"
                min="2000"
                max="2100"
                value={firstExamEditing.year}
                onChange={(e) =>
                  setFirstExamEditing({
                    ...firstExamEditing,
                    year: Number(e.target.value),
                  })
                }
                required
              />
            </WorkspaceField>
            <WorkspaceField as="div">
              区分
              <WorkspaceSelect
                label="区分"
                value={firstExamEditing.period ?? ''}
                onValueChange={(value) =>
                  setFirstExamEditing({
                    ...firstExamEditing,
                    period: value || null,
                  })
                }
              >
                <option value="">なし</option>
                {/* 1級はA・B、2級は前期・後期。級に合わない保存済みの値も消さずに出す */}
                {[
                  ...new Set([
                    ...firstPeriods(String(firstExamEditing.grade)),
                    ...(firstExamEditing.period
                      ? [firstExamEditing.period]
                      : []),
                  ]),
                ].map((value) => (
                  <option value={value} key={value}>
                    {value}
                  </option>
                ))}
              </WorkspaceSelect>
            </WorkspaceField>
            <WorkspaceField as="label">
              問題番号
              <WorkspaceInput
                type="number"
                min="1"
                max="200"
                value={firstExamEditing.number}
                onChange={(e) =>
                  setFirstExamEditing({
                    ...firstExamEditing,
                    number: Number(e.target.value),
                  })
                }
                required
              />
            </WorkspaceField>
            <WorkspaceField as="label">
              問題区分
              <WorkspaceInput
                placeholder="例: 必須問題"
                value={firstExamEditing.exam_section ?? ''}
                onChange={(e) =>
                  setFirstExamEditing({
                    ...firstExamEditing,
                    exam_section: e.target.value || null,
                  })
                }
              />
            </WorkspaceField>
          </div>

          <WorkspaceField as="label">
            問題文
            <AutoTextarea
              rows={5}
              value={firstExamEditing.text}
              onChange={(e) =>
                setFirstExamEditing({
                  ...firstExamEditing,
                  text: e.target.value,
                })
              }
              placeholder="問題文を入力してください（画像のみでも登録可）"
            />
          </WorkspaceField>

          <WorkspaceField as="label">
            画像ファイル名 (data/images 配下)
            <WorkspaceInput
              placeholder="例: R5_1Q_No1.png (任意)"
              value={firstExamEditing.image_file ?? ''}
              onChange={(e) =>
                setFirstExamEditing({
                  ...firstExamEditing,
                  image_file: e.target.value || null,
                })
              }
            />
          </WorkspaceField>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            <span style={{ fontWeight: 'bold', fontSize: '0.9rem' }}>
              選択肢（1〜4）と正解・別解の指定
            </span>
            {[1, 2, 3, 4].map((num) => {
              const choiceKey = `choice_${num}` as keyof FirstExamQuestion;
              const isCorrect = firstExamEditing.correct_choice === num;
              const isAlt = (firstExamEditing.alt_choices || '')
                .split(',')
                .map((s) => s.trim())
                .includes(String(num));
              return (
                <div
                  key={num}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    padding: '0.4rem 0.6rem',
                    borderRadius: '6px',
                    background: isCorrect
                      ? '#f0fdf4'
                      : isAlt
                        ? '#eff6ff'
                        : '#f8fafc',
                    border: isCorrect
                      ? '1.5px solid #22c55e'
                      : isAlt
                        ? '1.5px solid #3b82f6'
                        : '1px solid #e2e8f0',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                    }}
                  >
                    <WorkspaceInput
                      type="radio"
                      name="first_exam_correct_choice"
                      checked={isCorrect}
                      onChange={() => {
                        const cleanedAlts = (firstExamEditing.alt_choices || '')
                          .split(',')
                          .map((s) => s.trim())
                          .filter((s) => s && s !== String(num))
                          .join(',');
                        setFirstExamEditing({
                          ...firstExamEditing,
                          correct_choice: num as 1 | 2 | 3 | 4,
                          alt_choices: cleanedAlts || null,
                        });
                      }}
                    />
                    正解 ({num})
                  </label>
                  {!isCorrect && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.2rem',
                        cursor: 'pointer',
                        fontSize: '0.8rem',
                        color: '#1d4ed8',
                      }}
                    >
                      <WorkspaceInput
                        type="checkbox"
                        checked={isAlt}
                        onChange={() => toggleAltChoice(num)}
                      />
                      別解
                    </label>
                  )}
                  <AutoTextarea
                    rows={2}
                    style={{ flex: 1 }}
                    placeholder={`選択肢${num}の文言を入力`}
                    value={(firstExamEditing[choiceKey] as string) ?? ''}
                    onChange={(e) =>
                      setFirstExamEditing({
                        ...firstExamEditing,
                        [choiceKey]: e.target.value,
                      })
                    }
                    required
                  />
                </div>
              );
            })}
          </div>

          <WorkspaceField as="label">
            解説 (任意)
            <AutoTextarea
              rows={3}
              value={firstExamEditing.explanation ?? ''}
              onChange={(e) =>
                setFirstExamEditing({
                  ...firstExamEditing,
                  explanation: e.target.value || null,
                })
              }
              placeholder="解説を入力してください"
            />
          </WorkspaceField>

          {firstExamFormError && (
            <p
              role="alert"
              style={{ color: '#dc2626', margin: 0, fontWeight: 'bold' }}
            >
              {firstExamFormError}
            </p>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: '0.5rem',
            }}
          >
            {firstExamEditing.id > 0 ? (
              <WorkspaceButton
                type="button"
                variant="secondary"
                style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                disabled={firstExamSaving}
                onClick={() => handleDeleteFirstExam(firstExamEditing.id)}
              >
                この問題を削除
              </WorkspaceButton>
            ) : (
              <div />
            )}

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <WorkspaceButton
                type="button"
                variant="secondary"
                disabled={firstExamSaving}
                onClick={() => firstExamDialog.current?.close()}
              >
                キャンセル
              </WorkspaceButton>
              <WorkspaceButton
                type="submit"
                variant="primary"
                disabled={firstExamSaving}
              >
                {firstExamSaving ? '保存中…' : '保存する'}
              </WorkspaceButton>
            </div>
          </div>
        </form>
      )}
    </dialog>
  );
}
