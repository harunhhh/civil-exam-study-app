import {
  candidateFromRecord,
  deleteImportQuestion,
  getWorkspaceRecords,
  restoreImportQuestion,
  type Candidate,
  type WorkspaceRecord,
} from '../../../../api/importWorkspace';
import { type AdminReport } from '../../../../api/reports';
import { firstExamImagePaths } from '../../firstExamImages';
import { appendRecordCandidates } from '../../importWorkspaceDraft';
import { reportTarget } from '../../reportDisplay';
import { upsertWorkspaceCandidate } from '../../workspaceBackup';

import {
  deleteFirstExamQuestion,
  fetchAllFirstExamQuestions,
  restoreFirstExamQuestion,
  type FirstExamQuestion,
} from '../../../../api/firstExam';
import { formatEraYear } from '../../../../utils/era';
import { firstExamAnswer, messageOf } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export function toggleRecord(workspace: WorkspaceController, key: string) {
  const { setSelectedRecords } = workspace;

  setSelectedRecords((previous) =>
    previous.includes(key)
      ? previous.filter((item) => item !== key)
      : [...previous, key],
  );
}

export async function changeQuestionDeleted(
  workspace: WorkspaceController,
  row: Candidate,
  restore: boolean,
) {
  const {
    data,
    reloadFirstExamRecords,
    run,
    setData,
    setNotice,
    setSaved,
    working,
  } = workspace;

  if (!row.expected_id || working.current) return;
  const title = `${row.question.grade}級・${formatEraYear(row.question.year)}・問題${row.question.number}`;
  if (
    !window.confirm(
      restore
        ? `${title}を復元して出題対象に戻しますか？未保存の編集は引き続き保存が必要です。`
        : `${title}を削除済みにして出題から外しますか？学習履歴は残り、復元できます。未保存の編集内容はDBには保存しません。`,
    )
  )
    return;
  let firstExam: FirstExamQuestion | undefined;
  const changed = await run(
    restore ? '問題を復元しています…' : '問題を削除済みにしています…',
    async () => {
      const version = row.question.version;
      if (row.first_exam) {
        if (restore)
          firstExam = await restoreFirstExamQuestion(row.expected_id!);
        else await deleteFirstExamQuestion(row.expected_id!);
        await reloadFirstExamRecords();
      } else if (restore) await restoreImportQuestion(row.expected_id!);
      else await deleteImportQuestion(row.expected_id!);
      setData((prev) =>
        prev
          ? {
              ...prev,
              candidates: prev.candidates.map((item) =>
                item.key === row.key ||
                (row.expected_id != null &&
                  Boolean(item.first_exam) === Boolean(row.first_exam) &&
                  item.expected_id === row.expected_id)
                  ? {
                      ...item,
                      deleted: !restore,
                      ...(firstExam && item.first_exam
                        ? {
                            first_exam: {
                              ...item.first_exam,
                              updated_at: firstExam.updated_at,
                              deleted_at: firstExam.deleted_at,
                            },
                          }
                        : {}),
                      question: { ...item.question, version },
                    }
                  : item,
              ),
            }
          : prev,
      );
      setSaved((prev) =>
        prev.filter(
          (key) =>
            key !== row.key &&
            !data?.candidates.some(
              (item) =>
                item.key === key &&
                Boolean(item.first_exam) === Boolean(row.first_exam) &&
                item.expected_id === row.expected_id,
            ),
        ),
      );
      setNotice(
        restore
          ? `${title}を復元しました。`
          : `${title}を削除済みにしました。タブ内の「復元」から戻せます。`,
      );
    },
  );
  return changed ? (firstExam ?? true) : false;
}

export async function openRecords(
  workspace: WorkspaceController,
  view: 'active' | 'deleted',
) {
  const {
    recordsDialog,
    run,
    setFirstExamPreview,
    setFirstExamRecords,
    setRecordBulkError,
    setRecordExamType,
    setRecordExplanation,
    setRecordField,
    setRecordGrade,
    setRecordPeriod,
    setRecordPreview,
    setRecordQuery,
    setRecordSubfield,
    setRecordView,
    setRecordYear,
    setRecords,
    setSelectedRecords,
  } = workspace;

  await run('問題一覧を取得しています…', async () => {
    const [secRecords, firstRecords] = await Promise.all([
      getWorkspaceRecords(view === 'deleted'),
      fetchAllFirstExamQuestions(view === 'deleted'),
    ]);
    setRecords(secRecords);
    setFirstExamRecords(firstRecords);
    setRecordPreview(null);
    setFirstExamPreview(null);
    setRecordView(view);
    setRecordQuery('');
    setRecordBulkError('');
    setSelectedRecords([]);
    setRecordYear('');
    setRecordGrade('');
    setRecordField('');
    setRecordSubfield('');
    setRecordExplanation('');
    setRecordExamType('');
    setRecordPeriod('');
    recordsDialog.current?.showModal();
  });
}

export async function reloadFirstExamRecords(workspace: WorkspaceController) {
  const { recordView, setFirstExamRecords } = workspace;

  try {
    const items = await fetchAllFirstExamQuestions(recordView === 'deleted');
    setFirstExamRecords(items);
  } catch {
    // ignore
  }
}

export function candidateFromFirstExam(
  _workspace: WorkspaceController,
  item: FirstExamQuestion,
  origin: 'record' | 'csv' | 'manual' = 'record',
): Candidate {
  const key =
    origin === 'manual'
      ? `manual:first:${crypto.randomUUID()}`
      : origin === 'csv'
        ? `csv:first:${item.grade}-${item.year}-${item.period ?? ''}-${item.number}`
        : `db:first:${item.id}`;
  const storedImagePaths = firstExamImagePaths(item);
  return {
    origin,
    key,
    expected_id: item.id > 0 ? item.id : null,
    deleted: Boolean(item.deleted_at),
    explanations: { '1': item.explanation ?? '' },
    image_hints: storedImagePaths,
    base_images: {
      problem: storedImagePaths.map((image_path) => ({
        label: '問題図',
        image_path,
        sub_question_number: null,
      })),
      answers: Object.fromEntries(
        [
          ...Object.entries(item.choice_images ?? {}),
          ['explanation', item.explanation_images ?? []] as [string, string[]],
        ].map(([number, paths]) => [
          number === 'explanation' ? '1' : `choice:${number}`,
          paths.map((image_path) => ({ image_path })),
        ]),
      ),
    },
    attachments: [],
    first_exam: item,
    question: {
      grade: item.grade,
      year: item.year,
      number: item.number,
      field_id: item.field_id,
      subfield_id: item.subfield_id,
      question_type: 'choice',
      text: item.text,
      exam_section: item.exam_section,
      blanks: [
        {
          label: '1',
          ...firstExamAnswer(item),
        },
      ],
    },
  };
}

export function openFirstExamRecord(
  workspace: WorkspaceController,
  item: FirstExamQuestion,
) {
  const {
    candidateFromFirstExam,
    data,
    metadata,
    recordsDialog,
    setCurrent,
    setData,
    setError,
    setExplanationImageLabel,
    setMode,
    setSaved,
    setSubNumber,
  } = workspace;

  const old = data?.candidates.find(
    (row) => row.first_exam && row.expected_id === item.id,
  );
  const row =
    old && !old.deleted ? old : candidateFromFirstExam(item, 'record');
  const candidates = upsertWorkspaceCandidate(data?.candidates ?? [], row);
  setData(
    data
      ? { ...data, candidates }
      : {
          ...metadata,
          candidates,
          total: candidates.length,
          skipped: [],
          warnings: [],
        },
  );
  setCurrent(candidates.findIndex((c) => c.key === row.key));
  setSubNumber(null);
  setExplanationImageLabel('');
  if (!old) setSaved((prev) => [...prev, row.key]);
  recordsDialog.current?.close();
  setMode('edit');
  setError('');
}

export function openRecord(
  workspace: WorkspaceController,
  record: WorkspaceRecord,
  report?: AdminReport,
) {
  const {
    data,
    metadata,
    recordsDialog,
    setCurrent,
    setData,
    setEditingReportId,
    setError,
    setExplanationImageLabel,
    setMode,
    setSaved,
    setSubNumber,
  } = workspace;

  setEditingReportId(report?.report_id ?? null);
  const old = data?.candidates.find(
    (row) => !row.first_exam && row.expected_id === record.question_id,
  );
  const row = old && !old.deleted ? old : candidateFromRecord(record);
  const candidates = upsertWorkspaceCandidate(data?.candidates ?? [], row);
  setData(
    data
      ? { ...data, candidates }
      : {
          ...metadata,
          candidates,
          total: candidates.length,
          skipped: [],
          warnings: [],
        },
  );
  setCurrent(candidates.findIndex((item) => item.key === row.key));
  const target = report ? reportTarget(report.content, row.question) : null;
  setSubNumber(target?.subNumber ?? null);
  setExplanationImageLabel(target?.label ?? '');
  if (!old) setSaved((prev) => [...prev, row.key]);
  recordsDialog.current?.close();
  setMode('edit');
  setError('');
}

export function openFilteredRecords(workspace: WorkspaceController) {
  const {
    addRecordsToTabs,
    candidateFromFirstExam,
    firstExamRecords,
    matchesFirstExam,
    matchesRecord,
    recordView,
    records,
    working,
  } = workspace;

  if (working.current || recordView !== 'active') return;
  const selected = [
    ...firstExamRecords
      .filter(matchesFirstExam)
      .map((item) => candidateFromFirstExam(item, 'record')),
    ...records.filter(matchesRecord).map(candidateFromRecord),
  ];
  addRecordsToTabs(selected);
}

export function openSelectedRecords(workspace: WorkspaceController) {
  const {
    addRecordsToTabs,
    candidateFromFirstExam,
    firstExamRecords,
    records,
    selectedRecords,
  } = workspace;

  addRecordsToTabs([
    ...firstExamRecords
      .filter((item) => selectedRecords.includes(`first:${item.id}`))
      .map((item) => candidateFromFirstExam(item)),
    ...records
      .filter((item) => selectedRecords.includes(`second:${item.question_id}`))
      .map(candidateFromRecord),
  ]);
}

export function addRecordsToTabs(
  workspace: WorkspaceController,
  selected: Candidate[],
) {
  const {
    data,
    metadata,
    recordView,
    recordsDialog,
    setCurrent,
    setData,
    setEditingReportId,
    setError,
    setExplanationImageLabel,
    setMode,
    setNotice,
    setRecordBulkError,
    setSaved,
    setSubNumber,
    working,
  } = workspace;

  if (working.current || recordView !== 'active') return;
  if (!selected.length) return;
  try {
    const result = appendRecordCandidates(data?.candidates ?? [], selected);
    setData({
      ...(data ?? { ...metadata, skipped: [], warnings: [] }),
      candidates: result.candidates,
      total: result.candidates.length,
    });
    setSaved((previous) => [...new Set([...previous, ...result.addedKeys])]);
    if (result.firstIndex >= 0) setCurrent(result.firstIndex);
    setEditingReportId(null);
    setSubNumber(null);
    setExplanationImageLabel('');
    setMode('edit');
    setError('');
    setNotice(
      `${result.addedKeys.length}問を編集タブに追加しました。${result.skipped ? `すでに開いている${result.skipped}問は編集内容を保持しました。` : ''}`,
    );
    recordsDialog.current?.close();
  } catch (error) {
    setRecordBulkError(messageOf(error));
  }
}

export async function restoreRecord(
  workspace: WorkspaceController,
  row: Candidate,
) {
  const {
    candidateFromFirstExam,
    changeQuestionDeleted,
    data,
    metadata,
    recordsDialog,
    setCurrent,
    setData,
    setSaved,
    setSubNumber,
  } = workspace;

  if (row.expected_id) {
    const restored = await changeQuestionDeleted(row, true);
    if (!restored) return false;
    // 一覧にだけ存在する問題も編集タブに戻す。
    if (
      !data?.candidates.some(
        (item) =>
          Boolean(item.first_exam) === Boolean(row.first_exam) &&
          item.expected_id === row.expected_id,
      )
    ) {
      const next =
        row.first_exam && typeof restored !== 'boolean'
          ? candidateFromFirstExam(restored)
          : { ...row, deleted: false };
      setData((prev) => ({
        ...(prev ?? { ...metadata, total: 0, skipped: [], warnings: [] }),
        candidates: upsertWorkspaceCandidate(prev?.candidates ?? [], next),
      }));
    }
  } else {
    setData((prev) =>
      prev
        ? {
            ...prev,
            candidates: prev.candidates.map((item) =>
              item.key === row.key ? { ...item, deleted: false } : item,
            ),
          }
        : prev,
    );
    setSaved((prev) => prev.filter((key) => key !== row.key));
  }
  const restoredIndex =
    data?.candidates.findIndex(
      (item) =>
        item.key === row.key ||
        (row.expected_id != null &&
          Boolean(item.first_exam) === Boolean(row.first_exam) &&
          item.expected_id === row.expected_id),
    ) ?? -1;
  setCurrent(
    restoredIndex >= 0 ? restoredIndex : (data?.candidates.length ?? 0),
  );
  setSubNumber(null);
  recordsDialog.current?.close();
  return true;
}

export function removePurgedRecord(
  workspace: WorkspaceController,
  row: Candidate,
) {
  const first = Boolean(row.first_exam);
  workspace.setRecords((current) =>
    first
      ? current
      : current.filter((item) => item.question_id !== row.expected_id),
  );
  workspace.setFirstExamRecords((current) =>
    first ? current.filter((item) => item.id !== row.expected_id) : current,
  );
  workspace.setRecordPreview(null);
  workspace.setFirstExamPreview(null);
  workspace.setData((current) =>
    current
      ? {
          ...current,
          candidates: current.candidates.filter(
            (item) =>
              !(
                item.expected_id === row.expected_id &&
                Boolean(item.first_exam) === first
              ),
          ),
        }
      : current,
  );
  workspace.setNotice('削除済みの問題を完全削除しました。');
}
