import { useId, useRef, useState } from 'react';
import { FileSelectionList } from '../../../../components/ui';
import { retainImportFiles } from '../../importWorkspaceDraft';
import { WorkspaceButton, WorkspaceFileInput } from './WorkspaceControls';

import { messageOf } from '../workspaceModel';

export default function WorkspaceFilePicker({
  label,
  accept,
  files,
  multiple = false,
  onSelect,
  onInvalid,
  onReadingChange,
}: {
  label: string;
  accept: string;
  files: File[];
  multiple?: boolean;
  onSelect: (files: File[]) => void;
  onInvalid: (message: string) => void;
  onReadingChange: (reading: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const [reading, setReading] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  async function pick(picked: File[]) {
    if (!picked.length || reading) return;
    if (!multiple && picked.length > 1) {
      onInvalid(`${label}には1ファイルだけ指定してください。`);
      return;
    }
    setReading(true);
    onReadingChange(true);
    try {
      onSelect(await retainImportFiles(picked, accept, label));
    } catch (error) {
      onInvalid(messageOf(error));
    } finally {
      setReading(false);
      onReadingChange(false);
    }
  }
  return (
    <details
      className="dialog-field import-picker-field workspace-file-picker-fold"
      open
    >
      <summary>{label}</summary>
      <div
        className={`import-file-picker ${dragOver ? 'is-drop-target' : ''}`}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes('Files')) {
            event.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null))
            setDragOver(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragOver(false);
          void pick(Array.from(event.dataTransfer.files));
        }}
      >
        <WorkspaceButton
          type="button"
          className="import-file-trigger"
          disabled={reading}
          onClick={() => input.current?.click()}
        >
          {reading ? 'ファイルを保持しています…' : 'ファイルを選択'}
        </WorkspaceButton>
        <small>ここへドラッグ＆ドロップもできます</small>
        <FileSelectionList
          names={files.map((file) => file.name)}
          label={label}
          disabled={reading}
          onRemove={(index) => {
            if (input.current) input.current.value = '';
            onSelect(files.filter((_, fileIndex) => fileIndex !== index));
          }}
        />
        <WorkspaceFileInput
          ref={input}
          id={inputId}
          name={inputId}
          className="visually-hidden"

          aria-label={label}
          accept={accept}
          multiple={multiple}
          disabled={reading}
          onChange={async (event) => {
            const input = event.currentTarget;
            await pick(Array.from(input.files ?? []));
            input.value = '';
          }}
        />
      </div>
    </details>
  );
}
