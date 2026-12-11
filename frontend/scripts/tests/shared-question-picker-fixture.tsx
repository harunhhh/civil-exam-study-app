import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import QuestionLinkPicker from '../../src/components/QuestionLinkPicker';
import MockExamQuestionPicker from '../../src/pages/admin/MockExamQuestionPicker';
import type { ExamItem } from '../../src/pages/admin/mockExamBuilder';
import type { AnnouncementQuestionSelection } from '../../src/api/announcements';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';
import '../../src/styles/announcement-management.css';

export default function Fixture() {
  const [selected, setSelected] = useState<number[]>([]);
  const [first, setFirst] = useState<number[]>([]);
  const [mocks, setMocks] = useState<number[]>([]);
  const [selections, setSelections] = useState<AnnouncementQuestionSelection[]>(
    [],
  );
  const [items, setItems] = useState<ExamItem[]>([]);
  const [open, setOpen] = useState(true);
  const mode = new URLSearchParams(window.location.search).get('mode');
  return mode === 'notice' ? (
    <main className="notice-management">
      <QuestionLinkPicker
        selected={selected}
        onChange={setSelected}
        firstExamSelected={first}
        onFirstExamChange={setFirst}
        mockExamIds={mocks}
        onMockChange={setMocks}
        questionSelections={selections}
        onQuestionSelectionsChange={setSelections}
      />
      <output aria-label="選択結果">
        {JSON.stringify({ selected, first, mocks, selections })}
      </output>
    </main>
  ) : (
    <main className="mock-settings">
      {open && (
        <MockExamQuestionPicker
          formats={[
            {
              experience_format_id: 70,
              title: '検証用の経験記述',
              grade: '2',
              sections: [
                {
                  label: '工事名',
                  hint: '工事名を書いてください。',
                  max_chars: 100,
                },
              ],
              is_active: true,
              updated_at: '2026-11-12T00:00:00Z',
            },
          ]}
          fields={[]}
          subfields={[]}
          grade="2"
          stage={mode === 'first' ? '1' : '2'}
          isUsed={(item) =>
            items.some((used) => JSON.stringify(used) === JSON.stringify(item))
          }
          onSelect={(item) => setItems((previous) => [...previous, item])}
          onClose={() => setOpen(false)}
        />
      )}
      <output aria-label="選択結果">{JSON.stringify(items)}</output>
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
