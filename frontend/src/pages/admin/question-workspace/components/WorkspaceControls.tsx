import { Button, Input, FileInput, Field } from '../../../../components/ui';
import type { ComponentProps } from 'react';
export function WorkspaceButton({
  variant = 'plain',
  ...props
}: Omit<ComponentProps<typeof Button>, 'unstyled'>) {
  return <Button {...props} variant={variant} unstyled />;
}
export function WorkspaceInput(
  props: Omit<ComponentProps<typeof Input>, 'unstyled'>,
) {
  return <Input {...props} unstyled />;
}
export function WorkspaceFileInput(
  props: Omit<ComponentProps<typeof FileInput>, 'unstyled'>,
) {
  return <FileInput {...props} unstyled />;
}
export function WorkspaceField(
  props: Omit<ComponentProps<typeof Field>, 'unstyled'>,
) {
  return <Field {...props} unstyled />;
}
