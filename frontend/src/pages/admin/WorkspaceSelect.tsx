import { Select } from '../../components/ui/Select';
import type { ComponentProps } from 'react';
/** Old consumers keep native fallback and current screen CSS. */
export default function WorkspaceSelect(
  props: Omit<ComponentProps<typeof Select>, 'unstyled'>,
) {
  return <Select {...props} unstyled />;
}
