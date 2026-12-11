import { useRef, useState } from 'react';
import {
  type Candidate,
  type GalleryImage,
  type WorkspaceHistory,
} from '../../../api/importWorkspace';
import { type Backup } from '../workspaceBackup';
export default function useHistoryState() {
  const [historyPreview, setHistoryPreview] = useState<Candidate | null>(null);
  const [historyPreviewId, setHistoryPreviewId] = useState('');
  const [historyGallery, setHistoryGallery] = useState<GalleryImage[]>([]);
  const [historyError, setHistoryError] = useState('');
  const [revisionPage, setRevisionPage] = useState(0);
  const historyDialog = useRef<HTMLDialogElement>(null);
  const [history, setHistory] = useState<WorkspaceHistory[]>([]);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [recovery, setRecovery] = useState<Backup | null>(null);
  const [backupReady, setBackupReady] = useState(false);
  const [backupError, setBackupError] = useState('');
  return {
    historyPreview,
    setHistoryPreview,
    historyPreviewId,
    setHistoryPreviewId,
    historyGallery,
    setHistoryGallery,
    historyError,
    setHistoryError,
    revisionPage,
    setRevisionPage,
    historyDialog,
    history,
    setHistory,
    backup,
    setBackup,
    recovery,
    setRecovery,
    backupReady,
    setBackupReady,
    backupError,
    setBackupError,
  };
}
