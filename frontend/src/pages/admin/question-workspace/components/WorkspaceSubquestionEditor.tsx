import AutoTextarea from '../../../../components/ExperienceAutoTextarea';
import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceButton, WorkspaceField } from './WorkspaceControls';

import WorkspaceAnswerEditor from './WorkspaceAnswerEditor';
export default function WorkspaceSubquestionEditor({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const {
    candidate,
    question,
    activeSub,
    updateQuestion,
    imageBlank,
    addBlank,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <div className="import-subquestion-body">
      {activeSub !== null && (
        <WorkspaceField as="label">
          小問{activeSub}の問題文
          <AutoTextarea
            rows={3}
            value={
              question.sub_questions?.find((sub) => sub.number === activeSub)
                ?.text ?? ''
            }
            maxLength={100000}
            onChange={(event) =>
              updateQuestion({
                sub_questions: (question.sub_questions ?? []).map((sub) =>
                  sub.number === activeSub
                    ? { ...sub, text: event.target.value }
                    : sub,
                ),
              })
            }
          />
        </WorkspaceField>
      )}
      {question.blanks.map(
        (blank, index) =>
          blank.label === imageBlank?.label && (
            <WorkspaceAnswerEditor
              key={blank.label}
              workspace={workspace}
              blank={blank}
              index={index}
            />
          ),
      )}
      <WorkspaceButton
        type="button"
        variant="secondary"
        disabled={question.blanks.length >= 100}
        onClick={addBlank}
      >
        ＋ この小問に解答を追加
      </WorkspaceButton>
    </div>
  );
}
