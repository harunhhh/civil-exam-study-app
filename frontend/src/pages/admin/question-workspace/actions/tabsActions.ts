import { type KeyboardEvent } from 'react';
import { type Candidate } from '../../../../api/importWorkspace';
import {
  canRemoveDraftQuestion,
  closeWorkspaceTab,
  manualCandidate,
} from '../../importWorkspaceDraft';
import { rememberSavedImageUsage } from '../../workspaceImageUsage';

import type { WorkspaceController } from '../workspaceTypes';

export function select(workspace: WorkspaceController, index: number) {
  const {
    setCurrent,
    setError,
    setExplanationImageLabel,
    setSubNumber,
    working,
  } = workspace;

  if (working.current) return;
  setCurrent(index);
  setSubNumber(null);
  setExplanationImageLabel('');
  setError('');
}

export function tabKey(
  workspace: WorkspaceController,
  event: KeyboardEvent<HTMLButtonElement>,
  index: number,
) {
  const { data, select } = workspace;

  const indices = (data?.candidates ?? []).flatMap((row, i) =>
    row.deleted ? [] : [i],
  );
  const position = indices.indexOf(index);
  const count = indices.length;
  const next =
    event.key === 'ArrowRight'
      ? indices[(position + 1) % count]
      : event.key === 'ArrowLeft'
        ? indices[(position + count - 1) % count]
        : event.key === 'Home'
          ? indices[0]
          : event.key === 'End'
            ? indices.at(-1)
            : undefined;
  if (next === undefined || !count) return;
  event.preventDefault();
  select(next);
  document.getElementById(`import-tab-${next}`)?.focus();
}

export function addQuestion(workspace: WorkspaceController) {
  const {
    data,
    metadata,
    setCurrent,
    setData,
    setError,
    setNotice,
    setSubNumber,
    working,
  } = workspace;

  if (working.current) return;
  if ((data?.candidates.length ?? 0) >= 500) {
    setError('作業中の問題は500問以内にしてください。');
    return;
  }
  const row = manualCandidate(data?.candidates ?? []);
  setData((prev) =>
    prev
      ? { ...prev, candidates: [...prev.candidates, row] }
      : {
          ...metadata,
          candidates: [row],
          total: 0,
          skipped: [],
          warnings: [],
        },
  );
  setCurrent(data?.candidates.length ?? 0);
  setSubNumber(1);
  setError('');
  setNotice(
    '新規問題のタブを追加しました。級・年度・問題番号を確認して入力してください。',
  );
}

export function rememberClosedTab(
  workspace: WorkspaceController,
  row: Candidate,
  registered: boolean,
) {
  const { data, formats, gallery, setClosedTabs } = workspace;

  setClosedTabs((tabs) => [
    ...tabs,
    {
      row,
      index: data?.candidates.findIndex((item) => item.key === row.key) ?? 0,
      format: formats[row.key],
      registered,
      images: gallery.filter((image) =>
        row.attachments.some((item) => item.galleryId === image.id),
      ),
    },
  ]);
}

export function reopenClosedTab(workspace: WorkspaceController) {
  const {
    closedTabs,
    data,
    setClosedTabs,
    setCurrent,
    setData,
    setEditingReportId,
    setError,
    setExplanationImageLabel,
    setFormats,
    setGallery,
    setNotice,
    setSaved,
    setSubNumber,
    working,
  } = workspace;

  const closed = closedTabs.at(-1);
  if (!data || !closed || working.current) return;
  if (data.candidates.length >= 500) {
    setError('作業中の問題は500問以内にしてください。');
    return;
  }
  const { row } = closed;
  const existing = data.candidates.findIndex(
    (item) =>
      item.key === row.key ||
      (row.expected_id != null &&
        item.expected_id === row.expected_id &&
        Boolean(item.first_exam) === Boolean(row.first_exam)),
  );
  if (existing >= 0) {
    setCurrent(existing);
    setClosedTabs((tabs) => tabs.slice(0, -1));
    setSubNumber(null);
    setExplanationImageLabel('');
    setEditingReportId(null);
    setError('');
    setNotice('同じ問題のタブが既に開いているため、そのタブを表示しました。');
    return;
  }
  const index = Math.min(Math.max(closed.index, 0), data.candidates.length);
  const candidates = [...data.candidates];
  candidates.splice(index, 0, row);
  setData({ ...data, candidates, total: candidates.length });
  setCurrent(index);
  setGallery((images) => [
    ...images,
    ...closed.images.filter(
      (image) => !images.some((item) => item.id === image.id),
    ),
  ]);
  if (closed.format !== undefined)
    setFormats((previous) => ({ ...previous, [row.key]: closed.format! }));
  setSaved((keys) =>
    closed.registered
      ? [...new Set([...keys, row.key])]
      : keys.filter((key) => key !== row.key),
  );
  setClosedTabs((tabs) => tabs.slice(0, -1));
  setSubNumber(null);
  setExplanationImageLabel('');
  setEditingReportId(null);
  setError('');
  setNotice(`問題${row.question.number}のタブを戻しました。`);
}

export function closeQuestionTab(workspace: WorkspaceController, key: string) {
  const {
    candidate,
    checkpoint,
    data,
    rememberClosedTab,
    saved,
    selectedIndex,
    setCurrent,
    setData,
    setEditingReportId,
    setError,
    setExplanationImageLabel,
    setFormats,
    setGallery,
    setNotice,
    setSaved,
    setSubNumber,
    working,
  } = workspace;

  if (!data || working.current) return;
  const row = data.candidates.find((item) => item.key === key);
  if (!row) return;
  if (
    !saved.includes(key) &&
    !window.confirm(
      `問題${row.question.number}には未保存の内容があります。未保存の変更を破棄してタブを閉じますか？DBの問題は削除されません。`,
    )
  )
    return;
  checkpoint();
  const result = closeWorkspaceTab(data.candidates, key, selectedIndex);
  rememberClosedTab(row, saved.includes(key));
  if (saved.includes(key))
    setGallery((images) => rememberSavedImageUsage(images, row));
  setData({
    ...data,
    candidates: result.candidates,
    total: result.candidates.length,
  });
  setCurrent(result.current);
  setSaved((rows) => rows.filter((item) => item !== key));
  setFormats((previous) =>
    Object.fromEntries(
      Object.entries(previous).filter(([item]) => item !== key),
    ),
  );
  if (candidate?.key === key) {
    setSubNumber(null);
    setExplanationImageLabel('');
    setEditingReportId(null);
  }
  setError('');
  setNotice(
    `問題${row.question.number}のタブを閉じました。問題データは削除していません。`,
  );
}

export function removeQuestion(workspace: WorkspaceController, key: string) {
  const {
    changeQuestionDeleted,
    closeQuestionTab,
    data,
    setData,
    setNotice,
    setSaved,
    working,
  } = workspace;

  if (!data || working.current) return;
  const row = data.candidates.find((candidate) => candidate.key === key);
  if (!row) return;
  if (row.first_exam && row.first_exam.id <= 0) {
    closeQuestionTab(key);
    return;
  }
  if (!row) return;
  if (row.expected_id && !row.deleted) {
    void changeQuestionDeleted(row, false);
    return;
  }
  if (!canRemoveDraftQuestion(row)) return;
  if (
    !window.confirm(
      `問題${row.question.number}を削除済み一覧に移動しますか？後で復元できます。`,
    )
  )
    return;
  setData({
    ...data,
    candidates: data.candidates.map((item) =>
      item.key === key ? { ...item, deleted: true } : item,
    ),
  });
  setSaved((prev) => prev.filter((value) => value !== key));
  setNotice('削除済み一覧へ移動しました。入力内容は保持しています。');
}

export function enterEditor(workspace: WorkspaceController) {
  const {
    candidate,
    editorHeading,
    filesReading,
    importDialog,
    question,
    setNotice,
    working,
  } = workspace;

  if (working.current || filesReading > 0) return;
  importDialog.current?.close();
  setNotice(
    candidate
      ? `問題${question?.number}の編集画面を開きました。内容を確認して保存してください。`
      : '取り込み画面を閉じました。CSVの読み込み、または新規作成から始めてください。',
  );
  requestAnimationFrame(() => editorHeading.current?.focus());
}
