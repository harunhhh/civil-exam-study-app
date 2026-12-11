type ReportIdentity = {
  question_id: number;
  exam_type?: 'first' | 'second';
  first_exam_question_id?: number | null;
  content: string;
};

export function reportStage(report: ReportIdentity): 'first' | 'second' {
  return (
    report.exam_type ??
    (report.first_exam_question_id != null ||
    report.content.includes('[1次試験]')
      ? 'first'
      : 'second')
  );
}

export function reportMatchesRecord(
  report: ReportIdentity,
  record: { question_id: number; exam_type?: 'first' | 'second' },
) {
  return (
    report.question_id === record.question_id &&
    reportStage(report) === (record.exam_type ?? 'second')
  );
}

export function reportDisplay(body: string) {
  let detail = body;
  const blank = detail.match(/^\[空欄 ([^\]\r\n]+)\]\s*/);
  if (blank) detail = detail.slice(blank[0].length);
  const categories = detail.match(/^\[報告項目：([^\]\r\n]+)\]\r?\n?/);
  if (categories) detail = detail.slice(categories[0].length);
  return {
    target: blank ? `空欄（${blank[1]}）` : '問題全体',
    categories: categories?.[1] ?? '項目指定なし',
    detail,
  };
}

// Older reports can have no answer marker; never guess their target.
export function reportTarget(
  body: string,
  question: import('../../api/importWorkspace').ImportQuestion,
) {
  const label = body.match(/^\[空欄 ([^\]\r\n]+)\]/)?.[1];
  const blank = question.blanks.find((item) => item.label === label);
  return blank
    ? { label: blank.label, subNumber: blank.sub_question_number ?? null }
    : null;
}

export function reportTargetTitle(
  body: string,
  question: import('../../api/importWorkspace').ImportQuestion,
) {
  const target = reportTarget(body, question);
  return target
    ? `${target.subNumber === null ? '共通' : `小問${target.subNumber}`}（${target.label}）`
    : '対象小問の指定なし';
}

// This copy is for display only. Saving always uses the complete original candidate.
export function reportPreviewCandidate(
  candidate: import('../../api/importWorkspace').Candidate,
  body: string,
) {
  const target = reportTarget(body, candidate.question);
  if (!target) return candidate;
  return {
    ...candidate,
    question: {
      ...candidate.question,
      sub_questions: candidate.question.sub_questions?.filter(
        (sub) => sub.number === target.subNumber,
      ),
      blanks: candidate.question.blanks.filter(
        (blank) => (blank.sub_question_number ?? null) === target.subNumber,
      ),
    },
  };
}

export function reportsForSub<T extends ReportIdentity & { status: string }>(
  reports: T[],
  questionId: number | null,
  question: import('../../api/importWorkspace').ImportQuestion,
  subNumber: number | null,
  examType: 'first' | 'second' = 'second',
) {
  return reports.filter((report) => {
    if (
      report.question_id !== questionId ||
      reportStage(report) !== examType ||
      report.status !== 'open'
    )
      return false;
    const target = reportTarget(report.content, question);
    return !target || target.subNumber === subNumber;
  });
}
