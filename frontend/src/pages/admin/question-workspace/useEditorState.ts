import { useRef, useState } from 'react';
import {
  type Candidate,
  type GalleryImage,
  type ImportPreview,
} from '../../../api/importWorkspace';
import { type InputFormat } from '../importWorkspaceDraft';
export default function useEditorState() {
  const [classificationOpen, setClassificationOpen] = useState(false);
  const [mode, setMode] = useState<'add' | 'edit'>('add');
  const [recordPreview, setRecordPreview] = useState<Candidate | null>(null);
  const [sourceCollapsed, setSourceCollapsed] = useState(false);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const problemTabs = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<ImportPreview | null>(null);
  const [metadata, setMetadata] = useState<
    Pick<ImportPreview, 'fields' | 'subfields'>
  >({ fields: [], subfields: [] });
  const [metadataError, setMetadataError] = useState('');
  const [current, setCurrent] = useState(0);
  const [subNumber, setSubNumber] = useState<number | null>(null);
  const [formats, setFormats] = useState<Record<string, InputFormat>>({});
  const [saved, setSaved] = useState<string[]>([]);
  const [closedTabs, setClosedTabs] = useState<
    {
      row: Candidate;
      index: number;
      format: InputFormat | undefined;
      registered: boolean;
      images: GalleryImage[];
    }[]
  >([]);
  const [busy, setBusy] = useState('');
  const working = useRef(false);
  const [error, setError] = useState('');
  const [csvErrorDetails, setCsvErrorDetails] = useState('');
  const [notice, setNotice] = useState('');
  const [questionPreview, setQuestionPreview] = useState(false);
  const [explanationImageLabel, setExplanationImageLabel] = useState('');
  return {
    classificationOpen,
    setClassificationOpen,
    mode,
    setMode,
    recordPreview,
    setRecordPreview,
    sourceCollapsed,
    setSourceCollapsed,
    editorHeading,
    problemTabs,
    data,
    setData,
    metadata,
    setMetadata,
    metadataError,
    setMetadataError,
    current,
    setCurrent,
    subNumber,
    setSubNumber,
    formats,
    setFormats,
    saved,
    setSaved,
    closedTabs,
    setClosedTabs,
    busy,
    setBusy,
    working,
    error,
    setError,
    csvErrorDetails,
    setCsvErrorDetails,
    notice,
    setNotice,
    questionPreview,
    setQuestionPreview,
    explanationImageLabel,
    setExplanationImageLabel,
  };
}
