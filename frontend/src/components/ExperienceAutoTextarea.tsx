import { AutoTextarea, type AutoTextareaProps } from './ui/AutoTextarea';
/** Existing forms keep their current screen-specific textarea styling. */
export default function ExperienceAutoTextarea(
  props: Omit<AutoTextareaProps, 'unstyled'>,
) {
  return <AutoTextarea {...props} unstyled />;
}
