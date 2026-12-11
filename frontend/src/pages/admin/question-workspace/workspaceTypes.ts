import { type KeyboardEvent } from 'react';
import {
  type Candidate,
  type CsvExport,
  type GalleryImage,
  type ImportBlank,
  type ImportPreview,
  type ImportQuestion,
  type WorkspaceHistory,
  type WorkspaceRecord,
} from '../../../api/importWorkspace';
import { type AdminReport } from '../../../api/reports';
import { type ImageFilter, type InputFormat } from '../importWorkspaceDraft';
import { type Backup, type WorkspaceSnapshot } from '../workspaceBackup';

import type { CurrentUser } from '../../../api/client';
import { type FirstExamQuestion } from '../../../api/firstExam';
import { type CsvReceipt, type PdfReceipt } from './workspaceModel';

export type WorkspaceProps = {
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onManageDetails?: () => void;
  location?: string;
};
export interface WorkspaceController {
  saveCrop: (image: GalleryImage) => Promise<void>;
  onHome: () => void;
  onMyPage: () => void;
  onExit: () => void;
  onAdmin: () => void;
  currentUser: CurrentUser | null;
  classificationOpen: boolean;
  setClassificationOpen: React.Dispatch<React.SetStateAction<boolean>>;
  mode: 'add' | 'edit';
  setMode: React.Dispatch<React.SetStateAction<'add' | 'edit'>>;
  recordsDialog: React.RefObject<HTMLDialogElement | null>;
  reportsDialog: React.RefObject<HTMLDialogElement | null>;
  reports: AdminReport[];
  setReports: React.Dispatch<React.SetStateAction<AdminReport[]>>;
  reportRecords: WorkspaceRecord[];
  setReportRecords: React.Dispatch<React.SetStateAction<WorkspaceRecord[]>>;
  editingReportId: number | null;
  setEditingReportId: React.Dispatch<React.SetStateAction<number | null>>;
  selectedReportId: number | null;
  setSelectedReportId: React.Dispatch<React.SetStateAction<number | null>>;
  reportStatus: string;
  setReportStatus: React.Dispatch<React.SetStateAction<string>>;
  reportsError: string;
  setReportsError: React.Dispatch<React.SetStateAction<string>>;
  historyPreview: Candidate | null;
  setHistoryPreview: React.Dispatch<React.SetStateAction<Candidate | null>>;
  historyPreviewId: string;
  setHistoryPreviewId: React.Dispatch<React.SetStateAction<string>>;
  historyGallery: GalleryImage[];
  setHistoryGallery: React.Dispatch<React.SetStateAction<GalleryImage[]>>;
  historyError: string;
  setHistoryError: React.Dispatch<React.SetStateAction<string>>;
  revisionPage: number;
  setRevisionPage: React.Dispatch<React.SetStateAction<number>>;
  historyDialog: React.RefObject<HTMLDialogElement | null>;
  recordView: 'active' | 'deleted';
  setRecordView: React.Dispatch<React.SetStateAction<'active' | 'deleted'>>;
  records: WorkspaceRecord[];
  setRecords: React.Dispatch<React.SetStateAction<WorkspaceRecord[]>>;
  recordQuery: string;
  setRecordQuery: React.Dispatch<React.SetStateAction<string>>;
  recordPreview: Candidate | null;
  setRecordPreview: React.Dispatch<React.SetStateAction<Candidate | null>>;
  recordYear: string;
  setRecordYear: React.Dispatch<React.SetStateAction<string>>;
  recordGrade: string;
  setRecordGrade: React.Dispatch<React.SetStateAction<string>>;
  recordBulkError: string;
  setRecordBulkError: React.Dispatch<React.SetStateAction<string>>;
  selectedRecords: string[];
  setSelectedRecords: React.Dispatch<React.SetStateAction<string[]>>;
  sourceCollapsed: boolean;
  setSourceCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  toggleRecord: (key: string) => void;
  recordField: string;
  setRecordField: React.Dispatch<React.SetStateAction<string>>;
  recordSubfield: string;
  setRecordSubfield: React.Dispatch<React.SetStateAction<string>>;
  recordExplanation: string;
  setRecordExplanation: React.Dispatch<React.SetStateAction<string>>;
  recordExamType: string;
  setRecordExamType: React.Dispatch<React.SetStateAction<string>>;
  recordPeriod: string;
  setRecordPeriod: React.Dispatch<React.SetStateAction<string>>;
  reportExamType: '' | 'first' | 'second';
  setReportExamType: React.Dispatch<
    React.SetStateAction<'' | 'first' | 'second'>
  >;
  firstExamRecords: FirstExamQuestion[];
  setFirstExamRecords: React.Dispatch<
    React.SetStateAction<FirstExamQuestion[]>
  >;
  firstExamPreview: FirstExamQuestion | null;
  setFirstExamPreview: React.Dispatch<
    React.SetStateAction<FirstExamQuestion | null>
  >;
  firstExamDialog: React.RefObject<HTMLDialogElement | null>;
  createQuestionChoiceDialog: React.RefObject<HTMLDialogElement | null>;
  firstExamEditing: FirstExamQuestion | null;
  setFirstExamEditing: React.Dispatch<
    React.SetStateAction<FirstExamQuestion | null>
  >;
  firstExamFormError: string;
  setFirstExamFormError: React.Dispatch<React.SetStateAction<string>>;
  firstExamSaving: boolean;
  setFirstExamSaving: React.Dispatch<React.SetStateAction<boolean>>;
  hasRecordFilter: boolean;
  examTypeFilter: string;
  periodFilter: string;
  gradeFilter: string;
  yearFilter: string;
  fieldFilter: string;
  subfieldFilter: string;
  explanationFilter: string;
  recordPeriods: string[];
  registrationDate: (value?: string | null) => string;
  matchesRecord: (
    record: Pick<
      WorkspaceRecord,
      | 'grade'
      | 'year'
      | 'number'
      | 'field_id'
      | 'subfield_id'
      | 'text'
      | 'blanks'
    >,
  ) => boolean;
  matchesFirstExam: (record: FirstExamQuestion) => boolean;
  history: WorkspaceHistory[];
  setHistory: React.Dispatch<React.SetStateAction<WorkspaceHistory[]>>;
  backup: Backup | null;
  setBackup: React.Dispatch<React.SetStateAction<Backup | null>>;
  recovery: Backup | null;
  setRecovery: React.Dispatch<React.SetStateAction<Backup | null>>;
  backupReady: boolean;
  setBackupReady: React.Dispatch<React.SetStateAction<boolean>>;
  backupError: string;
  setBackupError: React.Dispatch<React.SetStateAction<string>>;
  importDialog: React.RefObject<HTMLDialogElement | null>;
  exportDialog: React.RefObject<HTMLDialogElement | null>;
  exportYear: string;
  setExportYear: React.Dispatch<React.SetStateAction<string>>;
  csvExport: CsvExport | null;
  setCsvExport: React.Dispatch<React.SetStateAction<CsvExport | null>>;
  editorHeading: React.RefObject<HTMLHeadingElement | null>;
  problemTabs: React.RefObject<HTMLDivElement | null>;
  filesReading: number;
  setFilesReading: React.Dispatch<React.SetStateAction<number>>;
  importExamStage: 'first' | 'second';
  setImportExamStage: React.Dispatch<React.SetStateAction<'first' | 'second'>>;
  firstProblemPdfs: File[];
  setFirstProblemPdfs: React.Dispatch<React.SetStateAction<File[]>>;
  firstAnswerFile: File | null;
  setFirstAnswerFile: React.Dispatch<React.SetStateAction<File | null>>;
  questionFile: File | null;
  setQuestionFile: React.Dispatch<React.SetStateAction<File | null>>;
  answerFile: File | null;
  setAnswerFile: React.Dispatch<React.SetStateAction<File | null>>;
  problemPdfs: File[];
  setProblemPdfs: React.Dispatch<React.SetStateAction<File[]>>;
  answerPdfs: File[];
  setAnswerPdfs: React.Dispatch<React.SetStateAction<File[]>>;
  csvReceipt: CsvReceipt | null;
  setCsvReceipt: React.Dispatch<React.SetStateAction<CsvReceipt | null>>;
  pdfReceipt: PdfReceipt | null;
  setPdfReceipt: React.Dispatch<React.SetStateAction<PdfReceipt | null>>;
  data: ImportPreview | null;
  setData: React.Dispatch<React.SetStateAction<ImportPreview | null>>;
  metadata: Pick<ImportPreview, 'fields' | 'subfields'>;
  setMetadata: React.Dispatch<
    React.SetStateAction<Pick<ImportPreview, 'fields' | 'subfields'>>
  >;
  metadataError: string;
  setMetadataError: React.Dispatch<React.SetStateAction<string>>;
  current: number;
  setCurrent: React.Dispatch<React.SetStateAction<number>>;
  subNumber: number | null;
  setSubNumber: React.Dispatch<React.SetStateAction<number | null>>;
  formats: Record<string, InputFormat>;
  setFormats: React.Dispatch<React.SetStateAction<Record<string, InputFormat>>>;
  gallery: GalleryImage[];
  setGallery: React.Dispatch<React.SetStateAction<GalleryImage[]>>;
  selectedImageId: string | null;
  setSelectedImageId: React.Dispatch<React.SetStateAction<string | null>>;
  saved: string[];
  setSaved: React.Dispatch<React.SetStateAction<string[]>>;
  closedTabs: {
    row: Candidate;
    index: number;
    format: InputFormat | undefined;
    registered: boolean;
    images: GalleryImage[];
  }[];
  setClosedTabs: React.Dispatch<
    React.SetStateAction<
      {
        row: Candidate;
        index: number;
        format: InputFormat | undefined;
        registered: boolean;
        images: GalleryImage[];
      }[]
    >
  >;
  busy: string;
  setBusy: React.Dispatch<React.SetStateAction<string>>;
  working: React.RefObject<boolean>;
  error: string;
  setError: React.Dispatch<React.SetStateAction<string>>;
  csvErrorDetails: string;
  setCsvErrorDetails: React.Dispatch<React.SetStateAction<string>>;
  notice: string;
  setNotice: React.Dispatch<React.SetStateAction<string>>;
  crop: {
    image: GalleryImage;
    target?: {
      label: string | null;
      subNumber: number | null;
      galleryId?: string;
      storedPath?: string;
      purpose?: 'explanation' | 'alternative';
    };
  } | null;
  setCrop: React.Dispatch<
    React.SetStateAction<{
      image: GalleryImage;
      target?: {
        label: string | null;
        subNumber: number | null;
        galleryId?: string;
        storedPath?: string;
        purpose?: 'explanation' | 'alternative';
      };
    } | null>
  >;
  imagePreview: GalleryImage | null;
  setImagePreview: React.Dispatch<React.SetStateAction<GalleryImage | null>>;
  questionPreview: boolean;
  setQuestionPreview: React.Dispatch<React.SetStateAction<boolean>>;
  imageWarnings: string[];
  setImageWarnings: React.Dispatch<React.SetStateAction<string[]>>;
  imageFilter: ImageFilter;
  setImageFilter: React.Dispatch<React.SetStateAction<ImageFilter>>;
  heldImages: string[];
  setHeldImages: React.Dispatch<React.SetStateAction<string[]>>;
  imagePage: number;
  setImagePage: React.Dispatch<React.SetStateAction<number>>;
  revealImage: React.RefObject<string | null>;
  explanationImageLabel: string;
  setExplanationImageLabel: React.Dispatch<React.SetStateAction<string>>;
  hiddenImages: string[];
  setHiddenImages: React.Dispatch<React.SetStateAction<string[]>>;
  imageView: 'visible' | 'hidden';
  setImageView: React.Dispatch<React.SetStateAction<'visible' | 'hidden'>>;
  selectedIndex: number;
  candidate: Candidate | undefined;
  question: ImportQuestion | undefined;
  editingReport: AdminReport | undefined;
  focusedTarget: { label: string; subNumber: number | null } | null;
  registered: boolean;
  pending: boolean;
  numberedGallery: {
    displayName: string;
    id: string;
    saved_usages?: {
      question_key: string;
      grade: number;
      year: number;
      number: number;
      target_label: string | null;
      sub_question_number?: number | null;
      purpose?: 'explanation' | 'alternative';
      image_path: string;
    }[];
    name: string;
    source: string;
    page?: number;
    kind?: string;
    question_number?: number;
    target_label?: string | null;
    period?: string | null;
    answers?: Record<string, number>;
    url: string;
    file: File;
  }[];
  selectedImage:
    | {
        displayName: string;
        id: string;
        saved_usages?: {
          question_key: string;
          grade: number;
          year: number;
          number: number;
          target_label: string | null;
          sub_question_number?: number | null;
          purpose?: 'explanation' | 'alternative';
          image_path: string;
        }[];
        name: string;
        source: string;
        page?: number;
        kind?: string;
        question_number?: number;
        target_label?: string | null;
        period?: string | null;
        answers?: Record<string, number>;
        url: string;
        file: File;
      }
    | undefined;
  allGroups: (number | null)[];
  groups: (number | null)[];
  activeSub: number | null;
  availableReports: AdminReport[];
  displayedReport: AdminReport;
  displayedReportContent: {
    target: string;
    categories: string;
    detail: string;
  } | null;
  activeAnswer: ImportBlank | undefined;
  format: InputFormat;
  imageBlanks: ImportBlank[];
  imageBlank: ImportBlank;
  usedImages: Set<string>;
  heldIds: Set<string>;
  visibleGallery: {
    displayName: string;
    id: string;
    saved_usages?: {
      question_key: string;
      grade: number;
      year: number;
      number: number;
      target_label: string | null;
      sub_question_number?: number | null;
      purpose?: 'explanation' | 'alternative';
      image_path: string;
    }[];
    name: string;
    source: string;
    page?: number;
    kind?: string;
    question_number?: number;
    target_label?: string | null;
    period?: string | null;
    answers?: Record<string, number>;
    url: string;
    file: File;
  }[];
  galleryPage: {
    items: {
      displayName: string;
      id: string;
      saved_usages?: {
        question_key: string;
        grade: number;
        year: number;
        number: number;
        target_label: string | null;
        sub_question_number?: number | null;
        purpose?: 'explanation' | 'alternative';
        image_path: string;
      }[];
      name: string;
      source: string;
      page?: number;
      kind?: string;
      question_number?: number;
      target_label?: string | null;
      period?: string | null;
      answers?: Record<string, number>;
      url: string;
      file: File;
    }[];
    page: number;
    totalPages: number;
    total: number;
    from: number;
    to: number;
  };
  csvChanged: boolean;
  pdfChanged: boolean;
  checkpoint: () => void;
  resetAllWorkspace: (saveHistory?: boolean) => void;
  restoreSnapshot: (value: WorkspaceSnapshot) => void;
  resetExtractedImages: () => void;
  fileReadingChanged: (reading: boolean) => void;
  leave: (callback: () => void) => void;
  run: (
    message: string,
    action: () => Promise<void>,
  ) => Promise<boolean | undefined>;
  update: (change: Partial<Candidate>, duringAction?: boolean) => void;
  updateQuestion: (change: Partial<ImportQuestion>) => void;
  updateBlank: (index: number, change: Partial<ImportBlank>) => void;
  select: (index: number) => void;
  tabKey: (event: KeyboardEvent<HTMLButtonElement>, index: number) => void;
  addQuestion: () => void;
  rememberClosedTab: (row: Candidate, registered: boolean) => void;
  reopenClosedTab: () => void;
  closeQuestionTab: (key: string) => void;
  removeQuestion: (key: string) => void;
  changeQuestionDeleted: (
    row: Candidate,
    restore: boolean,
  ) => Promise<boolean | FirstExamQuestion | undefined>;
  toggleHeldImage: (id: string) => void;
  openRecords: (view: 'active' | 'deleted') => Promise<void>;
  reloadFirstExamRecords: () => Promise<void>;
  toggleAltChoice: (choiceNum: number) => void;
  handleSaveFirstExam: () => Promise<void>;
  handleDeleteFirstExam: (id: number) => Promise<void>;
  openNewFirstExam: () => void;
  candidateFromFirstExam: (
    item: FirstExamQuestion,
    origin?: 'record' | 'csv' | 'manual',
  ) => Candidate;
  openFirstExamRecord: (item: FirstExamQuestion) => void;
  openCreateQuestionChoice: () => void;
  openRecord: (record: WorkspaceRecord, report?: AdminReport) => void;
  openFilteredRecords: () => void;
  openSelectedRecords: () => void;
  addRecordsToTabs: (selected: Candidate[]) => void;
  removePurgedRecord: (row: Candidate) => void;
  restoreRecord: (row: Candidate) => Promise<boolean>;
  markReportResolved: (id: number) => Promise<void>;
  openReports: () => Promise<void>;
  selectedReport: AdminReport | undefined;
  reportedRecord: WorkspaceRecord | undefined;
  openFirstExamReport: (
    record: WorkspaceRecord,
    report: AdminReport,
  ) => Promise<void>;
  openHistory: () => Promise<void>;
  restoreHistorySelection: (
    entry: Backup['history'][number],
    keys: string[],
  ) => void;
  loadRevision: (item: WorkspaceHistory) => void;
  readCsvSample: (file: File) => Promise<string>;
  readFileAsText: (file: File) => Promise<string>;
  detectFirstExamCsv: (qFile: File, aFile: File | null) => Promise<boolean>;
  loadCsv: (overrideAnswerFile?: File | null) => Promise<void>;
  prepareCsvExport: (year?: string) => Promise<void>;
  checkGallery: (images: GalleryImage[]) => void;
  extract: (
    overrideProblemPdfs?: File[],
    overrideAnswerFile?: File | null,
  ) => Promise<void>;
  addImages: (
    files: File[],
    destination?: {
      label: string | null;
      subNumber: number | null;
      purpose?: 'explanation' | 'alternative';
    },
  ) => Promise<boolean | undefined>;
  placeImage: (
    id: string,
    target: string | null,
    beforeId?: string,
    purpose?: 'explanation' | 'alternative',
  ) => void;
  addSubQuestion: () => void;
  addBlank: () => void;
  removePart: (label?: string) => void;
  hideImage: (id: string) => void;
  updateFirstExamCandidate: (patch: Partial<FirstExamQuestion>) => void;
  toggleCandidateAltChoice: (choiceNum: number) => void;
  finishSavedTab: (row: Candidate) => void;
  register: () => Promise<void>;
  enterEditor: () => void;
  csvStatus: '選択変更・再読込が必要' | '✓ CSV読込済み' | '未読込';
  pdfStatus: string;
}

export type SecondExamEditorContext = Pick<
  WorkspaceController,
  | 'activeAnswer'
  | 'activeSub'
  | 'addBlank'
  | 'addImages'
  | 'addSubQuestion'
  | 'availableReports'
  | 'busy'
  | 'candidate'
  | 'displayedReport'
  | 'displayedReportContent'
  | 'editingReport'
  | 'focusedTarget'
  | 'format'
  | 'groups'
  | 'imageBlank'
  | 'imageBlanks'
  | 'markReportResolved'
  | 'metadata'
  | 'metadataError'
  | 'numberedGallery'
  | 'openReports'
  | 'placeImage'
  | 'question'
  | 'removePart'
  | 'reportsError'
  | 'saved'
  | 'selectedImage'
  | 'setCrop'
  | 'setEditingReportId'
  | 'setExplanationImageLabel'
  | 'setImagePreview'
  | 'setSubNumber'
  | 'update'
  | 'updateBlank'
  | 'updateQuestion'
>;
