import { api } from './client.ts';
import {
  LearningSessionClient,
  restoredStart,
  type LearningSnapshot,
} from './learningSessions.ts';

export type AnnouncementQuestionSelection = {
  question_id: number;
  sub_question_ids: number[];
};

export type NoticeReviewerAssignment = {
  examinee_user_id: number;
  reviewer_user_id: number | null;
};

export type Announcement = {
  reviewer_assignments?: NoticeReviewerAssignment[] | null;
  pairing_available?: boolean;
  announcement_id: number;
  title: string;
  content: string;
  target_audience: 'learners' | 'all';
  question_ids: number[];
  first_exam_question_ids?: number[];
  practice_available?: boolean;
  /** 解けないときの理由（学習者に見せる） */
  practice_unavailable_reason?: string | null;
  question_selections?: AnnouncementQuestionSelection[];
  mock_exam_id?: number | null;
  mock_exam_ids?: number[];
  mock_exams?: {
    mock_exam_id: number;
    title: string;
    delivery_exam_id?: number | null;
    pairing_available?: boolean;
  }[];
  mock_exam_title?: string | null;
  created_at: string;
  expires_at: string | null;
  starts_at: string | null;
  deleted_at: string | null;
  published_at: string | null;
  version: number;
  status: 'scheduled' | 'published' | 'expired' | 'deleted';
  checked?: boolean;
  confirmation_counts?: { target_count: number; checked_count: number };
};
export type AnnouncementDraft = Pick<
  Announcement,
  | 'reviewer_assignments'
  | 'title'
  | 'content'
  | 'target_audience'
  | 'question_ids'
  | 'question_selections'
  | 'first_exam_question_ids'
  | 'expires_at'
  | 'starts_at'
  | 'mock_exam_ids'
  | 'mock_exam_id'
>;
export const getAnnouncements = (
  admin = false,
  page = 1,
  deleted = false,
  linkedOnly = false,
  linkedStatus = 'all',
  ended?: boolean,
) =>
  api<{
    items: Announcement[];
    page: number;
    has_more: boolean;
    unread_count?: number;
  }>(
    `${admin ? '/admin' : ''}/announcements?page=${page}${admin && deleted ? '&deleted=true' : ''}${admin && linkedOnly ? `&linked_only=true&linked_status=${encodeURIComponent(linkedStatus)}` : ''}${admin && !deleted && ended !== undefined ? `&ended=${ended}` : ''}`,
  );
export const createAnnouncement = (value: AnnouncementDraft) =>
  api<Announcement>('/admin/announcements', {
    method: 'POST',
    body: JSON.stringify(value),
  });
export const updateAnnouncement = (
  id: number,
  value: AnnouncementDraft & { version: number },
) =>
  api<Announcement>(`/admin/announcements/${id}`, {
    method: 'PUT',
    body: JSON.stringify(value),
  });
export const deleteAnnouncement = (id: number, version?: number) =>
  api<void>(
    `/admin/announcements/${id}${version === undefined ? '' : `?version=${version}`}`,
    { method: 'DELETE' },
  );
export const restoreAnnouncement = (id: number, version: number) =>
  api<Announcement>(`/admin/announcements/${id}/restore`, {
    method: 'POST',
    body: JSON.stringify({ version }),
  });
export const checkAnnouncement = (id: number, checked: boolean) =>
  api<{ checked: boolean }>(`/announcements/${id}/check`, {
    method: 'PUT',
    body: JSON.stringify({ checked }),
  });

export type ReviewerCandidate = {
  user_id: number;
  name: string;
  email: string;
  role: 'learner' | 'admin';
  is_studying: boolean;
};

export type ReviewerOptions = {
  available: boolean;
  candidates: ReviewerCandidate[];
  examinees: ReviewerCandidate[];
};

export const getReviewerOptions = (payload: {
  question_ids: number[];
  mock_exam_ids: number[];
  question_selections?: AnnouncementQuestionSelection[];
  target_audience: 'learners' | 'all';
}) =>
  api<ReviewerOptions>('/admin/announcements/reviewer-options', {
    method: 'POST',
    body: JSON.stringify({
      question_ids: payload.question_ids,
      mock_exam_ids: payload.mock_exam_ids,
      question_selections: payload.question_selections ?? [],
      target_audience: payload.target_audience,
    }),
  });
export const completeAnnouncement = (id: number, sessionId: string) =>
  api<{ checked: boolean }>(`/announcements/${id}/complete`, {
    method: 'POST',
    body: JSON.stringify({ session_id: sessionId }),
  });

// 採点・保存の失敗と、お知らせチェックの失敗を混同しない。
export class AnnouncementLearningClient extends LearningSessionClient {
  noticeId: number;
  onCheckError: (message: string) => void;
  linkedRun = true;
  constructor(
    snapshot: LearningSnapshot,
    noticeId: number,
    onError: (message: string) => void,
  ) {
    super(snapshot);
    this.noticeId = noticeId;
    this.onCheckError = onError;
  }
  override async command(
    ...args: Parameters<LearningSessionClient['command']>
  ) {
    const result = await super.command(...args);
    if (result.completed && this.linkedRun) {
      try {
        await completeAnnouncement(this.noticeId, result.session_id);
        this.onCheckError('');
      } catch {
        this.onCheckError(
          '解答は保存されましたが、お知らせの自動チェックに失敗しました。再試行できます。',
        );
      }
    }
    return result;
  }
  override async restart(
    start: Parameters<LearningSessionClient['restart']>[0],
  ) {
    if (this.hasPendingUpdates)
      throw new Error(
        '保存結果が未確認の解答があります。前の操作を再試行してから学習を始め直してください。',
      );
    if (
      this.linkedRun &&
      JSON.stringify(start) === JSON.stringify(restoredStart(this.snapshot))
    ) {
      this.snapshot = await api<LearningSnapshot>(
        `/announcements/${this.noticeId}/practice`,
        { method: 'POST' },
      );
      this.onCheckError('');
      return this.snapshot;
    }
    this.linkedRun = false;
    return super.restart(start);
  }
}
export async function startAnnouncementPractice(
  id: number,
  onError: (message: string) => void,
) {
  const snapshot = await api<LearningSnapshot>(
    `/announcements/${id}/practice`,
    { method: 'POST' },
  );
  return new AnnouncementLearningClient(snapshot, id, onError);
}

export async function resumeAnnouncementPractice(
  id: number,
  onError: (message: string) => void,
) {
  const snapshot = await api<LearningSnapshot>(`/announcements/${id}/practice`);
  const client = new AnnouncementLearningClient(snapshot, id, onError);
  if (snapshot.completed) {
    try {
      await completeAnnouncement(id, snapshot.session_id);
    } catch {
      onError(
        '保存した学習のチェックを確認できませんでした。再試行してください。',
      );
    }
  }
  return client;
}
