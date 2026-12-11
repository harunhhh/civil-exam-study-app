import type { ExamSection, ExamStage } from '../pages/admin/mockExamBuilder';
import { api } from './client.ts';
export type MockExamDraft = {
  title: string;
  grade: '1' | '2';
  exam_stage?: ExamStage;
  grading_mode?: 'peer' | 'individual';
  sections?: ExamSection[];
  time_limit_minutes: number;
  question_ids: number[];
  reviewer_user_id: number | null;
  is_published: boolean;
  expected_updated_at?: string;
};
export type MockExam = Omit<MockExamDraft, 'expected_updated_at'> & {
  question_summaries: {
    question_id: number;
    grade: number;
    year: number;
    number: number;
  }[];
  mock_exam_id: number;
  updated_at: string;
};
export const getMockExams = (page = 1, published?: boolean) =>
  api<{ items: MockExam[]; has_more: boolean }>(
    `/admin/mock-exams?page=${page}${published === undefined ? '' : `&published=${published}`}`,
  );
export const saveMockExam = (value: MockExamDraft, id?: number) =>
  api<MockExam>(`/admin/mock-exams${id ? `/${id}` : ''}`, {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(value),
  });

export type ReviewPerson = {
  user_id: number;
  name: string;
  email: string;
  role?: 'learner' | 'admin';
  is_studying?: boolean;
};
export type ReviewerAssignments = {
  mock_exam_id: number;
  notice_version?: number;
  notice_title?: string;
  announcement_id?: number;
  is_notice_scoped?: boolean;
  title: string;
  updated_at: string;
  default_reviewer: ReviewPerson | null;
  is_published: boolean;
  grading_mode?: 'peer' | 'individual';
  examinees: (ReviewPerson & {
    reviewer: ReviewPerson | null;
    answer_count: number;
    pending_count: number;
  })[];
  candidates: ReviewPerson[];
};
export const getReviewerAssignments = (id: number) =>
  api<ReviewerAssignments>(`/admin/mock-exams/${id}/reviewer-assignments`);
export const getNoticeReviewerAssignments = (
  noticeId: number,
  sourceId: number,
) =>
  api<ReviewerAssignments>(
    `/admin/announcements/${noticeId}/mock-exams/${sourceId}/reviewer-assignments`,
  );
export const getNoticeQuestionReviewerAssignments = (noticeId: number) =>
  api<ReviewerAssignments>(
    `/admin/announcements/${noticeId}/reviewer-assignments`,
  );
export const saveNoticeReviewerAssignments = (
  noticeId: number,
  sourceId: number,
  data: ReviewerAssignments,
  assignments: { examinee_user_id: number; reviewer_user_id: number | null }[],
  publication: boolean,
  mode: 'peer' | 'individual',
) =>
  api<ReviewerAssignments>(
    `/admin/announcements/${noticeId}/mock-exams/${sourceId}/reviewer-assignments`,
    {
      method: 'PUT',
      body: JSON.stringify({
        notice_version: data.notice_version,
        expected_updated_at: data.updated_at,
        assignments,
        is_published: publication,
        grading_mode: mode,
        admin_fallback: true,
      }),
    },
  );
export const saveNoticeQuestionReviewerAssignments = (
  noticeId: number,
  data: ReviewerAssignments,
  assignments: { examinee_user_id: number; reviewer_user_id: number | null }[],
  publication: boolean,
  mode: 'peer' | 'individual',
) =>
  api<ReviewerAssignments>(
    `/admin/announcements/${noticeId}/reviewer-assignments`,
    {
      method: 'PUT',
      body: JSON.stringify({
        notice_version: data.notice_version,
        expected_updated_at: data.updated_at,
        assignments,
        is_published: publication,
        grading_mode: mode,
      }),
    },
  );
export const saveReviewerAssignments = (
  id: number,
  assignments: { examinee_user_id: number; reviewer_user_id: number | null }[],
  updatedAt: string,
  publication?: boolean,
  mode?: 'peer' | 'individual',
) =>
  api<ReviewerAssignments>(`/admin/mock-exams/${id}/reviewer-assignments`, {
    method: 'PUT',
    body: JSON.stringify({
      assignments,
      expected_updated_at: updatedAt,
      ...(mode ? { grading_mode: mode } : {}),
      ...(publication === undefined
        ? {}
        : { is_published: publication, admin_fallback: true }),
    }),
  });

export const setMockPublication = (
  id: number,
  isPublished: boolean,
  updatedAt: string,
) =>
  api<MockExam>(`/admin/mock-exams/${id}/publication`, {
    method: 'PATCH',
    body: JSON.stringify({
      is_published: isPublished,
      expected_updated_at: updatedAt,
    }),
  });
