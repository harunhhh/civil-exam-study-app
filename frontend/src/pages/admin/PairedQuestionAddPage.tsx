import useQuestionWorkspace from './question-workspace/useQuestionWorkspace.ts';
import QuestionWorkspaceView from './question-workspace/QuestionWorkspaceView';
import type { WorkspaceProps } from './question-workspace/workspaceTypes';
import '../../styles/paired-import.css';
export type {
  CsvReceipt,
  PdfReceipt,
} from './question-workspace/workspaceModel';
export default function PairedQuestionAddPage(props: WorkspaceProps) {
  const workspace = useQuestionWorkspace(props);
  return <QuestionWorkspaceView workspace={workspace} />;
}
