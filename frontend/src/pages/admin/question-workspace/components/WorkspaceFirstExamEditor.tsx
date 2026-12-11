import WorkspaceClassificationField from './WorkspaceClassificationField';
import AutoTextarea from '../../../../components/ExperienceAutoTextarea';
import WorkspaceSelect from '../../WorkspaceSelect';
import { WorkspaceField, WorkspaceInput } from './WorkspaceControls';

import { firstPeriods } from '../../../../api/questionSearch';
import type { WorkspaceController } from '../workspaceTypes';
import WorkspaceImageZone from './WorkspaceImageZone';

export default function WorkspaceFirstExamEditor({
  workspace,
}: {
  workspace: Pick<
    WorkspaceController,
    | 'activeSub'
    | 'addImages'
    | 'busy'
    | 'candidate'
    | 'metadata'
    | 'numberedGallery'
    | 'placeImage'
    | 'question'
    | 'selectedImage'
    | 'setCrop'
    | 'setImagePreview'
    | 'toggleCandidateAltChoice'
    | 'update'
    | 'updateFirstExamCandidate'
  >;
}) {
  const {
    busy,
    candidate,
    metadata,
    toggleCandidateAltChoice,
    updateFirstExamCandidate,
  } = workspace;
  if (!candidate || !candidate.first_exam) return null;
  return (
    <fieldset
      className="edit-content-fieldset"
      disabled={Boolean(busy) || candidate.deleted}
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
        marginTop: '0.75rem',
      }}
    >
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.75rem',
        }}
      >
        <WorkspaceField as="div">
          級
          <WorkspaceSelect
            label="級"
            value={candidate.first_exam.grade}
            onValueChange={(value) =>
              updateFirstExamCandidate({
                grade: Number(value) as 1 | 2,
              })
            }
          >
            <option value={2}>2級</option>
            <option value={1}>1級</option>
          </WorkspaceSelect>
        </WorkspaceField>
        <WorkspaceField as="label">
          年度
          <WorkspaceInput
            type="number"
            min={2000}
            max={2100}
            value={candidate.first_exam.year}
            onChange={(e) =>
              updateFirstExamCandidate({
                year: Number(e.target.value),
              })
            }
          />
        </WorkspaceField>
        <WorkspaceField as="div">
          区分
          <WorkspaceSelect
            label="区分"
            value={candidate.first_exam.period ?? ''}
            onValueChange={(value) =>
              updateFirstExamCandidate({
                period: value || null,
              })
            }
          >
            <option value="">指定なし（通年）</option>
            {/* 1級はA・B、2級は前期・後期。級に合わない保存済みの値も消さずに出す */}
            {[
              ...new Set([
                ...firstPeriods(String(candidate.first_exam.grade)),
                ...(candidate.first_exam.period
                  ? [candidate.first_exam.period]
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
            min={1}
            max={200}
            value={candidate.first_exam.number}
            onChange={(e) =>
              updateFirstExamCandidate({
                number: Number(e.target.value),
              })
            }
          />
        </WorkspaceField>
        <WorkspaceField as="div">
          問題区分
          <WorkspaceSelect
            label="問題区分"
            value={candidate.first_exam.exam_section ?? ''}
            onValueChange={(value) =>
              updateFirstExamCandidate({
                exam_section: value || null,
              })
            }
          >
            <option value="">指定なし</option>
            <option value="必須問題">必須問題</option>
            <option value="選択問題">選択問題</option>
          </WorkspaceSelect>
        </WorkspaceField>
        <WorkspaceClassificationField
          fields={metadata.fields}
          subfields={metadata.subfields}
          fieldId={candidate.first_exam.field_id}
          subfieldId={candidate.first_exam.subfield_id}
          disabled={Boolean(busy) || candidate.deleted}
          onChange={updateFirstExamCandidate}
        />
      </div>
      {
        <WorkspaceImageZone
          workspace={workspace}
          target={null}
          title={'問題文に画像を追加'}
        />
      }
      <WorkspaceField as="label">
        問題文
        <AutoTextarea
          rows={4}
          value={candidate.first_exam.text}
          placeholder="問題文を入力してください（画像のみでも登録可）"
          onChange={(e) => updateFirstExamCandidate({ text: e.target.value })}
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
          const fe = candidate.first_exam!;
          const choiceKey = `choice_${num}` as
            'choice_1' | 'choice_2' | 'choice_3' | 'choice_4';
          const isCorrect = fe.correct_choice === num;
          const isAlt = (fe.alt_choices || '')
            .split(',')
            .map((s) => s.trim())
            .includes(String(num));
          return (
            <div key={num}>
              <div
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
                      : '1px solid #cbd5e1',
                }}
              >
                <span
                  style={{
                    fontWeight: 'bold',
                    minWidth: '1.8rem',
                  }}
                >
                  ({num})
                </span>
                <AutoTextarea
                  rows={2}
                  style={{ flex: 1 }}
                  placeholder={`選択肢${num}の本文`}
                  value={fe[choiceKey]}
                  onChange={(e) =>
                    updateFirstExamCandidate({
                      [choiceKey]: e.target.value,
                    })
                  }
                />
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.85rem',
                    whiteSpace: 'nowrap',
                    cursor: 'pointer',
                  }}
                >
                  <WorkspaceInput
                    type="radio"
                    name={`ws-correct-${candidate.key}`}
                    checked={isCorrect}
                    onChange={() => {
                      const nextAlts = (fe.alt_choices || '')
                        .split(',')
                        .map((s) => s.trim())
                        .filter((s) => s && s !== String(num));
                      updateFirstExamCandidate({
                        correct_choice: num as 1 | 2 | 3 | 4,
                        alt_choices: nextAlts.length
                          ? nextAlts.join(',')
                          : null,
                      });
                    }}
                  />
                  正解
                </label>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    fontSize: '0.85rem',
                    whiteSpace: 'nowrap',
                    cursor: isCorrect ? 'not-allowed' : 'pointer',
                    opacity: isCorrect ? 0.5 : 1,
                  }}
                >
                  <WorkspaceInput
                    type="checkbox"
                    disabled={isCorrect}
                    checked={isAlt}
                    onChange={() => toggleCandidateAltChoice(num)}
                  />
                  別解
                </label>
              </div>
              {
                <WorkspaceImageZone
                  workspace={workspace}
                  target={`choice:${num}`}
                  title={`選択肢${num}の画像`}
                />
              }
            </div>
          );
        })}
      </div>
      <WorkspaceField as="label">
        解説（任意）
        <AutoTextarea
          rows={3}
          value={candidate.first_exam.explanation ?? ''}
          onChange={(e) =>
            updateFirstExamCandidate({
              explanation: e.target.value,
            })
          }
        />
      </WorkspaceField>
      <WorkspaceImageZone
        workspace={workspace}
        target="1"
        title="解説に画像を追加"
      />
    </fieldset>
  );
}
