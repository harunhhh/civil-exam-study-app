import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { PreviewAccessContext } from '../../src/components/PreviewAccessContext';
import A01AdminMenuPage from '../../src/pages/admin/A01AdminMenuPage';
import A02UserManagementPage from '../../src/pages/admin/A02UserManagementPage';
import A06ExamDatesPage from '../../src/pages/admin/A06ExamDatesPage';
import A08GradesPage from '../../src/pages/admin/A08GradesPage';
import ClassificationEditorPage from '../../src/pages/admin/ClassificationEditorPage';
import A12ReportListPage from '../../src/pages/admin/A12ReportListPage';
import { Button, Select } from '../../src/components/ui';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/styles/admin.css';
import '../../src/styles/home.css';
import '../../src/styles/quiz.css';
import '../../src/styles/user-management.css';
import '../../src/styles/exam-dates.css';
import '../../src/styles/admin-grades.css';
import '../../src/styles/classification-editor.css';

const now = '2026-11-05T01:00:00Z';
const calls: { url: string; method: string; body: unknown }[] = [];

const mockUsers = [
  {
    user_id: 1,
    name: '確認用管理者',
    email: 'admin@example.invalid',
    role: 'admin',
    is_studying: false,
    target_grade: '1',
    created_at: now,
  },
  {
    user_id: 2,
    name: '確認用学習者',
    email: 'learner@example.invalid',
    role: 'learner',
    is_studying: true,
    target_grade: '2',
    created_at: now,
  },
];

const mockExamDates = [
  {
    id: 1,
    name: '令和8年度 1級土木施工管理技術検定',
    grade: '1' as const,
    date: '2026-10-04',
    version: 1,
  },
  {
    id: 2,
    name: '令和8年度 2級土木施工管理技術検定（前期）',
    grade: '2' as const,
    date: '2026-06-07',
    version: 1,
  },
];

const mockClassifications = [
  {
    field_id: 1,
    name: '土木一般',
    subfields: [
      { subfield_id: 1, name: '土工' },
      { subfield_id: 2, name: 'コンクリート工' },
    ],
  },
  {
    field_id: 2,
    name: '専門土木',
    subfields: [{ subfield_id: 3, name: '道路・舗装' }],
  },
];

const mockReports = [
  {
    report_id: 1,
    question_id: 101,
    stage: 'first',
    content: JSON.stringify({
      target: '問題文',
      categories: ['誤字・脱字'],
      detail: '第2問の選択肢3に誤字があります。',
    }),
    reported_at: now,
    status: 'open',
    question_deleted: false,
  },
];

// 架空 fetch 応答の設定
window.fetch = async (input, init) => {
  const url = new URL(String(input), location.origin);
  const route = url.pathname.replace(/^\/api/, '');
  const method = init?.method ?? 'GET';
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  calls.push({ url: url.pathname + url.search, method, body });

  const json = (value: unknown) =>
    new Response(JSON.stringify(value), {
      headers: { 'Content-Type': 'application/json' },
    });

  if (route.startsWith('/admin/users/csv-import')) {
    if (url.searchParams.get('preview') === 'true') {
      return json({
        items: [
          {
            email: 'preview1@example.invalid',
            name: 'プレビュー1',
            role: 'learner',
          },
        ],
      });
    }
    return json({ items: mockUsers });
  }
  if (route.startsWith('/admin/users')) {
    return json({ items: mockUsers, total: mockUsers.length });
  }
  if (route.startsWith('/admin/exam-dates')) {
    return json({ items: mockExamDates, total: mockExamDates.length });
  }
  if (route.startsWith('/admin/grades/records')) {
    return json({ today: '2026-11-05', users: mockUsers, records: [] });
  }
  if (route.startsWith('/admin/grades/exam-dates')) {
    return json({ exam_dates: mockExamDates, records: [] });
  }
  if (route.startsWith('/admin/fields')) {
    return json({
      items: mockClassifications.map((f) => ({
        field_id: f.field_id,
        name: f.name,
        display_order: f.field_id,
      })),
      total: mockClassifications.length,
    });
  }
  if (route.startsWith('/admin/subfields')) {
    return json({
      items: mockClassifications.flatMap((f) =>
        f.subfields.map((s) => ({
          subfield_id: s.subfield_id,
          field_id: f.field_id,
          name: s.name,
          theme: '',
          display_order: s.subfield_id,
        })),
      ),
      total: 3,
    });
  }
  if (route.startsWith('/admin/reports')) {
    return json({ items: mockReports, total: mockReports.length });
  }
  if (route.startsWith('/questions/by-ids')) {
    return json([]);
  }
  if (route === '/auth/me') {
    return json({
      id: 1,
      email: 'admin@example.invalid',
      name: '確認用管理者',
      role: 'admin',
    });
  }
  return json({});
};

export function mountAdminProbe(container: HTMLElement) {
  function Probe() {
    const [page, setPage] = useState('users');
    const [showLog, setShowLog] = useState(false);

    const nav = {
      onHome: () => setPage('menu'),
      onMyPage: () => {},
      onExit: () => {},
      onAdmin: () => setPage('menu'),
      onBack: () => setPage('menu'),
    };

    return (
      <PreviewAccessContext.Provider
        value={{
          isAdmin: true,
          currentUser: {
            id: 1,
            email: 'admin@example.invalid',
            name: '確認用管理者',
            role: 'admin',
          },
          onAdmin: () => setPage('menu'),
        }}
      >
        <div
          style={{
            padding: '8px 16px',
            background: '#eef3eb',
            borderBottom: '1px solid #ccd8c5',
            display: 'flex',
            gap: '12px',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <strong>担当B 画面切替：</strong>
          <Select label="確認画面" value={page} onValueChange={setPage}>
            <option value="menu">管理メニュー (A01)</option>
            <option value="users">ユーザ管理 (A02)</option>
            <option value="examDates">試験日設定 (A06)</option>
            <option value="grades">成績確認 (A08)</option>
            <option value="classification">分類編集</option>
            <option value="reports">修正報告一覧 (A12)</option>
          </Select>
          <Button variant="secondary" onClick={() => setShowLog((v) => !v)}>
            {showLog
              ? 'API呼出ログを閉じる'
              : `API呼出ログを表示 (${calls.length}件)`}
          </Button>
        </div>

        {showLog && (
          <div
            style={{
              background: '#222',
              color: '#eee',
              padding: '12px',
              fontSize: '12px',
              maxHeight: '200px',
              overflowY: 'auto',
            }}
          >
            <p style={{ margin: 0, fontWeight: 'bold' }}>
              API Call History (架空fetch記録):
            </p>
            <ol style={{ margin: '4px 0', paddingLeft: '20px' }}>
              {calls.map((c, i) => (
                <li key={i}>
                  <code>
                    {c.method} {c.url}
                  </code>{' '}
                  {c.body ? `(body: ${JSON.stringify(c.body)})` : ''}
                </li>
              ))}
            </ol>
          </div>
        )}

        <div style={{ padding: '16px 0' }}>
          {page === 'menu' && (
            <A01AdminMenuPage
              {...nav}
              onAddQuestion={() => {}}
              onEditQuestion={() => {}}
              onUserManagement={() => setPage('users')}
              onGrades={() => setPage('grades')}
              onExamDates={() => setPage('examDates')}
            />
          )}
          {page === 'users' && <A02UserManagementPage {...nav} />}
          {page === 'examDates' && (
            <A06ExamDatesPage
              {...nav}
              exams={mockExamDates}
              onChange={() => {}}
              today="2026-11-05"
            />
          )}
          {page === 'grades' && <A08GradesPage {...nav} />}
          {page === 'classification' && <ClassificationEditorPage {...nav} />}
          {page === 'reports' && <A12ReportListPage {...nav} />}
        </div>
      </PreviewAccessContext.Provider>
    );
  }

  const root = createRoot(container);
  root.render(<Probe />);
  return () => root.unmount();
}
