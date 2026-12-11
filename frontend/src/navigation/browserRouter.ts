// History APIを扱う。戻る・進むでも、画面側の既存の保存・破棄確認を通す。
export type LeavePage = (proceed: () => void) => void | Promise<void>;
const INDEX = 'shikakuPageIndex';
export class BrowserRouter {
  private index: number;
  private location: string;
  private listeners = new Set<() => void>();
  leave: LeavePage | null = null;
  private pending: {
    index: number;
    phase: 'restore' | 'check' | 'replay';
  } | null = null;

  private browser: Window;
  constructor(browser: Window) {
    this.browser = browser;
    this.index = browser.history.state?.[INDEX] ?? 0;
    this.location = browser.location.pathname + browser.location.search;
    browser.history.replaceState(
      { ...browser.history.state, [INDEX]: this.index },
      '',
      browser.location.href,
    );
  }
  snapshot = () => this.location;
  subscribe = (listener: () => void) => {
    if (!this.listeners.size)
      this.browser.addEventListener('popstate', this.onPop);
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (!this.listeners.size)
        this.browser.removeEventListener('popstate', this.onPop);
    };
  };
  private publish() {
    this.location =
      this.browser.location.pathname + this.browser.location.search;
    this.listeners.forEach((listener) => listener());
  }
  go = (path: string, replace = false) => {
    this.pending = null;
    if (path === this.snapshot()) return;
    if (!replace) this.index += 1;
    this.browser.history[replace ? 'replaceState' : 'pushState'](
      { ...this.browser.history.state, [INDEX]: this.index },
      '',
      path,
    );
    this.publish();
  };
  private onPop = () => {
    const index = this.browser.history.state?.[INDEX];
    if (typeof index !== 'number') {
      // アプリが管理していない履歴は、文書として読み直して通常の認証へ戻す。
      this.browser.location.reload();
      return;
    }
    const pending = this.pending;
    if (pending) {
      if (pending.phase === 'replay' && index === pending.index) {
        this.pending = null;
        this.index = index;
        this.publish();
      } else if (index !== this.index) {
        this.browser.history.go(this.index - index);
      } else if (pending.phase === 'restore') {
        pending.phase = 'check';
        let proceeded = false;
        const proceed = () => {
          if (this.pending !== pending || proceeded) return;
          proceeded = true;
          pending.phase = 'replay';
          this.browser.history.go(pending.index - this.index);
        };
        void Promise.resolve()
          .then(() => (this.leave ? this.leave(proceed) : proceed()))
          .catch(() => {
            /* 保存失敗時は元の画面に留まる。 */
          })
          .finally(() => {
            if (!proceeded && this.pending === pending) this.pending = null;
          });
      }
      return;
    }
    if (this.leave && index !== this.index) {
      this.pending = { index, phase: 'restore' };
      this.browser.history.go(this.index - index);
      return;
    }
    this.index = index;
    this.publish();
  };
}
