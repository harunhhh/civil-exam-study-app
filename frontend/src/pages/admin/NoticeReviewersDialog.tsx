import { useEffect, useRef, useState } from 'react';
import { Dialog } from '../../components/ui';
import MockExamReviewAssignments from './MockExamReviewAssignments';
import type { ReviewerAssignments } from '../../api/mockExams';
import '../../styles/mock-exam-settings.css';

export default function NoticeReviewersDialog({
  noticeId,
  examId,
  initialData,
  onApply,
  onClose,
  onSaved,
  onDirty,
  onBusy,
}: {
  noticeId?: number;
  examId?: number;
  initialData?: ReviewerAssignments;
  onApply?: (
    assignments: {
      examinee_user_id: number;
      reviewer_user_id: number | null;
    }[],
    mode: 'peer' | 'individual',
  ) => void;
  onClose: () => void;
  onSaved: () => void;
  onDirty: (value: boolean) => void;
  onBusy: (value: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  function close() {
    if (
      busy ||
      (dirty && !window.confirm('採点ペアの未保存の変更を破棄しますか？'))
    )
      return;
    dialog.current?.close();
  }
  return (
    <Dialog
      ref={dialog}
      aria-label="お知らせの採点ペア設定"
      onClose={(e) => {
        if (e.target === e.currentTarget) {
          onDirty(false);
          onBusy(false);
          onClose();
        }
      }}
      onCancel={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          close();
        }
      }}
    >
      <MockExamReviewAssignments
        examId={examId}
        noticeId={noticeId}
        initialData={initialData}
        onApply={(assignments, mode) => {
          onApply?.(assignments, mode);
          dialog.current?.close();
        }}
        onDirty={(value) => {
          setDirty(value);
          onDirty(value);
        }}
        onBusy={(value) => {
          setBusy(value);
          onBusy(value);
        }}
        onSaved={() => {
          onSaved();
          dialog.current?.close();
        }}
        onBack={close}
      />
    </Dialog>
  );
}
