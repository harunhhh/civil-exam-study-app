import { validateQuestion } from './questionImport';
import { useEffect, useState } from 'react';
import { QuestionPreview } from '../../components/question';
import type { Candidate, GalleryImage } from '../../api/importWorkspace';
import type { EditableQuestion } from './questionEditPreview';

export default function QuestionPreviewDialog({
  question,
  onClose,
}: {
  question: EditableQuestion;
  onClose: () => void;
}) {
  const [gallery, setGallery] = useState<GalleryImage[]>([]);
  useEffect(() => {
    if (!question.image) return;
    const file = question.image;
    const reader = new FileReader();
    reader.onload = () =>
      setGallery([
        {
          id: 'edited-image',
          name: file.name,
          source: 'manual',
          url: String(reader.result),
          file,
        },
      ]);
    reader.readAsDataURL(file);
    return () => {
      reader.onload = null;
      if (reader.readyState === FileReader.LOADING) reader.abort();
    };
  }, [question.image]);
  const candidate: Candidate = {
    key: `preview:${question.id}`,
    expected_id: question.id,
    deleted: false,
    image_hints: [],
    explanations: Object.fromEntries(
      question.blanks.map((blank) => [blank.label, blank.explanation]),
    ),
    attachments: question.image
      ? [{ galleryId: 'edited-image', target_label: null }]
      : [],
    base_images: {
      problem: (question.imagePaths ?? []).map((image_path) => ({
        image_path,
      })),
      answers: {},
    },
    question: {
      grade: Number(question.grade),
      year: Number(question.year),
      number: Number(question.number),
      field_id: question.fieldId,
      text: question.text,
      question_type: question.questionType ?? 'fill_in',
      sub_questions: question.subQuestions,
      blanks: question.blanks.map((blank) => ({
        label: blank.label,
        correct_answer: blank.answer,
        alt_answers: blank.alternatives.split('\n').filter(Boolean),
        choices: blank.choices.trim()
          ? blank.choices.split('\n').filter(Boolean)
          : null,
      })),
    },
  };
  return (
    <QuestionPreview
      candidate={candidate}
      warnings={validateQuestion(question)}
      gallery={gallery}
      onClose={onClose}
    />
  );
}
