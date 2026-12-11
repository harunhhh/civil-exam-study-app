import {
  previewRecords,
  type PreviewRecord,
} from '../learner/mypagePreviewData';
import { sampleUsers } from './userManagementPreview';
export type UserProgressRecord = PreviewRecord & { userId: number };
// 自作サンプルのみ。4人目は学習履歴なしの表示確認用。
export const adminPreviewRecords: UserProgressRecord[] = sampleUsers
  .slice(0, 3)
  .flatMap((user, index) =>
    previewRecords.map((row, rowIndex) => {
      const answered = Math.max(1, row.answered - index + (rowIndex % 2));
      const ratio = Math.max(
        0,
        Math.min(1, row.correct / row.answered - index * 0.12),
      );
      return {
        ...row,
        userId: user.id,
        answered,
        correct: Math.round(answered * ratio),
      };
    }),
  );
