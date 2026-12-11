import { useRef, useState } from 'react';
import { type FirstExamQuestion } from '../../../api/firstExam';
export default function useFirstExamState() {
  const firstExamDialog = useRef<HTMLDialogElement>(null);
  const createQuestionChoiceDialog = useRef<HTMLDialogElement>(null);
  const [firstExamEditing, setFirstExamEditing] =
    useState<FirstExamQuestion | null>(null);
  const [firstExamFormError, setFirstExamFormError] = useState('');
  const [firstExamSaving, setFirstExamSaving] = useState(false);
  return {
    firstExamDialog,
    createQuestionChoiceDialog,
    firstExamEditing,
    setFirstExamEditing,
    firstExamFormError,
    setFirstExamFormError,
    firstExamSaving,
    setFirstExamSaving,
  };
}
