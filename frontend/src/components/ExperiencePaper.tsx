import type { ReactNode } from 'react';
import type { ExperienceDocument, ExperienceSection } from '../api/experience';
import '../styles/experience-paper.css';
export default function ExperiencePaper({
  document,
  sections,
  renderSection,
}: {
  document?: ExperienceDocument | null;
  sections: ExperienceSection[];
  renderSection: (section: ExperienceSection, index: number) => ReactNode;
}) {
  if (!document)
    return (
      <>
        {sections.map((section, index) => (
          <div key={index}>{renderSection(section, index)}</div>
        ))}
      </>
    );
  const groups = [
    {
      key: 'overview',
      title: document.overview_title,
      instruction: document.overview_instruction,
    },
    {
      key: 'question1',
      title: document.question1_title,
      instruction: document.question1_instruction,
    },
    {
      key: 'question2',
      title: document.question2_title,
      instruction: document.question2_instruction,
    },
  ];
  return (
    <div className="experience-paper">
      {document.introduction && (
        <p
          className="experience-paper-intro"
          data-experience-preview-id="problem"
        >
          {document.introduction}
        </p>
      )}
      {groups.map((group) => (
        <section
          className="experience-paper-group"
          key={group.key}
          data-experience-preview-id={group.key}
        >
          {group.title && <h3>{group.title}</h3>}
          {group.instruction && <p>{group.instruction}</p>}
          {sections.map((section, index) =>
            section.group === group.key ? (
              <div key={index}>{renderSection(section, index)}</div>
            ) : null,
          )}
        </section>
      ))}
      {sections.map((section, index) =>
        !section.group ? (
          <div key={index}>{renderSection(section, index)}</div>
        ) : null,
      )}
    </div>
  );
}
