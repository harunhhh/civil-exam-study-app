import {
  candidateFromRecord,
  getWorkspaceHistory,
  type Candidate,
  type GalleryImage,
  type WorkspaceHistory,
} from '../../../../api/importWorkspace';
import {
  snapshotFromHistory,
  upsertWorkspaceCandidate,
  type Backup,
} from '../../workspaceBackup';

import { messageOf } from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export async function openHistory(workspace: WorkspaceController) {
  const {
    candidate,
    historyDialog,
    run,
    setHistory,
    setHistoryError,
    setHistoryPreview,
    setHistoryPreviewId,
    setRevisionPage,
  } = workspace;

  await run('履歴を取得しています…', async () => {
    setHistoryPreview(null);
    setHistoryPreviewId('');
    setHistoryError('');
    setRevisionPage(0);
    setHistory(
      candidate?.expected_id && !candidate.first_exam
        ? await getWorkspaceHistory(candidate.expected_id)
        : [],
    );
    historyDialog.current?.showModal();
  });
}

export function restoreHistorySelection(
  workspace: WorkspaceController,
  entry: Backup['history'][number],
  keys: string[],
) {
  const {
    backup,
    checkpoint,
    data,
    formats,
    historyDialog,
    metadata,
    setCurrent,
    setData,
    setFormats,
    setGallery,
    setHistoryError,
    setMode,
    setNotice,
    setSaved,
    setSubNumber,
    working,
  } = workspace;

  if (!backup || working.current) return;
  if (
    !window.confirm(
      `選択した${keys.length}問を編集欄へ戻しますか？同じ問題を開いている場合、その問題の編集内容を置き換えます。ほかの問題は保持します。`,
    )
  )
    return;
  try {
    const source = snapshotFromHistory(backup, entry);
    const selected = (source.data?.candidates ?? []).filter((row) =>
      keys.includes(row.key),
    );
    if (!selected.length) throw new Error('復元する問題を選択してください。');
    let next = [...(data?.candidates ?? [])];
    const nextFormats = { ...formats };
    const restoredKeys: string[] = [];
    const restoredImages: GalleryImage[] = [];
    for (const row of selected) {
      const old = next.find(
        (item) =>
          item.key === row.key ||
          (item.expected_id &&
            item.expected_id === row.expected_id &&
            Boolean(item.first_exam) === Boolean(row.first_exam)),
      );
      const key = old?.key ?? row.key;
      const attachments = row.attachments.map((attachment) => {
        const image = source.gallery.find(
          (item) => item.id === attachment.galleryId,
        );
        if (!image)
          throw new Error('配置した画像が見つからないため復元できません。');
        const id = `history:${entry.savedAt}:${image.id}`;
        if (!restoredImages.some((item) => item.id === id))
          restoredImages.push({ ...image, id });
        return { ...attachment, galleryId: id };
      });
      const restored: Candidate = {
        ...row,
        key,
        deleted: old?.deleted ?? row.deleted,
        attachments,
        question: {
          ...row.question,
          version: old?.question.version ?? row.question.version,
        },
        first_exam:
          row.first_exam && old?.first_exam
            ? { ...row.first_exam, updated_at: old.first_exam.updated_at }
            : row.first_exam,
      };
      next = upsertWorkspaceCandidate(next, restored);
      if (source.formats[row.key]) nextFormats[key] = source.formats[row.key];
      else delete nextFormats[key];
      restoredKeys.push(key);
    }
    if (next.length > 500)
      throw new Error(
        '編集タブは500問までです。タブを閉じてから復元してください。',
      );
    checkpoint();
    setData({
      ...(data ?? source.data ?? { ...metadata, skipped: [], warnings: [] }),
      candidates: next,
      total: next.length,
    });
    setFormats(nextFormats);
    setGallery((previous) => [
      ...previous,
      ...restoredImages.filter(
        (image) => !previous.some((item) => item.id === image.id),
      ),
    ]);
    setSaved((previous) =>
      previous.filter((key) => !restoredKeys.includes(key)),
    );
    setCurrent(
      Math.max(
        0,
        next.findIndex((item) => item.key === restoredKeys[0]),
      ),
    );
    setSubNumber(null);
    setMode('edit');
    setNotice(
      `${selected.length}問を編集欄へ戻しました。DBへの反映には保存が必要です。`,
    );
    setHistoryError('');
    historyDialog.current?.close();
  } catch (reason) {
    setHistoryError(messageOf(reason));
  }
}

export function loadRevision(
  workspace: WorkspaceController,
  item: WorkspaceHistory,
) {
  const {
    candidate,
    checkpoint,
    historyDialog,
    setNotice,
    setSubNumber,
    update,
  } = workspace;

  if (
    !candidate ||
    !window.confirm(
      'この履歴を編集欄へ戻しますか？現在の内容は自動保存されます。DBへ反映するには保存が必要です。',
    )
  )
    return;
  checkpoint();
  const restored = candidateFromRecord(item.snapshot);
  update({
    ...restored,
    key: candidate.key,
    expected_id: candidate.expected_id,
    deleted: candidate.deleted,
    question: { ...restored.question, version: candidate.question.version },
  });
  setSubNumber(null);
  historyDialog.current?.close();
  setNotice('履歴の内容を編集欄へ戻しました。確認後に保存してください。');
}
