// ページ全体ではなく、プレビューのスクロール位置だけを動かす。
export function scrollExperiencePreview(
  panel: HTMLElement,
  targetKey: string,
  behavior: ScrollBehavior = 'smooth',
) {
  const target = panel.querySelector<HTMLElement>(
    `[data-experience-preview-id="${targetKey}"]`,
  );
  if (!target) return;
  const panelRect = panel.getBoundingClientRect();
  const targetRect = target.getBoundingClientRect();
  const top =
    targetRect.top - panelRect.top - panel.clientTop + panel.scrollTop;
  const bottom = top + targetRect.height;
  if (
    top >= panel.scrollTop + 12 &&
    bottom <= panel.scrollTop + panel.clientHeight - 12
  )
    return;
  panel.scrollTo({ top: Math.max(0, top - 12), behavior });
}
