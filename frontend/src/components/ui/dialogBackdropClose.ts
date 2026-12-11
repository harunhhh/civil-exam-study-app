/**
 * モーダルの <dialog> を、暗くなった外側（::backdrop）のクリックで閉じる。
 * Esc キーと同じく cancel イベントを出すので、各画面の onCancel の止め
 * （開始中・保存していない変更など）がそのまま効く。
 */
type Rect = { left: number; top: number; right: number; bottom: number };

/** クリックした点がダイアログの四角の外にあるか */
export function isOutsideRect(rect: Rect, x: number, y: number) {
  return x < rect.left || x > rect.right || y < rect.top || y > rect.bottom;
}

/** ダイアログの中で、絞り込みなどの小さいポップアップが開いているか */
function hasOpenPopup(dialog: HTMLDialogElement) {
  return Boolean(dialog.querySelector('.classification-popup'));
}

function backdropDialog(event: MouseEvent) {
  const target = event.target;
  if (!(target instanceof HTMLDialogElement) || !target.open) return null;
  if (!target.matches(':modal')) return null;
  return isOutsideRect(
    target.getBoundingClientRect(),
    event.clientX,
    event.clientY,
  )
    ? target
    : null;
}

let installed = false;

export function installDialogBackdropClose(doc: Document = document) {
  if (installed) return;
  installed = true;
  // 押し始めも外側だったときだけ閉じる（中で文字を選んで外で離したときは閉じない）
  let pressed: HTMLDialogElement | null = null;
  doc.addEventListener(
    'pointerdown',
    (event) => {
      const dialog = backdropDialog(event);
      // 小さいポップアップが開いていたら、1 回目はポップアップだけを閉じる
      pressed = dialog && !hasOpenPopup(dialog) ? dialog : null;
    },
    true,
  );
  doc.addEventListener('click', (event) => {
    const dialog = backdropDialog(event);
    const wasPressed = pressed;
    pressed = null;
    if (!dialog || dialog !== wasPressed) return;
    const cancel = new Event('cancel', { cancelable: true });
    if (dialog.dispatchEvent(cancel)) dialog.close();
  });
}
