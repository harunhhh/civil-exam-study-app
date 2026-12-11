import { useState } from 'react';
import {
  WorkspaceButton,
  WorkspaceField,
  WorkspaceFileInput,
} from './WorkspaceControls';

export default function WorkspaceImageFilePicker({
  label,
  disabled,
  onAdd,
}: {
  label: string;
  disabled?: boolean;
  onAdd: (files: File[]) => Promise<boolean | undefined>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  return (
    <WorkspaceField as="div">
      <span>{label}</span>
      <WorkspaceFileInput
        aria-label={label}
        accept="image/png,image/jpeg,image/gif,image/webp"
        multiple
        disabled={disabled}
        fileNames={files.map((file) => file.name)}
        onRemoveFile={(index) =>
          setFiles((current) =>
            current.filter((_, fileIndex) => fileIndex !== index),
          )
        }
        onChange={(event) => {
          setFiles(Array.from(event.currentTarget.files ?? []));
          event.currentTarget.value = '';
        }}
      />
      {files.length > 0 && (
        <WorkspaceButton
          type="button"
          disabled={disabled}
          onClick={async () => {
            if (await onAdd(files)) setFiles([]);
          }}
        >
          選択した画像を追加
        </WorkspaceButton>
      )}
    </WorkspaceField>
  );
}
