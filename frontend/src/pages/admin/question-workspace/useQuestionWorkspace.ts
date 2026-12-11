import { useEffect, useRef } from 'react';
import {
  getImportClassifications,
  type WorkspaceRecord,
} from '../../../api/importWorkspace';
import { getAdminReports } from '../../../api/reports';
import { OPEN_WORKSPACE_REPORTS_EVENT } from '../../../components/adminReportMonitor';
import { usePreviewAccess } from '../../../components/PreviewAccessContext';
import { useHistoryLeave } from '../../../navigation/usePageRoute';
import {
  filterWorkspaceImages,
  formatForBlank,
  formatForSub,
  imageGalleryPage,
} from '../importWorkspaceDraft';
import {
  reportDisplay,
  reportMatchesRecord,
  reportsForSub,
  reportStage,
  reportTarget,
} from '../reportDisplay';
import { useImportDragScroll } from '../useImportDragScroll';
import { readWorkspaceBackup, saveWorkspaceBackup } from '../workspaceBackup';
import { createWorkspaceActions } from './createWorkspaceActions';
import useEditorState from './useEditorState';
import useFirstExamState from './useFirstExamState';
import useHistoryState from './useHistoryState';
import useImagesState from './useImagesState';
import useImportsState from './useImportsState';
import useRecordsState from './useRecordsState';
import useReportsState from './useReportsState';

import {
  getFirstExamQuestion,
  type FirstExamQuestion,
} from '../../../api/firstExam';
import {
  filterValue,
  firstPeriods,
  getQuestionsByIds,
} from '../../../api/questionSearch';
import { formatEraYear } from '../../../utils/era';
import { messageOf, sameFiles } from './workspaceModel';
import type { WorkspaceController, WorkspaceProps } from './workspaceTypes';
import { formatDate } from '../../../utils/datetime.ts';
export default function useQuestionWorkspace(
  props: WorkspaceProps,
): WorkspaceController {
  const { onHome, onMyPage, onExit } = props;
  const recordsState = useRecordsState();
  const {
    recordQuery,
    recordYear,
    recordGrade,
    recordField,
    recordSubfield,
    recordExplanation,
    recordExamType,
    recordPeriod,
  } = recordsState;
  const reportsState = useReportsState();
  const {
    reports,
    setReports,
    reportRecords,
    editingReportId,
    setEditingReportId,
    selectedReportId,
    setReportStatus,
    setReportsError,
  } = reportsState;
  const historyState = useHistoryState();
  const {
    setBackup,
    recovery,
    setRecovery,
    backupReady,
    setBackupReady,
    setBackupError,
  } = historyState;
  const firstExamState = useFirstExamState();

  const importsState = useImportsState();
  const {
    questionFile,
    answerFile,
    problemPdfs,
    answerPdfs,
    csvReceipt,
    pdfReceipt,
  } = importsState;
  const imagesState = useImagesState();
  const {
    gallery,
    selectedImageId,
    crop,
    imageFilter,
    heldImages,
    imagePage,
    revealImage: revealImageRef,
    hiddenImages,
    imageView,
  } = imagesState;
  const editorState = useEditorState();
  const {
    classificationOpen,
    mode,
    problemTabs,
    data,
    setMetadata,
    setMetadataError,
    current,
    subNumber,
    formats,
    saved,
    working,
    explanationImageLabel,
  } = editorState;

  const { onAdmin, currentUser } = usePreviewAccess();

  const actions = createWorkspaceActions(() => workspace);
  useEffect(() => {
    let cancelled = false;
    getAdminReports()
      .then((rows) => {
        if (!cancelled) setReports(rows);
      })
      .catch((error) => {
        if (!cancelled) setReportsError(messageOf(error));
      });
    return () => {
      cancelled = true;
    };
  }, [setReports, setReportsError]);

  const initialHandled = useRef(false);
  useEffect(() => {
    if (initialHandled.current) return;
    const query = new URLSearchParams(
      props.location
        ? props.location.split('?')[1]
        : typeof window !== 'undefined'
          ? window.location.search
          : '',
    );
    const reportIdStr = query.get('report');
    const questionIdStr = query.get('question');
    const stageStr = query.get('stage') as 'first' | 'second' | null;
    const openReportsFlag = query.get('reports') === 'open';

    if (openReportsFlag) {
      initialHandled.current = true;
      setReportStatus('open');
      void actions.openReports();
      return;
    }

    if (!reportIdStr && !questionIdStr) return;
    initialHandled.current = true;

    const reportId = reportIdStr ? Number(reportIdStr) : null;
    const questionId = questionIdStr ? Number(questionIdStr) : null;

    void (async () => {
      try {
        if (stageStr === 'first' && questionId) {
          const item = await getFirstExamQuestion(questionId);
          actions.openFirstExamRecord(item);
          if (reportId) {
            setEditingReportId(reportId);
          }
        } else if (questionId) {
          const records = await getQuestionsByIds('2', [questionId]);
          if (records.length) {
            const reports = await getAdminReports();
            const report = reportId
              ? reports.find((r) => r.report_id === reportId)
              : undefined;
            actions.openRecord(records[0], report);
          }
        }
      } catch (e) {
        console.error('Failed to auto-open question from query', e);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.location]);

  useEffect(() => {
    function onOpenReportsEvent() {
      setReportStatus('open');
      void actions.openReports();
    }
    window.addEventListener(OPEN_WORKSPACE_REPORTS_EVENT, onOpenReportsEvent);
    return () => {
      window.removeEventListener(
        OPEN_WORKSPACE_REPORTS_EVENT,
        onOpenReportsEvent,
      );
    };
  }, [actions, setReportStatus]);

  // 問題一覧の絞り込みは '' が「ーーー」（選択なし）、ALL が「すべての〇〇」

  const hasRecordFilter = Boolean(
    recordExamType ||
    recordPeriod ||
    recordQuery.trim() ||
    recordGrade ||
    recordYear ||
    recordField ||
    recordSubfield ||
    recordExplanation,
  );
  // 「すべての〇〇」は絞り込まない
  const examTypeFilter = filterValue(recordExamType);
  const periodFilter = filterValue(recordPeriod);
  const gradeFilter = filterValue(recordGrade);
  const yearFilter = filterValue(recordYear);
  const fieldFilter = filterValue(recordField);
  const subfieldFilter = filterValue(recordSubfield);
  const explanationFilter = filterValue(recordExplanation);
  // 1次の区分は、1級は A・B、2級は 前期・後期（級が決まっていないときは両方）
  const recordPeriods = gradeFilter
    ? firstPeriods(gradeFilter)
    : [...firstPeriods('1'), ...firstPeriods('2')];
  const registrationDate = (value?: string | null) =>
    value ? `登録日：${formatDate(value)}` : '登録日不明';
  const matchesRecord = (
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
  ) =>
    examTypeFilter !== 'first' &&
    !periodFilter &&
    (!yearFilter || String(record.year) === yearFilter) &&
    (!gradeFilter || String(record.grade) === gradeFilter) &&
    (!fieldFilter ||
      String(record.field_id ?? 'unclassified') === fieldFilter) &&
    (!subfieldFilter ||
      String(record.subfield_id ?? 'unclassified') === subfieldFilter) &&
    (!explanationFilter ||
      (record.blanks.some((blank) =>
        Boolean(
          blank.explanation?.trim() ||
          blank.images?.some(
            (img) => (img.purpose ?? 'explanation') === 'explanation',
          ),
        ),
      )
        ? 'yes'
        : 'no') === explanationFilter) &&
    `${record.grade}級 ${record.year} ${formatEraYear(record.year)} 問題${record.number} ${record.text}`.includes(
      recordQuery.trim(),
    );

  const matchesFirstExam = (record: FirstExamQuestion) => {
    if (examTypeFilter === 'second') return false;
    if (periodFilter && (record.period ?? '') !== periodFilter) return false;
    if (yearFilter && String(record.year) !== yearFilter) return false;
    if (gradeFilter && String(record.grade) !== gradeFilter) return false;
    if (
      fieldFilter &&
      String(record.field_id ?? 'unclassified') !== fieldFilter
    )
      return false;
    if (
      subfieldFilter &&
      String(record.subfield_id ?? 'unclassified') !== subfieldFilter
    )
      return false;
    if (explanationFilter) {
      const hasExp = Boolean(
        record.explanation?.trim() || record.explanation_images?.length,
      );
      if (explanationFilter === 'yes' && !hasExp) return false;
      if (explanationFilter === 'no' && hasExp) return false;
    }
    if (recordQuery.trim()) {
      const q = recordQuery.trim().toLowerCase();
      const combined =
        `${record.grade}級 ${record.year} ${formatEraYear(record.year)} ${record.period ?? ''} 問題${record.number} ${record.exam_section ?? ''} ${record.text} ${record.choice_1} ${record.choice_2} ${record.choice_3} ${record.choice_4} ${record.explanation ?? ''}`.toLowerCase();
      if (!combined.includes(q)) return false;
    }
    return true;
  };

  useImportDragScroll();

  const selectedIndex =
    data?.candidates[current] && !data.candidates[current].deleted
      ? current
      : (data?.candidates.findIndex((row) => !row.deleted) ?? -1);
  const candidate = data?.candidates[selectedIndex];
  const question = candidate?.question;
  const editingReport = reports.find(
    (row) =>
      row.report_id === editingReportId &&
      row.question_id === candidate?.expected_id &&
      reportStage(row) === (candidate?.first_exam ? 'first' : 'second'),
  );
  const focusedTarget =
    editingReport && question
      ? reportTarget(editingReport.content, question)
      : null;
  const registered = Boolean(candidate && saved.includes(candidate.key));
  const pending =
    Boolean(data?.candidates.some((item) => !saved.includes(item.key))) ||
    gallery.length > 0;
  const numberedGallery = gallery.map((image, index) => ({
    ...image,
    displayName: image.displayName ?? `画像${index + 1}`,
  }));
  const selectedImage = numberedGallery.find(
    (image) => image.id === selectedImageId,
  );
  const allGroups: (number | null)[] = question
    ? [
        ...new Set([
          ...((candidate?.base_images?.problem ?? []).some(
            (image) => image.sub_question_number == null,
          ) ||
          candidate?.attachments.some(
            (item) =>
              item.target_label === null && item.sub_question_number == null,
          )
            ? [null]
            : []),
          ...(question.sub_questions ?? []).map((sub) => sub.number),
          ...question.blanks.map((blank) => blank.sub_question_number ?? null),
        ]),
      ].sort((a, b) => (a ?? 0) - (b ?? 0))
    : [];
  const groups = focusedTarget
    ? allGroups.filter((number) => number === focusedTarget.subNumber)
    : allGroups;
  const activeSub = groups.includes(subNumber)
    ? subNumber
    : (groups[0] ?? null);
  const availableReports =
    question && candidate
      ? reportsForSub(
          reports,
          candidate.expected_id,
          question,
          activeSub,
          candidate.first_exam ? 'first' : 'second',
        )
      : [];
  const displayedReport = editingReport ?? availableReports[0];
  const displayedReportContent = displayedReport
    ? reportDisplay(displayedReport.content)
    : null;
  const activeAnswer =
    question?.blanks.find(
      (blank) =>
        blank.label === explanationImageLabel &&
        (blank.sub_question_number ?? null) === activeSub,
    ) ??
    question?.blanks.find(
      (blank) => (blank.sub_question_number ?? null) === activeSub,
    );
  const format =
    question && activeAnswer
      ? formatForBlank(question, activeAnswer)
      : question
        ? formatForSub(question, activeSub)
        : 'short_answer';
  const imageBlanks =
    question?.blanks.filter(
      (blank) => (blank.sub_question_number ?? null) === activeSub,
    ) ?? [];
  const imageBlank =
    imageBlanks.find((blank) => blank.label === explanationImageLabel) ??
    imageBlanks[0];
  const usedImages = new Set([
    ...(data?.candidates.flatMap((row) =>
      row.attachments.map((item) => item.galleryId),
    ) ?? []),
    ...gallery
      .filter((image) => image.saved_usages?.length)
      .map((image) => image.id),
  ]);
  const heldIds = new Set(heldImages);
  const visibleGallery = filterWorkspaceImages(
    numberedGallery,
    hiddenImages,
    imageView,
    imageFilter,
    usedImages,
    heldIds,
  );
  const galleryPage = imageGalleryPage(visibleGallery, imagePage);
  useEffect(() => {
    if (!revealImageRef.current || crop) return;
    const element = document.getElementById(
      `gallery-image-${revealImageRef.current}`,
    );
    if (!element) return;
    element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    element.querySelector('button')?.focus({ preventScroll: true });
    revealImageRef.current = null;
  }, [galleryPage.items, crop, revealImageRef]);
  const csvChanged = Boolean(
    csvReceipt &&
    (csvReceipt.question !== questionFile || csvReceipt.answer !== answerFile),
  );
  const pdfChanged = Boolean(
    pdfReceipt &&
    (!sameFiles(problemPdfs, pdfReceipt.problem) ||
      !sameFiles(answerPdfs, pdfReceipt.answer)),
  );

  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    readWorkspaceBackup(currentUser.id)
      .then((result) => {
        if (active) {
          setRecovery(result ?? null);
          setBackup(result ?? null);
        }
      })
      .catch(() => {
        if (active)
          setBackupError(
            '下書きを読み込めませんでした。ブラウザの保存設定を確認してください。',
          );
      })
      .finally(() => {
        if (active) setBackupReady(true);
      });
    return () => {
      active = false;
    };
  }, [currentUser, setBackup, setBackupError, setBackupReady, setRecovery]);
  useEffect(() => {
    if (!currentUser || !backupReady || recovery || !data) return;
    const timer = window.setTimeout(() => {
      void saveWorkspaceBackup(currentUser.id, {
        data,
        current,
        subNumber,
        formats,
        gallery,
        heldImages,
        hiddenImages,
        questionFile,
        answerFile,
        problemPdfs,
        answerPdfs,
        mode,
      })
        .then((result) => {
          setBackup(result);
          setBackupError('');
        })
        .catch(() =>
          setBackupError(
            '下書きの自動保存に失敗しました。ブラウザの空き容量を確認し、CSV出力で内容を保管してください。',
          ),
        );
    }, 700);
    return () => window.clearTimeout(timer);
  }, [
    currentUser,
    backupReady,
    recovery,
    data,
    current,
    subNumber,
    formats,
    gallery,
    heldImages,
    hiddenImages,
    questionFile,
    answerFile,
    problemPdfs,
    answerPdfs,
    mode,
    setBackup,
    setBackupError,
  ]);

  useEffect(() => {
    const tabs = problemTabs.current;
    if (!tabs) return;
    const updateHeight = () =>
      tabs
        .closest<HTMLElement>('.import-editor-shell')
        ?.style.setProperty(
          '--import-tabs-height',
          `${tabs.getBoundingClientRect().height}px`,
        );
    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(tabs);
    return () => observer.disconnect();
  }, [classificationOpen, data?.candidates.length, problemTabs]);

  useEffect(() => {
    if (classificationOpen) return;
    let active = true;
    getImportClassifications()
      .then((result) => {
        if (active) {
          setMetadata(result);
          setMetadataError('');
        }
      })
      .catch((error) => {
        if (active) setMetadataError(messageOf(error));
      });
    return () => {
      active = false;
    };
  }, [classificationOpen, setMetadata, setMetadataError]);
  useEffect(() => {
    document
      .getElementById(`import-tab-${selectedIndex}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selectedIndex, data?.candidates.length, classificationOpen]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (pending || working.current) event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [pending, working]);
  useHistoryLeave(actions.leave);

  const selectedReport = reports.find(
    (row) => row.report_id === selectedReportId,
  );
  const reportedRecord = reportRecords.find(
    (row) => selectedReport && reportMatchesRecord(selectedReport, row),
  );

  const csvStatus = csvReceipt
    ? csvChanged
      ? '選択変更・再読込が必要'
      : '✓ CSV読込済み'
    : '未読込';
  const pdfStatus = pdfReceipt
    ? pdfChanged
      ? '選択変更・再抽出が必要'
      : `✓ 抽出済み ${pdfReceipt.count}枚`
    : '未抽出';

  const workspace: WorkspaceController = {
    ...recordsState,
    ...reportsState,
    ...historyState,
    ...firstExamState,
    ...importsState,
    ...imagesState,
    ...editorState,
    ...actions,
    onHome,
    onMyPage,
    onExit,
    onAdmin,
    currentUser,
    hasRecordFilter,
    examTypeFilter,
    periodFilter,
    gradeFilter,
    yearFilter,
    fieldFilter,
    subfieldFilter,
    explanationFilter,
    recordPeriods,
    registrationDate,
    matchesRecord,
    matchesFirstExam,
    selectedIndex,
    candidate,
    question,
    editingReport,
    focusedTarget,
    registered,
    pending,
    numberedGallery,
    selectedImage,
    allGroups,
    groups,
    activeSub,
    availableReports,
    displayedReport,
    displayedReportContent,
    activeAnswer,
    format,
    imageBlanks,
    imageBlank,
    usedImages,
    heldIds,
    visibleGallery,
    galleryPage,
    csvChanged,
    pdfChanged,
    selectedReport,
    reportedRecord,
    csvStatus,
    pdfStatus,
  };
  return workspace;
}
