import {
  DialogHeader,
  type DialogHeaderProps,
} from '../../../../components/ui/Dialog';
// 問題編集のダイアログの見出し。ほかの画面と同じ、共通の見出しと × で出す（A6）
export default function WorkspaceDialogHeader(
  props: Omit<DialogHeaderProps, 'unstyled'>,
) {
  return <DialogHeader {...props} />;
}
