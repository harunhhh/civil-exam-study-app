import { useRef, useState } from 'react';
import { type CsvExport } from '../../../api/importWorkspace';
import { type CsvReceipt, type PdfReceipt } from './workspaceModel';
export default function useImportsState() {
  const importDialog = useRef<HTMLDialogElement>(null);
  const exportDialog = useRef<HTMLDialogElement>(null);
  const [exportYear, setExportYear] = useState('');
  const [csvExport, setCsvExport] = useState<CsvExport | null>(null);
  const [filesReading, setFilesReading] = useState(0);
  const [importExamStage, setImportExamStage] = useState<'first' | 'second'>(
    'first',
  );
  const [firstProblemPdfs, setFirstProblemPdfs] = useState<File[]>([]);
  const [firstAnswerFile, setFirstAnswerFile] = useState<File | null>(null);
  const [questionFile, setQuestionFile] = useState<File | null>(null);
  const [answerFile, setAnswerFile] = useState<File | null>(null);
  const [problemPdfs, setProblemPdfs] = useState<File[]>([]);
  const [answerPdfs, setAnswerPdfs] = useState<File[]>([]);
  const [csvReceipt, setCsvReceipt] = useState<CsvReceipt | null>(null);
  const [pdfReceipt, setPdfReceipt] = useState<PdfReceipt | null>(null);
  return {
    importDialog,
    exportDialog,
    exportYear,
    setExportYear,
    csvExport,
    setCsvExport,
    filesReading,
    setFilesReading,
    importExamStage,
    setImportExamStage,
    firstProblemPdfs,
    setFirstProblemPdfs,
    firstAnswerFile,
    setFirstAnswerFile,
    questionFile,
    setQuestionFile,
    answerFile,
    setAnswerFile,
    problemPdfs,
    setProblemPdfs,
    answerPdfs,
    setAnswerPdfs,
    csvReceipt,
    setCsvReceipt,
    pdfReceipt,
    setPdfReceipt,
  };
}
