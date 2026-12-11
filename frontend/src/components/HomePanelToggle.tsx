import type { ReactNode } from 'react';
import '../styles/home-panel-toggle.css';

export default function HomePanelToggle({
  expanded,
  controls,
  onToggle,
  children,
}: {
  expanded: boolean;
  controls: string;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="home-panel-toggle"
      aria-expanded={expanded}
      aria-controls={controls}
      onClick={onToggle}
    >
      <span className="home-panel-toggle-arrow" aria-hidden="true">
        {expanded ? '▾' : '▸'}
      </span>
      <span className="home-panel-toggle-title">{children}</span>
      <span className="home-panel-toggle-label">
        {expanded ? '折りたたむ' : '開く'}
      </span>
    </button>
  );
}
