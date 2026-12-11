import { api } from './client';

export type FirstExamQuestion = {
  id: number;
  grade: 1 | 2;
  year: number;
  period: string | null;
  number: number;
  exam_section: string | null;
  field_id: number | null;
  subfield_id: number | null;
  text: string;
  choice_1: string;
  choice_2: string;
  choice_3: string;
  choice_4: string;
  correct_choice: 1 | 2 | 3 | 4;
  alt_choices: string | null;
  explanation: string | null;
  image_file: string | null;
  image_files?: string[];
  choice_images?: Record<string, string[]>;
  explanation_images?: string[];
  created_at?: string;
  updated_at?: string;
  deleted_at?: string | null;
};

export type FirstExamQuestionInput = Omit<
  FirstExamQuestion,
  'id' | 'created_at' | 'updated_at' | 'deleted_at'
>;

export type FirstExamQuestionListResponse = {
  items: FirstExamQuestion[];
  total: number;
};

export type FirstExamCsvPreviewItem = {
  row_number: number;
  grade: number;
  year: number;
  period: string | null;
  number: number;
  exam_section: string | null;
  field_name: string | null;
  subfield_name: string | null;
  text: string;
  choice_1: string;
  choice_2: string;
  choice_3: string;
  choice_4: string;
  correct_choice: number;
  alt_choices: string | null;
  explanation: string | null;
  image_file: string | null;
  is_valid: boolean;
  errors: string[];
};

export type FirstExamCsvPreviewResponse = {
  total_rows: number;
  valid_rows: number;
  invalid_rows: number;
  items: FirstExamCsvPreviewItem[];
  errors: string[];
};

export type FirstExamCsvImportResponse = {
  imported_count: number;
  updated_count: number;
  total_count: number;
  errors: string[];
};

export async function listFirstExamQuestions(params?: {
  grade?: number;
  year?: number;
  search?: string;
  deleted?: boolean;
  page?: number;
  per_page?: number;
}): Promise<FirstExamQuestionListResponse> {
  const searchParams = new URLSearchParams();
  if (params?.grade != null) searchParams.set('grade', String(params.grade));
  if (params?.year != null) searchParams.set('year', String(params.year));
  if (params?.search) searchParams.set('search', params.search);
  if (params?.page != null) searchParams.set('page', String(params.page));
  if (params?.per_page != null)
    searchParams.set('per_page', String(params.per_page));

  if (params?.deleted != null)
    searchParams.set('deleted', String(params.deleted));
  const query = searchParams.toString();
  return api<FirstExamQuestionListResponse>(
    `/admin/first-exam-questions${query ? `?${query}` : ''}`,
  );
}

export async function fetchAllFirstExamQuestions(
  deleted = false,
): Promise<FirstExamQuestion[]> {
  const all: FirstExamQuestion[] = [];
  for (let page = 1; ; page++) {
    const res = await listFirstExamQuestions({ page, per_page: 200, deleted });
    all.push(...res.items);
    if (all.length >= res.total || res.items.length === 0) break;
  }
  return all;
}

export async function getFirstExamQuestion(
  id: number,
): Promise<FirstExamQuestion> {
  return api<FirstExamQuestion>(`/admin/first-exam-questions/${id}`);
}

export async function createFirstExamQuestion(
  payload: FirstExamQuestionInput,
): Promise<FirstExamQuestion> {
  return api<FirstExamQuestion>('/admin/first-exam-questions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateFirstExamQuestion(
  id: number,
  payload: FirstExamQuestionInput,
  expectedUpdatedAt?: string,
): Promise<FirstExamQuestion> {
  if (!expectedUpdatedAt)
    throw new Error(
      '編集元の更新日時を確認できません。一覧を読み直し、問題を開き直してください。',
    );
  return api<FirstExamQuestion>(`/admin/first-exam-questions/${id}`, {
    method: 'PUT',
    body: JSON.stringify({
      ...payload,
      expected_updated_at: expectedUpdatedAt,
    }),
  });
}

export async function deleteFirstExamQuestion(
  id: number,
): Promise<{ ok: boolean; deleted_id: number }> {
  return api<{ ok: boolean; deleted_id: number }>(
    `/admin/first-exam-questions/${id}`,
    {
      method: 'DELETE',
    },
  );
}

export async function restoreFirstExamQuestion(
  id: number,
): Promise<FirstExamQuestion> {
  return api<FirstExamQuestion>(`/admin/first-exam-questions/${id}/restore`, {
    method: 'POST',
  });
}

export async function previewFirstExamCsv(
  file: File,
  answerFile?: File | null,
): Promise<FirstExamCsvPreviewResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (answerFile) {
    formData.append('answer_file', answerFile);
  }
  return api<FirstExamCsvPreviewResponse>(
    '/admin/first-exam-questions/csv-preview',
    {
      method: 'POST',
      body: formData,
    },
  );
}

export async function uploadFirstExamImage(
  file: File,
): Promise<{ image_path: string }> {
  const formData = new FormData();
  formData.append('file', file);
  return api<{ image_path: string }>(
    '/admin/first-exam-questions/upload-image',
    {
      method: 'POST',
      body: formData,
    },
  );
}
