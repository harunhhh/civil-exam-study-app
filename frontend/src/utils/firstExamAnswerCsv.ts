/**
 * 一次試験（四肢択一）の解答CSVを柔軟にパースするユーティリティ。
 * 様々なフォーマット（ヘッダーあり/なし、カンマ/タブ区切り、1行1答形式など）に対応する。
 */

export interface ParsedFirstExamAnswer {
  questionNumber: number;
  correctChoice: 1 | 2 | 3 | 4;
  explanation?: string;
}

export function parseFirstExamAnswerCsv(text: string): ParsedFirstExamAnswer[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/^\uFEFF/, ''))
    .filter((l) => l.length > 0);

  if (lines.length === 0) return [];

  // 区切り文字の検出（タブ区切りかカンマ区切りか）
  const firstLine = lines[0];
  const delim =
    firstLine.includes('\t') && !firstLine.includes(',') ? '\t' : ',';

  // 1行をセルに分ける。"…" の中の区切り文字と "" は文字として扱う（解説に読点・カンマが入るため）
  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          quoted = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === delim) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  // ヘッダー行の判定
  const headerParts = splitRow(firstLine).map((h) => h.toLowerCase());

  const numColCandidates = [
    '問題番号',
    '問題',
    '番号',
    'no',
    'no.',
    'number',
    'q_num',
    'q',
  ];
  const ansColCandidates = [
    '正解番号',
    '正解',
    '正答',
    '解答',
    '答え',
    'correct_choice',
    'correct_answer', // CSV作成のプロンプト（first-exam-prompt.md）が出力する答えCSVの列名
    'answer',
    'choice',
  ];
  const expColCandidates = ['解説', 'explanation', 'memo'];

  const numIdx = headerParts.findIndex((h) => numColCandidates.includes(h));
  const ansIdx = headerParts.findIndex((h) => ansColCandidates.includes(h));
  const expIdx = headerParts.findIndex((h) => expColCandidates.includes(h));

  const results: ParsedFirstExamAnswer[] = [];

  // 1. ヘッダーが特定できた場合
  if (numIdx !== -1 && ansIdx !== -1) {
    for (let i = 1; i < lines.length; i++) {
      const parts = splitRow(lines[i]);
      const qNum = parseInt(parts[numIdx] ?? '', 10);
      const choice = parseInt(parts[ansIdx] ?? '', 10);
      if (!Number.isNaN(qNum) && choice >= 1 && choice <= 4) {
        results.push({
          questionNumber: qNum,
          correctChoice: choice as 1 | 2 | 3 | 4,
          explanation:
            expIdx !== -1 && parts[expIdx] ? parts[expIdx] : undefined,
        });
      }
    }
    return results;
  }

  // ヘッダーはあるが、番号か正答の列が見つからない。下の「ヘッダーなし」の読み方に進むと、
  // 級・年度などの別の列を正答として読んでしまうので、何も読まずに返す（呼び出し側でエラーにする）。
  if (numIdx !== -1 || ansIdx !== -1) return results;

  // 2. ヘッダーなし 2列以上形式（1列目: 問題番号, 2列目: 正解番号[, 3列目: 解説]）
  let has2Cols = true;
  for (let i = 0; i < Math.min(5, lines.length); i++) {
    const parts = splitRow(lines[i]);
    if (parts.length < 2) {
      has2Cols = false;
      break;
    }
  }

  if (has2Cols) {
    for (const line of lines) {
      const parts = splitRow(line);
      const qNum = parseInt(parts[0] ?? '', 10);
      const choice = parseInt(parts[1] ?? '', 10);
      if (!Number.isNaN(qNum) && choice >= 1 && choice <= 4) {
        const exp = parts.length >= 3 && parts[2] ? parts[2] : undefined;
        results.push({
          questionNumber: qNum,
          correctChoice: choice as 1 | 2 | 3 | 4,
          explanation: exp,
        });
      }
    }
    if (results.length > 0) return results;
  }

  // 3. 1行1問形式（各行に 1〜4 の数字、または "No.1: 3" / "1: 3" 形式）
  let autoQNum = 1;
  for (const line of lines) {
    const m = line.match(/^(?:(?:No\.?|問)\s*(\d+)[\s:：、,]+)?\s*([1-4])\b/i);
    if (m) {
      const qNum = m[1] ? parseInt(m[1], 10) : autoQNum;
      const choice = parseInt(m[2], 10) as 1 | 2 | 3 | 4;
      results.push({
        questionNumber: qNum,
        correctChoice: choice,
      });
      autoQNum = qNum + 1;
    }
  }

  return results;
}
