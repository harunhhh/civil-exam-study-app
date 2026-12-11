import type {
  Candidate,
  GalleryImage,
  ImportPreview,
} from '../../api/importWorkspace';
import type { InputFormat } from './importWorkspaceDraft';

export type WorkspaceSnapshot = {
  data: ImportPreview | null;
  current: number;
  subNumber: number | null;
  formats: Record<string, InputFormat>;
  gallery: GalleryImage[];
  heldImages: string[];
  hiddenImages: string[];
  questionFile: File | null;
  answerFile: File | null;
  problemPdfs: File[];
  answerPdfs: File[];
  mode: 'add' | 'edit';
};
export type Backup = {
  current: WorkspaceSnapshot;
  savedAt: string;
  history: {
    savedAt: string;
    data: ImportPreview | null;
    current: number;
    formats: Record<string, InputFormat>;
    snapshot?: WorkspaceSnapshot;
  }[];
};
let connection: Promise<IDBDatabase> | undefined;
function database() {
  return (connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('shikaku-question-workspace', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('backups');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      connection = undefined;
      reject(request.error);
    };
  }));
}
export async function readWorkspaceBackup(
  user: number,
): Promise<Backup | undefined> {
  try {
    const db = await database();
    return await new Promise((resolve, reject) => {
      const request = db
        .transaction('backups')
        .objectStore('backups')
        .get(user);
      request.onsuccess = () => resolve(request.result as Backup | undefined);
      request.onerror = () => reject(request.error);
    });
  } catch (error) {
    console.warn('Failed to read workspace backup:', error);
    return undefined;
  }
}
let writes = Promise.resolve();
export function saveWorkspaceBackup(
  user: number,
  current: WorkspaceSnapshot,
  checkpoint = false,
): Promise<Backup> {
  const action = writes
    .catch(() => {})
    .then(async () => {
      const old = await readWorkspaceBackup(user);
      const savedAt = new Date().toISOString();
      const history = old?.history ?? [];
      if (
        checkpoint ||
        !history.length ||
        Date.now() - Date.parse(history[0].savedAt) > 30000
      ) {
        history.unshift({
          savedAt,
          data: current.data,
          current: current.current,
          formats: current.formats,
          snapshot: current,
        });
      }
      const backup: Backup = {
        current,
        savedAt,
        history: history.slice(0, 4),
      };
      const db = await database();
      await new Promise<void>((resolve, reject) => {
        const transaction = db.transaction('backups', 'readwrite');
        transaction.objectStore('backups').put(backup, user);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
      return backup;
    });
  writes = action.then(
    () => {},
    () => {},
  );
  return action;
}
export function snapshotFromHistory(
  backup: Backup,
  item: Backup['history'][number],
): WorkspaceSnapshot {
  if (item.snapshot) return item.snapshot;
  // 旧履歴はファイルを持たない。参照が解決できる場合だけ互換復元する。
  if (
    item.data?.candidates.some((row) =>
      row.attachments.some(
        (attachment) =>
          !backup.current.gallery.some(
            (image) => image.id === attachment.galleryId,
          ),
      ),
    )
  )
    throw new Error(
      'この古い下書きには必要な画像が保存されていません。画像のある下書きを選ぶか、画像を選び直してください。',
    );
  return {
    ...backup.current,
    data: item.data,
    current: item.current,
    formats: item.formats,
  };
}

export function upsertWorkspaceCandidate(rows: Candidate[], next: Candidate) {
  const index = rows.findIndex(
    (row) =>
      row.key === next.key ||
      (row.expected_id != null &&
        row.expected_id === next.expected_id &&
        Boolean(row.first_exam) === Boolean(next.first_exam)),
  );
  return index < 0
    ? [...rows, next]
    : rows.map((row, i) => (i === index ? next : row));
}
