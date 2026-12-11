import { useRef, useState } from 'react';
import { type WorkspaceRecord } from '../../../api/importWorkspace';
import { type AdminReport } from '../../../api/reports';
export default function useReportsState() {
  const reportsDialog = useRef<HTMLDialogElement>(null);
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [reportRecords, setReportRecords] = useState<WorkspaceRecord[]>([]);
  const [editingReportId, setEditingReportId] = useState<number | null>(null);
  const [selectedReportId, setSelectedReportId] = useState<number | null>(null);
  const [reportStatus, setReportStatus] = useState('open');
  const [reportsError, setReportsError] = useState('');
  const [reportExamType, setReportExamType] = useState<'' | 'first' | 'second'>(
    '',
  );
  return {
    reportsDialog,
    reports,
    setReports,
    reportRecords,
    setReportRecords,
    editingReportId,
    setEditingReportId,
    selectedReportId,
    setSelectedReportId,
    reportStatus,
    setReportStatus,
    reportsError,
    setReportsError,
    reportExamType,
    setReportExamType,
  };
}
