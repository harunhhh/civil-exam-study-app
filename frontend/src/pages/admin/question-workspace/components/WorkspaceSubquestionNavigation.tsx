import type { SecondExamEditorContext } from '../workspaceTypes';
import { WorkspaceButton } from './WorkspaceControls';

export default function WorkspaceSubquestionNavigation({
  workspace,
}: {
  workspace: SecondExamEditorContext;
}) {
  const {
    candidate,
    question,
    activeSub,
    imageBlank,
    groups,
    busy,
    setSubNumber,
    setExplanationImageLabel,
    addSubQuestion,
    imageBlanks,
    removePart,
  } = workspace;
  if (!candidate || !question) return null;
  return (
    <div className="import-sub-navigation">
      <strong className="import-current-sub">
        表示中：問題{question.number} ／{' '}
        {activeSub === null ? '共通' : `小問${activeSub}`}
        {imageBlank ? `（${imageBlank.label}）` : '（解答なし）'}
      </strong>
      <div className="import-sub-tabs" role="group" aria-label="小問の切り替え">
        <div className="import-answer-tabs">
          {groups.flatMap((number) => {
            const blanks = question.blanks.filter(
              (blank) => (blank.sub_question_number ?? null) === number,
            );
            const entries = blanks.length ? blanks : [null];
            return entries.map((blank) => (
              <WorkspaceButton
                key={blank?.label ?? `empty-${number}`}
                variant="secondary"
                type="button"
                aria-pressed={
                  activeSub === number &&
                  (blank?.label ?? undefined) === imageBlank?.label
                }
                disabled={Boolean(busy)}
                onClick={() => {
                  setSubNumber(number);
                  setExplanationImageLabel(blank?.label ?? '');
                }}
              >
                {number === null ? '共通' : `小問${number}`}
                {blank ? `（${blank.label}）` : '（解答なし）'}
              </WorkspaceButton>
            ));
          })}
        </div>
        <div className="import-sub-actions">
          <WorkspaceButton
            variant="secondary"
            type="button"
            disabled={
              Boolean(busy) ||
              candidate.deleted ||
              (question.sub_questions?.length ?? 0) >= 50 ||
              question.blanks.length >= 100
            }
            onClick={addSubQuestion}
          >
            ＋ 小問
          </WorkspaceButton>
          {activeSub !== null && (
            <WorkspaceButton
              type="button"
              variant="secondary"
              className="import-remove-sub"
              disabled={candidate.deleted || Boolean(busy) || false}
              onClick={() =>
                imageBlanks.length > 1 && imageBlank
                  ? removePart(imageBlank.label)
                  : removePart()
              }
            >
              {imageBlanks.length > 1 && imageBlank
                ? `解答（${imageBlank.label}）を削除`
                : 'この小問を削除'}
            </WorkspaceButton>
          )}
          {activeSub !== null && imageBlanks.length > 1 && (
            <WorkspaceButton
              type="button"
              variant="secondary"
              className="import-remove-sub"
              disabled={candidate.deleted || Boolean(busy) || false}
              title={`小問${activeSub}と属するすべての解答をまとめて削除します`}
              onClick={() => removePart()}
            >
              小問{activeSub}全体を削除
            </WorkspaceButton>
          )}
        </div>
      </div>
    </div>
  );
}
