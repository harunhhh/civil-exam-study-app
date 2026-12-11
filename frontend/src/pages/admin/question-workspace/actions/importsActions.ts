import {
  exportWorkspaceCsv,
  extractPdfImages,
  previewCsvPair,
  type GalleryImage,
  type ImportPreview,
} from '../../../../api/importWorkspace';
import { parseFirstExamAnswerCsv } from '../../../../utils/firstExamAnswerCsv';
import { firstExamImagePaths } from '../../firstExamImages';
import {
  appendCsvCandidates,
  summarizeCsvMismatch,
} from '../../importWorkspaceDraft';
import { csvExportRows } from '../../importWorkspaceExport';
import { exportFirstExamCsv } from '../../firstExamCsvExport';

import {
  previewFirstExamCsv,
  type FirstExamQuestion,
} from '../../../../api/firstExam';
import {
  MAX_GALLERY_BYTES,
  MAX_GALLERY_IMAGES,
  messageOf,
} from '../workspaceModel';
import type { WorkspaceController } from '../workspaceTypes';

export async function readCsvSample(
  _workspace: WorkspaceController,
  file: File,
): Promise<string> {
  const slice = file.slice(0, 8192);
  const buf = await slice.arrayBuffer();
  for (const enc of ['utf-8', 'shift_jis'] as const) {
    try {
      return new TextDecoder(enc, { fatal: true }).decode(buf);
    } catch {
      continue;
    }
  }
  return new TextDecoder().decode(buf);
}

export async function readFileAsText(
  _workspace: WorkspaceController,
  file: File,
): Promise<string> {
  const buf = await file.arrayBuffer();
  for (const enc of ['utf-8', 'shift_jis'] as const) {
    try {
      return new TextDecoder(enc, { fatal: true }).decode(buf);
    } catch {
      continue;
    }
  }
  return new TextDecoder().decode(buf);
}

export async function detectFirstExamCsv(
  workspace: WorkspaceController,
  qFile: File,
  aFile: File | null,
): Promise<boolean> {
  const { readCsvSample } = workspace;

  const qSample = await readCsvSample(qFile);
  const qFirstLine = (qSample.split(/\r?\n/)[0] ?? '').replace(/^\uFEFF/, '');
  const qHeaders = qFirstLine
    .split(',')
    .map((h) => h.trim().replace(/^"|"$/g, ''));
  if (qHeaders.includes('choice_1') || qHeaders.includes('correct_choice')) {
    return true;
  }
  if (qSample.includes(',四肢択一,') || qSample.includes('"四肢択一"')) {
    return true;
  }
  if (aFile) {
    const aSample = await readCsvSample(aFile);
    const aFirstLine = (aSample.split(/\r?\n/)[0] ?? '').replace(/^\uFEFF/, '');
    const aHeaders = aFirstLine
      .split(',')
      .map((h) => h.trim().replace(/^"|"$/g, ''));
    if (aHeaders.includes('correct_choice')) {
      return true;
    }
  }
  return false;
}

export async function loadCsv(
  workspace: WorkspaceController,
  overrideAnswerFile?: File | null,
) {
  const {
    answerFile,
    candidateFromFirstExam,
    checkpoint,
    data,
    detectFirstExamCsv,
    firstExamRecords,
    metadata,
    questionFile,
    readFileAsText,
    run,
    setCsvErrorDetails,
    setCsvReceipt,
    setCurrent,
    setData,
    setMetadata,
    setMetadataError,
    setNotice,
    setSubNumber,
  } = workspace;

  const targetAnswerFile =
    overrideAnswerFile !== undefined ? overrideAnswerFile : answerFile;
  if (!questionFile && !targetAnswerFile) return;
  checkpoint();
  await run('CSVを照合しています…', async () => {
    setCsvErrorDetails('');

    // A. 答えCSVのみ指定されている場合（または既存問題タブへの答えCSV反映）
    const currentCandidates = data?.candidates ?? [];
    const hasFirstExamCandidates = currentCandidates.some((c) =>
      Boolean(c.first_exam),
    );

    if (!questionFile && targetAnswerFile) {
      if (!hasFirstExamCandidates && currentCandidates.length === 0) {
        throw new Error(
          '問題タブがまだ作成されていません。先に「PDFから画像を取り出す」を実行するか、問題CSVを選択してください。',
        );
      }
      const text = await readFileAsText(targetAnswerFile);
      const parsedAnswers = parseFirstExamAnswerCsv(text);
      if (parsedAnswers.length === 0) {
        throw new Error(
          '答えCSVから有効な正解番号を読み取れませんでした。「問題番号,正解番号」の形式または1行ごとの正解番号（1〜4）をご確認ください。',
        );
      }

      const ansMap = new Map<
        number,
        { choice: 1 | 2 | 3 | 4; explanation?: string }
      >();
      for (const ans of parsedAnswers) {
        ansMap.set(ans.questionNumber, {
          choice: ans.correctChoice,
          explanation: ans.explanation,
        });
      }

      let appliedCount = 0;
      const updatedCandidates = currentCandidates.map((cand) => {
        const qNum = cand.first_exam?.number ?? cand.question.number;
        const match = ansMap.get(qNum);
        if (match && cand.first_exam) {
          appliedCount++;
          return {
            ...cand,
            first_exam: {
              ...cand.first_exam,
              correct_choice: match.choice,
              explanation: match.explanation ?? cand.first_exam.explanation,
            },
          };
        }
        return cand;
      });

      setData((prev) =>
        prev
          ? { ...prev, candidates: updatedCandidates }
          : {
              ...metadata,
              candidates: updatedCandidates,
              total: updatedCandidates.length,
              skipped: [],
              warnings: [],
            },
      );
      setCsvReceipt({
        question: questionFile ?? targetAnswerFile,
        answer: targetAnswerFile,
        total: parsedAnswers.length,
        count: appliedCount,
        skipped: 0,
      });
      setNotice(
        `✓ 答えCSV（${targetAnswerFile.name}）から${appliedCount}問の正解番号・解説を問題タブに反映しました。`,
      );
      return;
    }

    if (!questionFile) return;

    const isFirstExam = await detectFirstExamCsv(
      questionFile,
      targetAnswerFile,
    );
    if (isFirstExam) {
      let res;
      try {
        res = await previewFirstExamCsv(questionFile, targetAnswerFile);
      } catch (error) {
        const message = messageOf(error);
        setCsvErrorDetails(message);
        throw error;
      }
      const validItems = res.items.filter((r) => r.is_valid);
      if (res.invalid_rows > 0) {
        setCsvErrorDetails(res.errors.join('\n'));
      }
      if (validItems.length === 0 && res.invalid_rows > 0) {
        throw new Error(
          `1次試験CSVの照合エラー（無効 ${res.invalid_rows}問）：\n${res.errors.slice(0, 3).join('\n')}`,
        );
      }
      const incoming = validItems.map((row) => {
        const fieldId =
          metadata.fields.find((f) => f.name === row.field_name)?.id ?? null;
        const subfieldId =
          metadata.subfields.find(
            (sf) => sf.field_id === fieldId && sf.name === row.subfield_name,
          )?.id ?? null;
        const existingRecord = firstExamRecords.find(
          (r) =>
            r.grade === row.grade &&
            r.year === row.year &&
            (r.period || null) === (row.period || null) &&
            r.number === row.number,
        );
        const fe: FirstExamQuestion = {
          id: existingRecord?.id ?? 0,
          updated_at: existingRecord?.updated_at,
          grade: (row.grade === 1 ? 1 : 2) as 1 | 2,
          year: row.year,
          period: row.period || null,
          number: row.number,
          exam_section: row.exam_section || null,
          field_id: fieldId,
          subfield_id: subfieldId,
          text: row.text,
          choice_1: row.choice_1,
          choice_2: row.choice_2,
          choice_3: row.choice_3,
          choice_4: row.choice_4,
          correct_choice: (row.correct_choice >= 1 && row.correct_choice <= 4
            ? row.correct_choice
            : 1) as 1 | 2 | 3 | 4,
          alt_choices: row.alt_choices || null,
          explanation: row.explanation || null,
          image_file: row.image_file || existingRecord?.image_file || null,
          image_files: row.image_file
            ? [
                ...new Set([
                  row.image_file.startsWith('images/')
                    ? row.image_file
                    : `images/${row.image_file}`,
                  ...(existingRecord
                    ? firstExamImagePaths(existingRecord).slice(1)
                    : []),
                ]),
              ]
            : existingRecord
              ? firstExamImagePaths(existingRecord)
              : [],
        };
        return candidateFromFirstExam(fe, 'csv');
      });
      const merged = appendCsvCandidates(data?.candidates ?? [], incoming);
      setData({
        ...(data ?? { ...metadata, skipped: [], warnings: [] }),
        candidates: merged.candidates,
        total: merged.candidates.length,
      });
      setCurrent(
        data?.candidates.length &&
          merged.candidates.length > data.candidates.length
          ? data.candidates.length
          : 0,
      );
      setSubNumber(null);
      setCsvReceipt({
        question: questionFile,
        answer: targetAnswerFile ?? questionFile,
        total: res.total_rows,
        count: validItems.length,
        skipped: res.invalid_rows,
      });
      setNotice(
        `✓ CSV読込済み（1次試験・4択問題）：${res.total_rows}問中、編集対象${validItems.length}問をタブに追加しました（重複${merged.skipped}問は除外）。DBへの保存はまだ行っていません。`,
      );
      return;
    }

    if (!answerFile) {
      throw new Error('問題CSVと答えCSVの両方を選択してください。');
    }
    let result: ImportPreview;
    try {
      result = await previewCsvPair(questionFile, answerFile);
    } catch (error) {
      const message = messageOf(error);
      setCsvErrorDetails(message);
      throw new Error(summarizeCsvMismatch(message), { cause: error });
    }
    const merged = appendCsvCandidates(
      data?.candidates ?? [],
      result.candidates,
    );
    setData({ ...result, candidates: merged.candidates });
    setMetadata({ fields: result.fields, subfields: result.subfields });
    setMetadataError('');
    setCurrent(
      data?.candidates.length &&
        merged.candidates.length > data.candidates.length
        ? data.candidates.length
        : 0,
    );
    setSubNumber(null);
    setCsvReceipt({
      question: questionFile,
      answer: answerFile,
      total: result.total,
      count: result.candidates.length,
      skipped: result.skipped.length,
    });
    setNotice(
      `✓ CSV読込済み（2次試験）：${result.total}大問中、編集対象${result.candidates.length}問・対象外${result.skipped.length}問。既存タブは保持しました。重複${merged.skipped}問は追加していません。DBへの保存はまだ行っていません。`,
    );
  });
}

export async function prepareCsvExport(
  workspace: WorkspaceController,
  year = '',
) {
  const {
    data,
    exportDialog,
    formats,
    gallery,
    metadata,
    run,
    setCsvExport,
    setExportYear,
  } = workspace;

  if (!data) return;
  await run('CSV出力内容を確認しています…', async () => {
    const candidates = data.candidates.filter(
      (row) => !year || String(row.question.year) === year,
    );
    const result = candidates.some((row) => !row.deleted && row.first_exam)
      ? await exportFirstExamCsv(candidates, metadata)
      : await exportWorkspaceCsv(csvExportRows(candidates, formats, gallery));
    setCsvExport(result);
    setExportYear(year);
    exportDialog.current?.showModal();
  });
}

export function checkGallery(
  _workspace: WorkspaceController,
  images: GalleryImage[],
) {
  if (images.length > MAX_GALLERY_IMAGES)
    throw new Error(`画像候補は${MAX_GALLERY_IMAGES}枚以内にしてください。`);
  if (
    images.reduce((sum, image) => sum + image.file.size, 0) > MAX_GALLERY_BYTES
  )
    throw new Error('画像候補は合計100MB以内にしてください。');
}

export async function extract(
  workspace: WorkspaceController,
  overrideProblemPdfs?: File[],
  overrideAnswerFile?: File | null,
) {
  const {
    answerFile,
    answerPdfs,
    candidateFromFirstExam,
    checkGallery,
    gallery,
    metadata,
    mode,
    pdfChanged,
    pdfReceipt,
    problemPdfs,
    readFileAsText,
    run,
    setData,
    setGallery,
    setImageWarnings,
    setNotice,
    setPdfReceipt,
  } = workspace;

  const targetProblemPdfs = overrideProblemPdfs ?? problemPdfs;
  const targetAnswerFile =
    overrideAnswerFile !== undefined ? overrideAnswerFile : answerFile;
  const pdfs = [...targetProblemPdfs, ...answerPdfs];
  if (!pdfs.length) return;
  if (
    !pdfChanged &&
    pdfReceipt &&
    !window.confirm(
      '同じPDFからもう一度抽出しますか？抽出した画像が一覧に追加されます。',
    )
  )
    return;
  await run('問題PDF・解答PDFから図表を取り出しています…', async () => {
    const targetMode = typeof mode !== 'undefined' ? mode : 'add';
    const result = await extractPdfImages(pdfs, targetMode);
    const images = result.images.map((image) => {
      const problem = targetProblemPdfs.some(
        (file) => file.name === image.source,
      );
      const answer = answerPdfs.some((file) => file.name === image.source);
      return {
        ...image,
        source: `${problem && answer ? '問題・解答PDF' : problem ? '問題PDF' : '解答PDF'}：${image.source}`,
      };
    });
    checkGallery([...gallery, ...images]);
    setGallery((rows) => [...rows, ...images]);
    setPdfReceipt({
      problem: targetProblemPdfs,
      answer: answerPdfs,
      count: images.length,
    });
    setImageWarnings(result.warnings);

    // 一次試験問題画像および正答表画像の自動セット
    const firstExamImages = images.filter((img) => img.question_number != null);
    const firstExamAnswerImages = images.filter(
      (img) => img.kind === '一次試験正答表',
    );

    // 解答表または答えCSVから { [qNum]: { choice, explanation } } のマップを作成
    const answerMap = new Map<
      number,
      { choice: 1 | 2 | 3 | 4; explanation?: string }
    >();
    for (const ansImg of firstExamAnswerImages) {
      if (ansImg.answers) {
        for (const [qStr, choice] of Object.entries(ansImg.answers)) {
          const qNum = Number(qStr);
          if (!Number.isNaN(qNum) && choice >= 1 && choice <= 4) {
            answerMap.set(qNum, { choice: choice as 1 | 2 | 3 | 4 });
          }
        }
      }
    }

    // もし答えCSVが指定されていれば、CSVからの正解・解説を優先して反映
    if (targetAnswerFile) {
      // 読めなかったまま進むと、正答をすべて「1」にした問題タブを作ってしまうので、ここで止めて知らせる。
      // 取り出した画像は上で一覧に追加済みなので、答えCSVを直してから読み込み直せる。
      const csvText = await readFileAsText(targetAnswerFile);
      const parsedAnswers = parseFirstExamAnswerCsv(csvText);
      if (parsedAnswers.length === 0) {
        throw new Error(
          `答えCSV（${targetAnswerFile.name}）から正解番号を読み取れませんでした。問題番号の列（number・問題番号など）と正解の列（correct_answer・correct_choice・正解番号など）があるか、正解が1〜4の数字かを確かめてください。取り出した画像は一覧に追加しました。`,
        );
      }
      for (const ans of parsedAnswers) {
        answerMap.set(ans.questionNumber, {
          choice: ans.correctChoice,
          explanation: ans.explanation,
        });
      }
    }

    // 一次試験の自動タブ生成・自動割当は新規追加画面（mode === 'add'）でのみ実行する。
    // 問題編集画面（mode === 'edit' / 「PDFから画像を取り込む」）では、タブには反映せず左側の画像一覧に追加するのみとする。
    const isAddMode = typeof mode === 'undefined' || mode === 'add';
    if (isAddMode && (firstExamImages.length > 0 || answerMap.size > 0)) {
      setData((prev) => {
        const currentCandidates = prev?.candidates ?? [];
        let updatedCandidates = [...currentCandidates];

        const hasMatchingCandidates = updatedCandidates.some(
          (c) =>
            Boolean(c.first_exam) ||
            firstExamImages.some(
              (img) => img.question_number === c.question.number,
            ),
        );

        if (hasMatchingCandidates) {
          updatedCandidates = updatedCandidates.map((cand) => {
            const qNum = cand.first_exam?.number ?? cand.question.number;
            const matchingImgs = firstExamImages.filter(
              (img) => img.question_number === qNum,
            );
            const ansInfo = answerMap.get(qNum);
            const autoChoice = ansInfo?.choice;
            const autoExp = ansInfo?.explanation;

            let nextCand = cand;
            if (matchingImgs.length > 0) {
              const newLabels = new Set(
                matchingImgs.map((img) => img.target_label ?? null),
              );
              nextCand = {
                ...nextCand,
                attachments: [
                  ...nextCand.attachments.filter(
                    (att) => !newLabels.has(att.target_label ?? null),
                  ),
                  ...matchingImgs.map((img) => ({
                    galleryId: img.id,
                    target_label: img.target_label ?? null,
                  })),
                ],
              };
            }
            if (
              nextCand.first_exam &&
              (autoChoice != null || autoExp != null)
            ) {
              nextCand = {
                ...nextCand,
                first_exam: {
                  ...nextCand.first_exam,
                  correct_choice:
                    autoChoice ?? nextCand.first_exam.correct_choice,
                  explanation: autoExp ?? nextCand.first_exam.explanation,
                },
              };
            }
            return nextCand;
          });
        } else if (firstExamImages.length > 0) {
          const firstImg = firstExamImages[0] as
            | (GalleryImage & {
                grade?: number;
                year?: number;
                period?: string;
              })
            | undefined;
          const uniqueQNums = [
            ...new Set(
              firstExamImages
                .map((img) => img.question_number)
                .filter((n): n is number => n != null),
            ),
          ].sort((a, b) => a - b);

          const autoCandidates = uniqueQNums.map((num) => {
            const numImgs = firstExamImages.filter(
              (img) => img.question_number === num,
            );
            const ansInfo = answerMap.get(num);
            const autoChoice: 1 | 2 | 3 | 4 = ansInfo?.choice ?? 1;
            const autoExp = ansInfo?.explanation ?? '';
            const fe: FirstExamQuestion = {
              id: 0,
              grade: (firstImg?.grade as 1 | 2) ?? 1,
              year: firstImg?.year ?? new Date().getFullYear(),
              period: firstImg?.period ?? '',
              number: num,
              exam_section: null,
              field_id: null,
              subfield_id: null,
              text: '',
              choice_1: '',
              choice_2: '',
              choice_3: '',
              choice_4: '',
              correct_choice: autoChoice,
              alt_choices: null,
              explanation: autoExp,
              image_file: null,
            };
            const cand = candidateFromFirstExam(fe, 'manual');
            return {
              ...cand,
              attachments: numImgs.map((img) => ({
                galleryId: img.id,
                target_label: img.target_label ?? null,
              })),
            };
          });
          updatedCandidates = [...updatedCandidates, ...autoCandidates];
        }

        return prev
          ? {
              ...prev,
              candidates: updatedCandidates,
              total: updatedCandidates.length,
            }
          : {
              ...metadata,
              candidates: updatedCandidates,
              total: updatedCandidates.length,
              skipped: [],
              warnings: [],
            };
      });

      const messages: string[] = [];
      if (firstExamImages.length > 0) {
        const uniqueQCount = new Set(
          firstExamImages.map((img) => img.question_number),
        ).size;
        const choiceImgCount = firstExamImages.filter((img) =>
          img.target_label?.startsWith('choice:'),
        ).length;
        const probImgCount = firstExamImages.filter(
          (img) => img.target_label === null,
        ).length;
        messages.push(
          choiceImgCount > 0
            ? `問題・選択肢画像${uniqueQCount}問分（問題${probImgCount}枚＋選択肢${choiceImgCount}枚）を自動セット`
            : `問題画像${uniqueQCount}問分を自動セット`,
        );
      }
      if (answerMap.size > 0) {
        messages.push(`${answerMap.size}問の正解番号を自動反映`);
      }
      setNotice(`✓ 一次試験PDF処理完了：${messages.join('、')}しました。`);
    } else {
      setNotice(
        `✓ PDF抽出済み：問題${targetProblemPdfs.length}ファイル・解答${answerPdfs.length}ファイルから${images.length}枚。画像一覧から配置してください。`,
      );
    }
  });
}
