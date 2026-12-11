import { useRef, useState } from 'react';
import { type FirstExamQuestion } from '../../../api/firstExam';
import { type WorkspaceRecord } from '../../../api/importWorkspace';
export default function useRecordsState() {
  const recordsDialog = useRef<HTMLDialogElement>(null);
  const [recordView, setRecordView] = useState<'active' | 'deleted'>('active');
  const [records, setRecords] = useState<WorkspaceRecord[]>([]);
  const [recordQuery, setRecordQuery] = useState('');
  const [recordYear, setRecordYear] = useState('');
  const [recordGrade, setRecordGrade] = useState('');
  const [recordBulkError, setRecordBulkError] = useState('');
  const [selectedRecords, setSelectedRecords] = useState<string[]>([]);
  const [recordField, setRecordField] = useState('');
  const [recordSubfield, setRecordSubfield] = useState('');
  const [recordExplanation, setRecordExplanation] = useState('');
  const [recordExamType, setRecordExamType] = useState('');
  const [recordPeriod, setRecordPeriod] = useState('');
  const [firstExamRecords, setFirstExamRecords] = useState<FirstExamQuestion[]>(
    [],
  );
  const [firstExamPreview, setFirstExamPreview] =
    useState<FirstExamQuestion | null>(null);
  return {
    recordsDialog,
    recordView,
    setRecordView,
    records,
    setRecords,
    recordQuery,
    setRecordQuery,
    recordYear,
    setRecordYear,
    recordGrade,
    setRecordGrade,
    recordBulkError,
    setRecordBulkError,
    selectedRecords,
    setSelectedRecords,
    recordField,
    setRecordField,
    recordSubfield,
    setRecordSubfield,
    recordExplanation,
    setRecordExplanation,
    recordExamType,
    setRecordExamType,
    recordPeriod,
    setRecordPeriod,
    firstExamRecords,
    setFirstExamRecords,
    firstExamPreview,
    setFirstExamPreview,
  };
}
