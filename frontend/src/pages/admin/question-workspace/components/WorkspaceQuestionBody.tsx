import AutoTextarea from '../../../../components/ExperienceAutoTextarea';
import WorkspaceSelect from '../../WorkspaceSelect';
import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceField } from './WorkspaceControls';
import WorkspaceImageZone from './WorkspaceImageZone';

export default function WorkspaceQuestionBody({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const {
    candidate,
    question,
    updateQuestion,
    format,
    activeSub,
    imageBlank,
    setExplanationImageLabel,
    imageBlanks,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <div className="import-question-body">
      <WorkspaceField as="label">
        問題文・前文
        <AutoTextarea
          rows={5}
          maxLength={100000}
          value={question.text}
          onChange={(event) => updateQuestion({ text: event.target.value })}
        />
      </WorkspaceField>
      {format !== 'short_answer' && format !== 'experience' && (
        <p className="chart-footnote">
          空欄は {'{{1}}'} のように解答記号を入れます。
        </p>
      )}
      {
        <WorkspaceImageZone
          workspace={workspace}
          target={null}
          title={
            activeSub === null
              ? '共通の問題文に画像を追加'
              : `小問${activeSub}に画像を追加`
          }
        />
      }
      {imageBlank && (
        <section className="import-explanation-images">
          <WorkspaceField as="div">
            別解・解説画像の追加先
            <WorkspaceSelect
              label="別解・解説画像の追加先"
              value={imageBlank.label}
              onValueChange={(value) => setExplanationImageLabel(value)}
            >
              {imageBlanks.map((blank) => (
                <option key={blank.label} value={blank.label}>
                  {activeSub === null ? '共通' : `小問${activeSub}`}
                  ／解答（{blank.label}）
                </option>
              ))}
            </WorkspaceSelect>
          </WorkspaceField>
          {
            <WorkspaceImageZone
              workspace={workspace}
              target={imageBlank.label}
              title={`別解（${imageBlank.label}）に画像を追加`}
              purpose={'alternative'}
            />
          }
          {
            <WorkspaceImageZone
              workspace={workspace}
              target={imageBlank.label}
              title={`解説（${imageBlank.label}）に画像を追加`}
            />
          }
        </section>
      )}

      {candidate.image_hints.length > 0 && (
        <details>
          <summary>CSVに記載された画像名</summary>
          {candidate.image_hints.map((hint, i) => (
            <p key={i}>{hint}</p>
          ))}
        </details>
      )}
    </div>
  );
}
