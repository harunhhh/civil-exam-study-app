import type { ExperienceDocument, ExperienceSection } from '../api/experience';

export const editorTabs = [
  { id: 'problem', label: '問題文' },
  { id: 'overview', label: '工事概要' },
  { id: 'question1', label: '設問1' },
  { id: 'question2', label: '設問2' },
] as const;
export type EditorTab = (typeof editorTabs)[number]['id'];
export const sectionTab = (section: ExperienceSection): EditorTab =>
  section.group ?? 'problem';
export function documentTab(key: keyof ExperienceDocument): EditorTab {
  return (
    editorTabs.find(
      (tab) => tab.id !== 'problem' && key.startsWith(`${tab.id}_`),
    )?.id ?? 'problem'
  );
}
export function nextEditorTab(
  current: EditorTab,
  key: string,
): EditorTab | null {
  const index = editorTabs.findIndex((tab) => tab.id === current);
  if (key === 'Home') return editorTabs[0].id;
  if (key === 'End') return editorTabs.at(-1)!.id;
  if (key === 'ArrowRight')
    return editorTabs[(index + 1) % editorTabs.length].id;
  if (key === 'ArrowLeft')
    return editorTabs[(index + editorTabs.length - 1) % editorTabs.length].id;
  return null;
}

// 表示を切り替えても、保存用の元の配列・回答の対応順は変更しない。
export function selectedEditorSection(
  sections: ExperienceSection[],
  tab: EditorTab,
  preferred?: number | null,
): number | null {
  if (preferred === null) return null;
  if (
    preferred !== undefined &&
    sections[preferred] &&
    sectionTab(sections[preferred]) === tab
  )
    return preferred;
  const index = sections.findIndex((section) => sectionTab(section) === tab);
  return index < 0 ? null : index;
}
