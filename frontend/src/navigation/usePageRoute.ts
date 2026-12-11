import { useLayoutEffect, useSyncExternalStore } from 'react';
import { BrowserRouter, type LeavePage } from './browserRouter';

let router: BrowserRouter | undefined;
function currentRouter() {
  return (router ??= new BrowserRouter(window));
}
export function usePageRoute() {
  const navigation = currentRouter();
  const location = useSyncExternalStore(
    navigation.subscribe,
    navigation.snapshot,
  );
  return { location, go: navigation.go };
}
export function navigateWithLeave(path: string) {
  const navigation = currentRouter();
  const proceed = () => navigation.go(path);
  const leave = navigation.leave;
  if (leave) {
    void Promise.resolve()
      .then(() => leave(proceed))
      .catch(() => {
        // 保存に失敗した場合は現在の画面に留まる。
      });
  } else proceed();
}
export function useHistoryLeave(leave: LeavePage, enabled = true) {
  useLayoutEffect(() => {
    if (!enabled) return;
    const navigation = currentRouter();
    navigation.leave = leave;
    return () => {
      if (navigation.leave === leave) navigation.leave = null;
    };
  }, [leave, enabled]);
}
