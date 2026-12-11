import { useEffect, useState } from 'react';
import type { WorkspaceRecord } from '../api/importWorkspace';
import { searchQuestions, type QuestionFilter } from '../api/questionSearch';

/** 読み込んだ問題を条件ごとに覚えておく入れ物。画面を離れるまで使い回す。 */
export type QuestionCache = Map<string, WorkspaceRecord[]>;

type Result = { key: string; records: WorkspaceRecord[]; error: string };

/**
 * 条件を指定してから、その条件の問題だけを読む。
 * filter が null のあいだ（条件がまだないとき）は読まない。
 * 入力中に何度も読まないよう、条件が変わってから少し待って読む。
 * cache を渡すと、一度読んだ条件はサーバーに問い合わせずに表示する。
 */
export function useQuestionSearch(
  filter: QuestionFilter | null,
  cache?: QuestionCache,
) {
  const [result, setResult] = useState<Result>({
    key: '',
    records: [],
    error: '',
  });
  const [retry, setRetry] = useState(0);
  const key = filter ? JSON.stringify(filter) : '';
  const request = `${retry}:${key}`;
  const cached = key ? cache?.get(key) : undefined;
  const hit = Boolean(cached);
  useEffect(() => {
    if (!key || hit) return;
    let active = true;
    const timer = setTimeout(() => {
      searchQuestions(JSON.parse(key) as QuestionFilter)
        .then((records) => {
          if (!active) return;
          cache?.set(key, records);
          setResult({ key: request, records, error: '' });
        })
        .catch((reason: unknown) => {
          if (active)
            setResult({
              key: request,
              records: [],
              error:
                reason instanceof Error
                  ? reason.message
                  : '問題を読み込めませんでした。',
            });
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [key, request, hit, cache]);
  const current = Boolean(key) && result.key === request;
  return {
    records: cached ?? (current ? result.records : []),
    loading: Boolean(key) && !hit && !current,
    error: !hit && current ? result.error : '',
    /** 覚えている結果を捨てて、サーバーから読み直す */
    retry: () => {
      if (key) cache?.delete(key);
      setRetry((v) => v + 1);
    },
  };
}
