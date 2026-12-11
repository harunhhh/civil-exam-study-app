import { useHistoryLeave } from '../../navigation/usePageRoute';
import {
  getQuestionEditorData,
  saveQuestion,
  saveExplanations,
  deleteQuestion,
  restoreQuestion as restoreStoredQuestion,
  type EditReport,
} from '../../api/questions';
import {
  createField,
  updateField,
  deleteField as removeStoredField,
  saveFieldOrder,
} from '../../api/fields';
import { reportDisplay } from './reportDisplay';
import {
  sampleManagedFields,
  sortFields,
  validateFieldName,
  fieldDeleteReason,
  type ManagedField,
} from './fieldManagementPreview';
import { useEffect, useRef, useState } from 'react';
import { usePreviewAccess } from '../../components/PreviewAccessContext';
import { validateQuestion, type BlankDraft } from './questionImport';
import {
  editSamples,
  canRestoreQuestion,
  reportSamples,
  initialEditFilters,
  filterEditQuestions,
  hasEditFilter,
  cloneEditQuestion,
  type EditFilters,
  type EditableQuestion,
} from './questionEditPreview';

import { formatEraYear } from '../../utils/era';
export function useQuestionEditPage({
  onHome,
  onMyPage,
  onExit,
  onAddMode,
  live = false,
}: {
  live?: boolean;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAddMode?: () => void;
}) {
  const { onAdmin } = usePreviewAccess();
  const [questions, setQuestions] = useState<EditableQuestion[]>(() =>
    live ? [] : editSamples.map(cloneEditQuestion),
  );
  const [fields, setFields] = useState<ManagedField[]>(() =>
    live ? [] : sampleManagedFields.map((field) => ({ ...field })),
  );
  const [fieldDirty, setFieldDirty] = useState(false);
  const nextFieldId = useRef(5);
  const orderedFields = sortFields(fields);
  const [filters, setFilters] = useState(initialEditFilters);
  const [draft, setDraft] = useState<EditableQuestion | null>(() =>
    live ? null : cloneEditQuestion(editSamples[0]),
  );
  const [previewQuestion, setPreviewQuestion] =
    useState<EditableQuestion | null>(null);
  const [dirty, setDirty] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [reportId, setReportId] = useState<number | null>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLImageElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorsRef = useRef<HTMLDivElement>(null);
  // 条件を選ぶまでは一覧を出さない（取り込みの画面と同じ見せ方）。
  // 削除などのあとに次に開く問題も、一覧に出ているものから選ぶ
  const listOf = (rows: EditableQuestion[], conditions: EditFilters) =>
    hasEditFilter(conditions) ? filterEditQuestions(rows, conditions) : [];
  const filtered = hasEditFilter(filters);
  const visible = listOf(questions, filters);
  const position = visible.findIndex((question) => question.id === draft?.id);
  const next = visible[position + 1];
  const [reports, setReports] = useState<EditReport[]>(() =>
    live ? [] : reportSamples,
  );
  const [loading, setLoading] = useState(live);
  const [loadError, setLoadError] = useState('');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const operation = useRef(false);
  useEffect(() => {
    if (!live) return;
    let active = true;
    getQuestionEditorData()
      .then((data) => {
        if (!active) return;
        setQuestions(data.questions);
        setFields(data.fields);
        setReports(data.reports);
        // 一覧は条件を選んでから出すので、最初はどの問題も開かない
        setDraft(null);
        setLoadError('');
      })
      .catch((error: unknown) => {
        if (active)
          setLoadError(
            error instanceof Error
              ? error.message
              : '問題を取得できませんでした。',
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [live, reload]);
  const locked = loading || busy || Boolean(loadError);
  async function perform(action: () => Promise<void>) {
    if (operation.current || locked) return false;
    operation.current = true;
    setBusy(true);
    setErrors([]);
    setNotice('');
    try {
      await action();
      return true;
    } catch (error) {
      const message =
        error instanceof Error ? error.message : '処理に失敗しました。';
      setErrors([message]);
      setNotice(message);
      return false;
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  const activeReport = reports.find((report) => report.id === reportId);
  const reportContent = activeReport ? reportDisplay(activeReport.body) : null;
  useEffect(() => {
    headingRef.current?.focus();
  }, [draft?.id]);
  useEffect(() => {
    if (errors.length) errorsRef.current?.focus();
  }, [errors]);
  const image = draft?.image;
  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    if (previewRef.current) previewRef.current.src = url;
    return () => URL.revokeObjectURL(url);
  }, [image]);
  function canDiscard() {
    return !dirty || window.confirm('未保存の編集内容を破棄しますか？');
  }
  useHistoryLeave(leave);
  function leave(callback: () => void) {
    if (operation.current) return;
    if (
      fieldDirty &&
      !window.confirm('未保存の分野名の入力を破棄して移動しますか？')
    )
      return;
    if (canDiscard()) callback();
  }
  function load(question: EditableQuestion | null) {
    setDraft(question ? cloneEditQuestion(question) : null);
    setDirty(false);
    setErrors([]);
    if (imageRef.current) imageRef.current.value = '';
  }
  function choose(question: EditableQuestion) {
    if (question.id === draft?.id) return;
    if (!canDiscard()) return;
    load(question);
    setReportId(null);
    setNotice('');
  }
  function changeFilters(update: Partial<EditFilters>) {
    if (!canDiscard()) return;
    const nextFilters = { ...filters, ...update };
    const rows = listOf(questions, nextFilters);
    setFilters(nextFilters);
    load(rows.find((question) => question.id === draft?.id) ?? rows[0] ?? null);
    setReportId(null);
    setNotice('');
  }
  function edit(update: Partial<EditableQuestion>) {
    if (draft?.deletedAt) return;
    setDraft((prev) => (prev ? { ...prev, ...update } : null));
    setDirty(true);
    setErrors([]);
    setNotice('');
  }
  function editBlank(id: number, key: keyof BlankDraft, value: string) {
    if (!draft) return;
    edit({
      blanks: draft.blanks.map((blank) =>
        blank.id === id ? { ...blank, [key]: value } : blank,
      ),
    });
  }
  function openReport(id: number) {
    const report = reports.find((row) => row.id === id);
    const question = questions.find((row) => row.id === report?.questionId);
    if (!question || !canDiscard()) return;
    // 報告の問題が一覧にも出るよう、その問題の級と年度で絞り込む
    setFilters({
      ...initialEditFilters,
      grade: question.grade,
      year: question.year,
      deletedOnly: Boolean(question.deletedAt),
    });
    load(question);
    setReportId(id);
    setNotice(
      question.deletedAt
        ? '削除済みの問題への報告です。削除済み一覧に切り替え、報告の問題の級と年度で絞り込みました。'
        : '報告の対象を開きました。報告の問題の級と年度で絞り込みました。',
    );
  }
  const initialReportHandled = useRef(false);
  useEffect(() => {
    if (!live || !reports.length || initialReportHandled.current) return;
    const query = new URLSearchParams(
      typeof window !== 'undefined' ? window.location.search : '',
    );
    const rid = Number(query.get('report'));
    if (rid && reports.some((r) => r.id === rid)) {
      initialReportHandled.current = true;
      queueMicrotask(() => {
        openReport(rid);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, reports]);
  function save() {
    if (!draft || draft.deletedAt) return;
    const issues = validateQuestion(draft, live ? draft : undefined);
    if (live) {
      const old = questions.find((question) => question.id === draft.id);
      for (const blank of draft.blanks) {
        if (
          old?.blanks
            .find((item) => item.id === blank.id)
            ?.explanation.trim() &&
          !blank.explanation.trim()
        )
          issues.push(
            `空欄${blank.label}の登録済み解説を削除するAPIは未対応です。本文を修正してください。`,
          );
        const choices = blank.choices
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean);
        const alternatives = blank.alternatives
          .split('\n')
          .map((v) => v.trim())
          .filter(Boolean);
        if (
          blank.answer.trim().length > 5000 ||
          alternatives.some((v) => v.length > 5000) ||
          choices.some((v) => v.length > 255)
        )
          issues.push(
            `空欄${blank.label}の正答・別解は5000文字以内、選択肢は255文字以内で入力してください。`,
          );
        if (new Set(choices).size !== choices.length)
          issues.push(`空欄${blank.label}の選択肢が重複しています。`);
        if (choices.length > 100 || alternatives.length > 100)
          issues.push(
            `空欄${blank.label}の別解・選択肢は各100件以内で入力してください。`,
          );
      }
    }
    setErrors(issues);
    if (issues.length) return;
    if (live) {
      const previous = questions.find((question) => question.id === draft.id);
      if (!previous) return;
      void perform(async () => {
        const saved = await saveQuestion(draft);
        setQuestions((rows) =>
          rows.map((row) => (row.id === saved.id ? saved : row)),
        );
        try {
          await saveExplanations(draft, previous);
        } catch (error) {
          setDraft({
            ...saved,
            blanks: saved.blanks.map((blank) => ({
              ...blank,
              explanation:
                draft.blanks.find((item) => item.id === blank.id)
                  ?.explanation ?? blank.explanation,
            })),
          });
          setDirty(true);
          setErrors([
            `問題文・分野・正答・選択肢は保存済みですが、解説を保存できませんでした。${error instanceof Error ? error.message : ''}`,
          ]);
          return;
        }
        const updatedQuestion = {
          ...saved,
          blanks: saved.blanks.map((blank) => ({
            ...blank,
            explanation:
              draft.blanks
                .find((item) => item.id === blank.id)
                ?.explanation.trim() ?? blank.explanation,
          })),
        };
        const updated = questions.map((row) =>
          row.id === saved.id ? updatedQuestion : row,
        );
        setQuestions(updated);
        const remaining = listOf(updated, filters);
        load(
          remaining.find((row) => row.id === saved.id) ?? remaining[0] ?? null,
        );
        if (!remaining.some((row) => row.id === saved.id)) setReportId(null);
        setNotice('問題と解説を保存しました。');
      });
      return;
    }
    const updated = questions.map((question) =>
      question.id === draft.id ? cloneEditQuestion(draft) : question,
    );
    setQuestions(updated);
    setDirty(false);
    const remaining = listOf(updated, filters);
    if (!remaining.some((question) => question.id === draft.id)) {
      load(remaining[0] ?? null);
      setReportId(null);
      setNotice(
        'プレビュー内に変更を反映しました（DB未保存）。この問題は絞り込み条件から外れました。',
      );
    } else
      setNotice(
        'プレビュー内に変更を反映しました。DBには保存されていません。再読み込み・画面移動で元のサンプルに戻ります。',
      );
  }
  function removeQuestion() {
    if (!draft || draft.deletedAt) return;
    if (
      !window.confirm(
        `${draft.grade}級・${formatEraYear(Number(draft.year))}・問${draft.number}を削除済みにしますか？出題と集計から除外する想定です。履歴と問題内容は保持し、1年以内なら復元できます。未保存の編集は破棄します。${live ? '' : '今回はプレビュー内のみの操作です。'}`,
      )
    )
      return;
    if (live) {
      void perform(async () => {
        await deleteQuestion(draft.id);
        const updated = questions.map((row) =>
          row.id === draft.id
            ? { ...row, deletedAt: new Date().toISOString() }
            : row,
        );
        setQuestions(updated);
        load(listOf(updated, filters)[0] ?? null);
        setReportId(null);
        setNotice(
          '削除済みにしました。出題・集計から除外され、問題内容と履歴は保持されます。',
        );
      });
      return;
    }
    const updated = questions.map((question) =>
      question.id === draft.id
        ? { ...question, deletedAt: new Date().toISOString() }
        : question,
    );
    setQuestions(updated);
    load(listOf(updated, filters)[0] ?? null);
    setReportId(null);
    setNotice(
      'プレビュー内で削除済みにしました。報告は残っています。実際の出題・集計・DBは変更していません。',
    );
  }
  function restoreQuestion() {
    if (!draft?.deletedAt) return;
    if (!canRestoreQuestion(draft)) {
      setNotice('復元期間を過ぎています。管理者に確認してください。');
      return;
    }
    if (
      !window.confirm(
        `${draft.grade}級・${formatEraYear(Number(draft.year))}・問${draft.number}を復元しますか？問題内容と履歴を引き継ぎます。${live ? '' : '（プレビュー）'}`,
      )
    )
      return;
    if (live) {
      void perform(async () => {
        const restored = await restoreStoredQuestion(draft.id);
        const updated = questions.map((row) =>
          row.id === draft.id ? restored : row,
        );
        setQuestions(updated);
        load(listOf(updated, filters)[0] ?? null);
        setReportId(null);
        setNotice('問題を復元しました。利用中一覧から編集できます。');
      });
      return;
    }
    const updated = questions.map((question) =>
      question.id === draft.id ? { ...question, deletedAt: null } : question,
    );
    setQuestions(updated);
    load(listOf(updated, filters)[0] ?? null);
    setReportId(null);
    setNotice(
      'プレビュー内で復元しました。利用中一覧から編集できます。内部ID・空欄ID・問題内容を引き継いでいます。DBには反映していません。',
    );
  }
  async function addField(name: string): Promise<boolean> {
    const issue = validateFieldName(name, fields);
    if (issue) {
      setNotice(issue);
      return false;
    }
    if (live)
      return perform(async () => {
        const field = await createField(
          name,
          Math.max(-1, ...fields.map((row) => row.order)) + 1,
        );
        setFields((rows) => [...rows, field]);
        setNotice('分野を追加しました。');
      });
    const id = nextFieldId.current++;
    setFields((prev) => [
      ...prev,
      { id, name: name.trim(), order: prev.length },
    ]);
    setNotice('プレビュー内に分野を追加しました。DBには保存されていません。');
    return true;
  }
  async function renameField(id: number, name: string): Promise<boolean> {
    const issue = validateFieldName(name, fields, id);
    if (issue) {
      setNotice(issue);
      return false;
    }
    const field = fields.find((row) => row.id === id);
    if (!field) return false;
    if (name.trim() === field.name) return true;
    if (!canDiscard()) return false;
    if (live)
      return perform(async () => {
        const renamed = await updateField(field, name);
        const updated = questions.map((question) =>
          question.fieldId === id
            ? { ...question, field: renamed.name }
            : question,
        );
        setFields((rows) => rows.map((row) => (row.id === id ? renamed : row)));
        setQuestions(updated);
        if (filters.field === field.name)
          setFilters((prev) => ({ ...prev, field: renamed.name }));
        load(updated.find((question) => question.id === draft?.id) ?? null);
        setNotice('分野名を保存しました。問題・空欄のIDは保持しています。');
      });
    const clean = name.trim();
    const updated = questions.map((question) =>
      question.fieldId === id ? { ...question, field: clean } : question,
    );
    setFields((prev) =>
      prev.map((row) => (row.id === id ? { ...row, name: clean } : row)),
    );
    setQuestions(updated);
    if (filters.field === field.name)
      setFilters((prev) => ({ ...prev, field: clean }));
    load(updated.find((question) => question.id === draft?.id) ?? null);
    setNotice(
      '分野名をプレビュー内で変更しました。問題と分野の内部IDは保持しています。',
    );
    return true;
  }
  async function reorderField(order: ManagedField[]): Promise<boolean> {
    if (live)
      return perform(async () => {
        setFields(await saveFieldOrder(order));
        setNotice('分野の表示順を保存しました。');
      });
    setFields(order.map((field, index) => ({ ...field, order: index })));
    setNotice('プレビュー内で表示順を変更しました。');
    return true;
  }
  async function deleteField(id: number): Promise<boolean> {
    const reason = fieldDeleteReason(questions, id);
    if (reason) {
      setNotice(reason);
      return false;
    }
    if (draft?.fieldId === id && dirty) {
      setNotice(
        '編集中の問題でこの分野を選択しています。先に保存または別の分野に変更してください。',
      );
      return false;
    }
    const field = fields.find((row) => row.id === id);
    if (!field) return false;
    if (
      !window.confirm(
        `分野「${field.name}」を${live ? 'DB' : 'プレビュー'}から削除しますか？`,
      )
    )
      return false;
    if (live)
      return perform(async () => {
        await removeStoredField(id);
        setFields((rows) => rows.filter((row) => row.id !== id));
        if (filters.field === field.name) {
          const nextFilters = { ...filters, field: 'all' };
          setFilters(nextFilters);
          load(listOf(questions, nextFilters)[0] ?? null);
        }
        setNotice('分野を削除しました。');
      });
    setFields((prev) =>
      sortFields(prev.filter((row) => row.id !== id)).map((row, order) => ({
        ...row,
        order,
      })),
    );
    if (filters.field === field.name) {
      setFilters((prev) => ({ ...prev, field: 'all' }));
      const rows = listOf(questions, { ...filters, field: 'all' });
      load(rows[0] ?? null);
    }
    setNotice('プレビュー内で分野を削除しました。DBには反映していません。');
    return true;
  }
  return {
    activeReport,
    addField,
    busy,
    changeFilters,
    choose,
    deleteField,
    dirty,
    draft,
    edit,
    editBlank,
    errors,
    errorsRef,
    fields,
    filtered,
    filters,
    headingRef,
    imageRef,
    leave,
    live,
    loadError,
    loading,
    locked,
    next,
    notice,
    onAddMode,
    onAdmin,
    onExit,
    onHome,
    onMyPage,
    openReport,
    orderedFields,
    perform,
    position,
    previewQuestion,
    previewRef,
    questions,
    removeQuestion,
    renameField,
    reorderField,
    reportContent,
    reportId,
    reports,
    restoreQuestion,
    save,
    setFieldDirty,
    setLoading,
    setNotice,
    setPreviewQuestion,
    setReload,
    setReports,
    visible,
  };
}
