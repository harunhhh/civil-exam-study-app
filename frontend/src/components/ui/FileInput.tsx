import {
  useImperativeHandle,
  useRef,
  useState,
  type ComponentPropsWithRef,
} from 'react';
import { Button } from './Button';
import './ui.css';
export type FileInputProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  unstyled?: boolean;
  fileNames?: readonly string[];
  onRemoveFile?: (index: number) => void;
};
export function FileInput({
  unstyled = false,
  fileNames,
  onRemoveFile,
  ...props
}: FileInputProps) {
  if (
    props.className
      ?.split(/\s+/)
      .some(
        (name) => name === 'visually-hidden' || name === 'ui-visually-hidden',
      )
  )
    return <input {...props} type="file" />;
  return (
    <FileControl
      {...props}
      unstyled={unstyled}
      fileNames={fileNames}
      onRemoveFile={onRemoveFile}
    />
  );
}
function FileControl({
  ref,
  onChange,
  unstyled = false,
  fileNames,
  onRemoveFile,
  ...props
}: FileInputProps) {
  const input = useRef<HTMLInputElement>(null);
  const [names, setNames] = useState<string[]>([]);
  useImperativeHandle(ref, () => input.current!, []);
  const label = props['aria-label'] ?? 'ファイル';
  return (
    <span className={unstyled ? 'workspace-file-control' : 'ui-file-control'}>
      <Button
        type="button"
        variant="secondary"
        unstyled={unstyled}
        disabled={props.disabled}
        aria-label={`${label}を選択`}
        onClick={() => input.current?.click()}
      >
        ファイルを選択
      </Button>
      {onRemoveFile ? (
        <FileSelectionList
          names={fileNames ?? names}
          label={label}
          disabled={props.disabled}
          onRemove={(index) => {
            if (input.current) input.current.value = '';
            setNames([]);
            onRemoveFile(index);
          }}
        />
      ) : (
        <span
          className={unstyled ? 'workspace-file-status' : 'ui-file-status'}
          aria-live="polite"
        >
          {names.length ? names.join('、') : 'ファイルを選択してください。'}
        </span>
      )}
      <input
        {...props}
        ref={input}
        type="file"
        tabIndex={-1}
        className={[
          props.className,
          unstyled ? 'visually-hidden' : 'ui-visually-hidden',
        ]
          .filter(Boolean)
          .join(' ')}
        onChange={(event) => {
          setNames(
            Array.from(event.currentTarget.files ?? []).map(
              (file) => file.name,
            ),
          );
          onChange?.(event);
        }}
      />
    </span>
  );
}

export function FileSelectionList({
  names,
  label,
  disabled,
  onRemove,
}: {
  names: readonly string[];
  label: string;
  disabled?: boolean;
  onRemove: (index: number) => void;
}) {
  return (
    <span className="ui-file-selections" aria-live="polite">
      {names.length ? (
        names.map((name, index) => (
          <span className="ui-file-selection" key={index}>
            <span>{name}</span>
            <Button
              type="button"
              className="ui-file-clear"
              disabled={disabled}
              aria-label={`${label}の${name}の選択を解除`}
              onClick={() => onRemove(index)}
            >
              選択解除
            </Button>
          </span>
        ))
      ) : (
        <span className="ui-file-selection">未選択</span>
      )}
    </span>
  );
}
