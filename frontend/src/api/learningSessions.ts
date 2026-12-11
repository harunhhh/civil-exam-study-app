import { api, ApiError } from './client.ts';
import type {
  AnswerResult,
  QuizQuestion,
  QuizStart,
} from '../pages/learner/quizPreviewData';

export type LearningSnapshot = {
  session_id: string;
  version: number;
  start: Omit<QuizStart, 'count'> & { count: number | null };
  questions: QuizQuestion[];
  index: number;
  answers: Record<number, string>;
  results: AnswerResult[] | null;
  reference: AnswerResult[] | null;
  score: { correct: number; answered: number };
  completed: boolean;
  unavailable: number[];
  review?: Record<
    number,
    { answers: Record<number, string>; results: AnswerResult[] }
  >;
  /** 最後に保存した日時（ISO 形式） */
  updated_at?: string | null;
};
type Action = 'draft' | 'answer' | 'reveal' | 'judge' | 'next' | 'skip';
type Command = {
  version: number;
  operation_id: string;
  index: number;
  action: Action;
  answers: Record<number, string>;
  self_judged?: boolean;
};

export function restoredStart(snapshot: LearningSnapshot): QuizStart {
  return { ...snapshot.start, count: snapshot.start.count ?? Infinity };
}

async function create(start: QuizStart): Promise<LearningSnapshot> {
  return api<LearningSnapshot>('/me/learning-sessions', {
    method: 'POST',
    body: JSON.stringify({
      ...start,
      field: start.mode === 'field' ? start.field : undefined,
      year: start.mode === 'year' ? start.year : undefined,
      count: Number.isFinite(start.count) ? start.count : null,
    }),
  });
}

/** 進捗更新を直列化する。応答を失った操作は同じIDで再送してから次を実行する。 */
export class LearningSessionClient {
  snapshot: LearningSnapshot;
  private queue: Promise<unknown> = Promise.resolve();
  private pending: Command | null = null;
  private conflict: Error | null = null;
  private outstanding = 0;

  get hasPendingUpdates() {
    return this.outstanding > 0 || this.pending !== null;
  }

  constructor(snapshot: LearningSnapshot) {
    this.snapshot = snapshot;
  }

  private async send(command: Command) {
    try {
      this.snapshot = await api<LearningSnapshot>(
        `/me/learning-sessions/${this.snapshot.session_id}`,
        { method: 'PATCH', body: JSON.stringify(command) },
      );
      this.pending = null;
      return this.snapshot;
    } catch (error) {
      if (error instanceof ApiError && error.status > 0 && error.status < 500) {
        this.pending = null;
        if (error.status === 409 || error.status === 404) this.conflict = error;
      }
      throw error;
    }
  }

  command(
    action: Action,
    index: number,
    answers: Record<number, string> = {},
    selfJudged?: boolean,
  ): Promise<LearningSnapshot> {
    const execute = async () => {
      if (this.conflict) throw this.conflict;
      // 前回の応答を失った場合、その確定状態を取得する。
      const retried = this.pending;
      if (retried) {
        await this.send(retried);
        // 同じ操作の再クリックは二重送信しない。
        if (
          retried.action === action &&
          retried.index === index &&
          retried.self_judged === selfJudged &&
          JSON.stringify(retried.answers) === JSON.stringify(answers)
        )
          return this.snapshot;
      }
      // 先行した自己採点や「次へ」により進んだ場合、古い入力を次の問題へ保存しない。
      if (this.snapshot.index !== index || this.snapshot.completed)
        return this.snapshot;
      if (
        action === 'draft' &&
        (this.snapshot.results || this.snapshot.reference)
      )
        return this.snapshot;
      const command: Command = {
        version: this.snapshot.version,
        operation_id: crypto.randomUUID(),
        index,
        action,
        answers: { ...answers },
        ...(selfJudged !== undefined && { self_judged: selfJudged }),
      };
      this.pending = command;
      return this.send(command);
    };
    this.outstanding += 1;
    const result = this.queue.then(execute, execute).finally(() => {
      this.outstanding -= 1;
    });
    this.queue = result.catch(() => undefined);
    return result;
  }

  async restart(start: QuizStart): Promise<LearningSnapshot> {
    await this.queue;
    // 通信断の操作が残っていれば解決してから、新規学習へ切り替える。
    if (this.pending) await this.send(this.pending);
    this.snapshot = await create(start);
    this.pending = null;
    this.conflict = null;
    return this.snapshot;
  }
}

export async function startLearning(start: QuizStart) {
  return new LearningSessionClient(await create(start));
}

/** 中断した学習を、再開せずに読む（ホームの「前回の続き」の要約用） */
export function peekLearning(grade: number) {
  return api<LearningSnapshot | null>(
    `/me/learning-sessions/latest?grade=${grade}`,
  );
}

export async function resumeLearning(grade: number) {
  const snapshot = await api<LearningSnapshot | null>(
    `/me/learning-sessions/latest?grade=${grade}`,
  );
  if (!snapshot)
    throw new Error(
      '中断した学習はありません。学び方を選んで学習を始めてください。',
    );
  return new LearningSessionClient(snapshot);
}
