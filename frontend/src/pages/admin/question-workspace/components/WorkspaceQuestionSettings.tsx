import WorkspaceClassificationField from './WorkspaceClassificationField';
import WorkspaceSelect from '../../WorkspaceSelect';
import { setBlankFormat, type InputFormat } from '../../importWorkspaceDraft';
import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceField } from './WorkspaceControls';

export default function WorkspaceQuestionSettings({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const {
    candidate,
    question,
    updateQuestion,
    metadata,
    format,
    update,
    activeAnswer,
  } = workspace;
  if (!candidate || !question) return null;
  // 「選択肢から選ぶ」（choice）も問題形式としては穴埋め。choice のときに回答方法の欄を
  // 消すと、選んだ直後に欄がなくなり、選んだ値も表示できない。旧形式の correction は
  // 今までどおり穴埋めと表示するが、回答方法の欄は出さない。
  const isFillIn = format === 'fill_in' || format === 'choice';
  return (
    <div className="paired-import-filters">
      <WorkspaceField as="div">
        試験区分
        <WorkspaceSelect
          label="試験区分"
          value={
            question.exam_section === 'original'
              ? 'original'
              : question.exam_section?.startsWith('elective')
                ? 'elective'
                : 'required'
          }
          onValueChange={(value) =>
            updateQuestion({
              exam_section: value || null,
            })
          }
        >
          <option value="required">必須問題</option>
          <option value="elective">選択問題</option>
          <option value="original">オリジナル問題</option>
        </WorkspaceSelect>
      </WorkspaceField>
      <WorkspaceClassificationField
        fields={metadata.fields}
        subfields={metadata.subfields}
        fieldId={question.field_id ?? null}
        subfieldId={question.subfield_id ?? null}
        disabled={Boolean(workspace.busy) || candidate.deleted}
        onChange={updateQuestion}
      />
      <WorkspaceField as="div">
        この解答の問題形式
        <WorkspaceSelect
          label="この解答の問題形式"
          value={isFillIn || format === 'correction' ? 'fill_in' : format}
          onValueChange={(value) => {
            if (candidate)
              update(
                setBlankFormat(
                  candidate,
                  activeAnswer?.label ?? '',
                  value as InputFormat,
                ),
              );
          }}
        >
          <option value="experience">経験記述</option>
          <option value="fill_in">穴埋め</option>
          <option value="short_answer">短文記述</option>
        </WorkspaceSelect>
      </WorkspaceField>
      {isFillIn && (
        <WorkspaceField as="div">
          穴埋めの回答方法
          <WorkspaceSelect
            label="穴埋めの回答方法"
            value={format === 'choice' ? 'choice' : 'fill_in'}
            onValueChange={(value) =>
              update(
                setBlankFormat(
                  candidate,
                  activeAnswer?.label ?? '',
                  value as InputFormat,
                ),
              )
            }
          >
            <option value="fill_in">語句を入力</option>
            <option value="choice">選択肢から選ぶ</option>
          </WorkspaceSelect>
        </WorkspaceField>
      )}
    </div>
  );
}
