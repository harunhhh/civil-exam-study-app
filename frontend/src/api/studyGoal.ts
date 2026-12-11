import { api } from './client.ts';

export type StudyGoal = { goal: string };
export const getStudyGoal = () => api<StudyGoal>('/me/study-goal');
export const saveStudyGoal = (goal: string) =>
  api<StudyGoal>('/me/study-goal', {
    method: 'PUT',
    body: JSON.stringify({ goal }),
  });
