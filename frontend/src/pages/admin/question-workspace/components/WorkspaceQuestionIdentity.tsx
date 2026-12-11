import WorkspaceSelect from '../../WorkspaceSelect';
import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceField, WorkspaceInput } from './WorkspaceControls';

export default function WorkspaceQuestionIdentity({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const { candidate, question, updateQuestion } = workspace;
  if (!candidate || !question) return null;
  return (
    <div className="import-identity-fields">
      <WorkspaceField as="div">
        級
        <WorkspaceSelect
          label="級"
          value={question.grade}
          onValueChange={(value) =>
            updateQuestion({
              grade: Number(value),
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
          min={2008}
          max={9999}
          value={question.year}
          onChange={(event) =>
            updateQuestion({
              year: Number(event.target.value),
            })
          }
        />
      </WorkspaceField>
      <WorkspaceField as="label">
        問題番号
        <WorkspaceInput
          type="number"
          min={1}
          value={question.number}
          onChange={(event) =>
            updateQuestion({
              number: Number(event.target.value),
            })
          }
        />
      </WorkspaceField>
    </div>
  );
}
