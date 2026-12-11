export const PAGE_PATHS = {
  login: '/login',
  home: '/home',
  browse: '/questions',
  mypage: '/mypage',
  practice: '/practice',
  admin: '/admin',
  users: '/admin/users',
  reports: '/admin/reports',
  'question-add': '/admin/questions',
  'question-edit': '/admin/questions/manage',
  grades: '/admin/grades',
  'exam-dates': '/admin/exam-dates',
  announcements: '/admin/announcements',
  'notice-practice': '/notice-practice',
  'mock-exam-settings': '/admin/mock-exams',
  'mock-exam-results': '/admin/mock-exam-results',
  'mock-exam-grading': '/admin/mock-exam-grading',
  'experience-formats': '/admin/experience-formats',
  'written-review': '/written-review',
  'mock-exam-practice': '/mock-exam-practice',
  'peer-reviews': '/peer-reviews',
  'mock-feedback': '/mock-feedback',
  'mock-exam-launch': '/mock-exams',
} as const;
export type Page = keyof typeof PAGE_PATHS;

export function pageForPath(path: string): Page | null {
  const normalized = path.replace(/\/+$/, '') || '/';
  return (
    (Object.entries(PAGE_PATHS).find(
      ([, value]) => value === normalized,
    )?.[0] as Page) ?? null
  );
}

export function accessiblePage(
  page: Page | null,
  role: 'admin' | 'learner' | null,
): Page {
  if (!role) return 'login';
  if (!page || page === 'login') return 'home';
  if (PAGE_PATHS[page].startsWith('/admin') && role !== 'admin') return 'home';
  return page;
}
