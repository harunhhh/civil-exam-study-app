import { api } from './client';
import type { AdminAnswerItem } from './adminAnswers';
import type { ExperienceAnswer } from './experience';

export type ReviewKind = 'first' | 'second' | 'experience';
export type ReviewEntry =
  | (AdminAnswerItem & { kind: 'first' | 'second' })
  | (ExperienceAnswer & { kind: 'experience' });
export type ReviewHistory = {
  items: ReviewEntry[];
  total: number;
  page: number;
  per_page: number;
  years: number[];
};
export const getReviewHistory = (params: URLSearchParams) =>
  api<ReviewHistory>(`/me/written-review?${params}`);
