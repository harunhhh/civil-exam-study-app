import { QuestionPreview } from '../../src/components/question';
import type { Candidate, GalleryImage } from '../../src/api/importWorkspace';
// Browser-only contract fixture; not imported by the app or included in its routes.
import { createElement, createRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AutoTextarea,
  Button,
  ClassificationPicker,
  Dialog,
  DialogHeader,
  Field,
  FileInput,
  Input,
  SearchInput,
  Select,
} from '../../src/components/ui';
import '../../src/styles/theme.css';
import '../../src/styles/global.css';

declare global {
  interface Window {
    probeEvents: { submit: number; change: number; files?: string[] };
    probeRefs: {
      input: ReturnType<typeof createRef<HTMLInputElement>>;
      file: ReturnType<typeof createRef<HTMLInputElement>>;
      text: ReturnType<typeof createRef<HTMLTextAreaElement>>;
      dialog: ReturnType<typeof createRef<HTMLDialogElement>>;
    };
  }
}
export function mountUiContractProbe(container: HTMLElement) {
  window.probeEvents = { submit: 0, change: 0 };
  const refs = {
    input: createRef<HTMLInputElement>(),
    file: createRef<HTMLInputElement>(),
    text: createRef<HTMLTextAreaElement>(),
    dialog: createRef<HTMLDialogElement>(),
  };
  window.probeRefs = refs;
  const sampleGallery: GalleryImage[] = [1, 2, 3, 4].map((number) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="80"><rect width="160" height="80" fill="green"/><text y="40" fill="white">Choice ${number}</text></svg>`;
    return {
      id: `fixture:${number}`,
      name: `choice-${number}.svg`,
      source: 'UI fixture',
      url: `data:image/svg+xml,${encodeURIComponent(svg)}`,
      file: new File([svg], `choice-${number}.svg`, { type: 'image/svg+xml' }),
    };
  });
  const sample: Candidate = {
    key: 'first:99',
    expected_id: 99,
    deleted: false,
    explanations: {},
    image_hints: [],
    attachments: sampleGallery.map((image, index) => ({
      galleryId: image.id,
      target_label: `choice:${index + 1}`,
    })),
    question: {
      grade: 2,
      year: 2026,
      number: 1,
      field_id: null,
      subfield_id: null,
      text: '共通プレビュー確認',
      question_type: 'choice',
      blanks: [
        {
          label: '1',
          correct_answer: '2',
          alt_answers: [],
          choices: ['', '', '', ''],
        },
      ],
    },
    first_exam: {
      id: 99,
      grade: 2,
      year: 2026,
      number: 1,
      period: '前期',
      exam_section: null,
      field_id: null,
      subfield_id: null,
      text: '共通プレビュー確認',
      choice_1: '',
      choice_2: '',
      choice_3: '',
      choice_4: '',
      correct_choice: 2,
      alt_choices: null,
      explanation: '',
      image_file: null,
    },
    base_images: { problem: [], answers: {} },
  };
  function Probe() {
    const [value, setValue] = useState('');
    const [preview, setPreview] = useState(false);
    const [selected, setSelected] = useState('0');
    const [classification, setClassification] = useState({
      field: '',
      subfield: '',
    });
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          window.probeEvents.submit++;
        }}
      >
        <Field htmlFor="probe-title">
          件名
          <Input
            id="probe-title"
            name="title"
            ref={refs.input}
            value={value}
            required
            onChange={(event) => {
              setValue(event.target.value);
              window.probeEvents.change++;
            }}
          />
        </Field>
        <Field htmlFor="probe-search">
          検索
          <SearchInput
            id="probe-search"
            aria-label="共通検索"
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <Field as="div">
          級
          <Select label="共通級" value={selected} onValueChange={setSelected}>
            <option value="0">すべて</option>
            <option value="1">1級</option>
            <option value="2">2級</option>
            <option value="3" disabled>
              選択不可
            </option>
          </Select>
        </Field>
        <ClassificationPicker
          fields={[{ id: 1, name: '施工管理' }]}
          subfields={[{ id: 11, field_id: 1, name: '品質管理' }]}
          value={classification}
          onChange={setClassification}
        />
        <Field htmlFor="probe-description">
          本文
          <AutoTextarea
            id="probe-description"
            ref={refs.text}
            value={value}
            rows={2}
            maxLength={5000}
            onChange={(event) => setValue(event.target.value)}
          />
        </Field>
        <FileInput
          ref={refs.file}
          aria-label="共通画像"
          multiple
          accept="image/png"
          onChange={(event) => {
            window.probeEvents.files = Array.from(
              event.currentTarget.files ?? [],
            ).map((file) => file.name);
            event.currentTarget.value = '';
          }}
        />
        <Button onClick={() => refs.dialog.current?.showModal()}>
          共通ウィンドウを開く
        </Button>
        <Button type="submit" variant="primary">
          共通保存
        </Button>
        <Button onClick={() => setPreview(true)}>共通プレビューを開く</Button>
        {preview && (
          <QuestionPreview
            candidate={sample}
            gallery={sampleGallery}
            onClose={() => setPreview(false)}
          />
        )}
        <Dialog ref={refs.dialog} aria-labelledby="probe-dialog-title">
          <DialogHeader
            titleId="probe-dialog-title"
            title="共通ウィンドウ"
            onClose={() => refs.dialog.current?.close()}
          />
        </Dialog>
      </form>
    );
  }
  const root = createRoot(container);
  root.render(createElement(Probe));
  return () => root.unmount();
}
