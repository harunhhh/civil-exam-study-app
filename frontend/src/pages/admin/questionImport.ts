export type BlankDraft = {
  label: string;
  answer: string;
  alternatives: string;
  choices: string;
  explanation: string;
};
export type QuestionDraft = {
  grade: string;
  year: string;
  number: string;
  field: string;
  text: string;
  blanks: BlankDraft[];
};
export const emptyBlank = (): BlankDraft => ({
  label: 'イ',
  answer: '',
  alternatives: '',
  choices: '',
  explanation: '',
});
export const emptyQuestion = (): QuestionDraft => ({
  grade: '2',
  year: '',
  number: '1',
  field: '',
  text: '',
  blanks: [emptyBlank()],
});
// quoted cells, escaped quotes and multiline text are supported. CSV stays on the device.
export function parseCsv(source: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  let closed = false;
  const text = source.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else cell += char;
      continue;
    }
    if (char === '"') {
      if (cell || closed) throw new Error('CSVの引用符の位置が不正です。');
      quoted = true;
    } else if (char === ',' || char === '\n' || char === '\r') {
      row.push(cell);
      cell = '';
      closed = false;
      if (char !== ',') {
        if (char === '\r' && text[i + 1] === '\n') i++;
        if (row.some((value) => value.trim())) rows.push(row);
        row = [];
      }
    } else {
      if (closed) throw new Error('CSVの引用符の後に不要な文字があります。');
      cell += char;
    }
  }
  if (quoted) throw new Error('CSVの引用符が閉じていません。');
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  return rows;
}
export function importQuestions(source: string): {
  questions: QuestionDraft[];
  warnings: string[];
} {
  const rows = parseCsv(source);
  if (rows.length < 2) throw new Error('ヘッダーと問題の行が必要です。');
  const headers = rows[0].map((value) => value.trim());
  const required = [
    'grade',
    'year',
    'number',
    'text',
    'label',
    'correct_answer',
  ];
  if (required.some((key) => !headers.includes(key)))
    throw new Error(`必要な列：${required.join(', ')}`);
  if (new Set(headers).size !== headers.length)
    throw new Error('CSVの列名が重複しています。');
  const questions: QuestionDraft[] = [];
  const warnings: string[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    if (cells.length !== headers.length)
      throw new Error(`${i + 1}行目の列数が一致しません。`);
    const get = (key: string) => cells[headers.indexOf(key)] ?? '';
    const list = (key: string) => {
      const value = get(key).trim();
      if (!value || value === 'null') return '';
      try {
        const parsed: unknown = JSON.parse(value);
        if (
          !Array.isArray(parsed) ||
          !parsed.every((item) => typeof item === 'string')
        )
          throw new Error();
        return parsed.join('\n');
      } catch {
        throw new Error(
          `${i + 1}行目の${key}は文字列のJSON配列にしてください。`,
        );
      }
    };
    const draft: QuestionDraft = {
      grade: get('grade').trim(),
      year: get('year').trim(),
      number: get('number').trim(),
      field: '',
      text: get('text'),
      blanks: [],
    };
    const existing = questions.find(
      (q) =>
        q.grade === draft.grade &&
        q.year === draft.year &&
        q.number === draft.number &&
        q.field === draft.field,
    );
    const blank: BlankDraft = {
      label: get('label').trim(),
      answer: get('correct_answer'),
      alternatives: list('alt_answers'),
      choices: list('choices'),
      explanation: get('explanation'),
    };
    if (existing && existing.text !== draft.text)
      throw new Error(`${i + 1}行目：同じ問題で問題文が異なります。`);
    if (existing?.blanks.some((b) => b.label === blank.label))
      throw new Error(`${i + 1}行目：空欄記号が重複しています。`);
    if (!blank.answer.trim()) warnings.push(`${i + 1}行目：正答は未登録です。`);
    if (existing) existing.blanks.push(blank);
    else {
      draft.blanks.push(blank);
      questions.push(draft);
    }
  }
  questions.forEach((question, index) => {
    question.number = String(index + 1);
  });
  return { questions, warnings };
}
export function validateQuestion(
  q: QuestionDraft,
  structure?: { questionType?: string; subQuestions?: { text: string }[] },
): string[] {
  const errors: string[] = [];
  if (!['1', '2'].includes(q.grade))
    errors.push('級は1級か2級を選んでください。');
  if (!/^\d{4}$/.test(q.year) || Number(q.year) < 2008)
    errors.push('年度は2008年以降の西暦4桁で入力してください。');
  if (!/^\d+$/.test(q.number) || Number(q.number) < 1)
    errors.push('問題番号は1以上の整数で入力してください。');
  if (!q.field.trim()) errors.push('分野を入力してください。');
  if (!q.text.trim()) errors.push('問題文を入力してください。');
  const text = [
    q.text,
    ...(structure?.subQuestions?.map((sub) => sub.text) ?? []),
  ].join('\n');
  const needsMarkers = !['short_answer', 'experience'].includes(
    structure?.questionType ?? 'fill_in',
  );
  const tokens = [...text.matchAll(/\{\{([^}]+)\}\}/g)].map(
    (match) => match[1],
  );
  if (!q.blanks.length) errors.push('空欄を1つ以上追加してください。');
  if (new Set(q.blanks.map((b) => b.label.trim())).size !== q.blanks.length)
    errors.push('空欄記号が重複しています。');
  for (const b of q.blanks) {
    if (!b.label.trim() || /[{}\s]/.test(b.label))
      errors.push('空欄記号は空白や波括弧を含めず入力してください。');
    if (needsMarkers && !tokens.includes(b.label))
      errors.push(`問題文に{{${b.label}}}を入れてください。`);

    const choices = b.choices
      .split('\n')
      .map((v) => v.trim())
      .filter(Boolean);
    if (choices.length && b.answer.trim() && !choices.includes(b.answer.trim()))
      errors.push(`空欄${b.label}の選択肢に正答を含めてください。`);
  }
  if (tokens.some((label) => !q.blanks.some((b) => b.label === label)))
    errors.push('問題文の空欄記号に対応する解答欄を追加してください。');
  return [...new Set(errors)];
}
