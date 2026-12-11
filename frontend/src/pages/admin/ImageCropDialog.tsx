import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { GalleryImage } from '../../api/importWorkspace';
import '../../styles/image-crop.css';
type Rect = { x: number; y: number; width: number; height: number };
export default function ImageCropDialog({
  image,
  onApply,
  onClose,
}: {
  image: GalleryImage;
  onApply: (image: GalleryImage) => Promise<void>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const source = useRef<HTMLImageElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const pointerClient = useRef<{ clientX: number; clientY: number } | null>(
    null,
  );
  const scrollVelocity = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const animId = useRef<number | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, width: 1, height: 1 });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      if (animId.current) {
        cancelAnimationFrame(animId.current);
      }
    };
  }, []);
  const valid =
    size.width > 0 &&
    Object.values(rect).every(Number.isInteger) &&
    rect.x >= 0 &&
    rect.y >= 0 &&
    rect.width > 0 &&
    rect.height > 0 &&
    rect.x + rect.width <= size.width &&
    rect.y + rect.height <= size.height;

  function calculatePoint(clientX: number, clientY: number) {
    if (!stage.current || !size.width || !size.height) return { x: 0, y: 0 };
    const bounds = stage.current.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(
          size.width,
          Math.round(((clientX - bounds.left) / bounds.width) * size.width),
        ),
      ),
      y: Math.max(
        0,
        Math.min(
          size.height,
          Math.round(((clientY - bounds.top) / bounds.height) * size.height),
        ),
      ),
    };
  }

  function updateRect(clientX: number, clientY: number) {
    if (!start.current) return;
    const end = calculatePoint(clientX, clientY);
    const begin = start.current;
    setRect({
      x: Math.min(begin.x, end.x),
      y: Math.min(begin.y, end.y),
      width: Math.abs(end.x - begin.x),
      height: Math.abs(end.y - begin.y),
    });
  }

  function updateScrollVelocity(clientX: number, clientY: number) {
    if (!dialog.current) return;
    const dialogBounds = dialog.current.getBoundingClientRect();
    const EDGE_ZONE = 50;
    const MAX_SPEED = 24;

    let vy = 0;
    if (clientY > dialogBounds.bottom - EDGE_ZONE) {
      const overflow = clientY - (dialogBounds.bottom - EDGE_ZONE);
      const ratio = Math.min(1, Math.max(0.1, overflow / EDGE_ZONE));
      vy = Math.round(ratio * MAX_SPEED);
    } else if (clientY < dialogBounds.top + EDGE_ZONE) {
      const overflow = dialogBounds.top + EDGE_ZONE - clientY;
      const ratio = Math.min(1, Math.max(0.1, overflow / EDGE_ZONE));
      vy = -Math.round(ratio * MAX_SPEED);
    }

    let vx = 0;
    if (clientX > dialogBounds.right - EDGE_ZONE) {
      const overflow = clientX - (dialogBounds.right - EDGE_ZONE);
      const ratio = Math.min(1, Math.max(0.1, overflow / EDGE_ZONE));
      vx = Math.round(ratio * MAX_SPEED);
    } else if (clientX < dialogBounds.left + EDGE_ZONE) {
      const overflow = dialogBounds.left + EDGE_ZONE - clientX;
      const ratio = Math.min(1, Math.max(0.1, overflow / EDGE_ZONE));
      vx = -Math.round(ratio * MAX_SPEED);
    }

    scrollVelocity.current = { vx, vy };
  }

  const scrollLoop = () => {
    if (!start.current) return;
    const { vx, vy } = scrollVelocity.current;
    if (dialog.current && (vx !== 0 || vy !== 0)) {
      if (vy !== 0) dialog.current.scrollTop += vy;
      if (vx !== 0) dialog.current.scrollLeft += vx;
      if (pointerClient.current) {
        updateRect(
          pointerClient.current.clientX,
          pointerClient.current.clientY,
        );
      }
    }
    animId.current = requestAnimationFrame(scrollLoop);
  };

  const startDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (busy || !size.width) return;
    event.preventDefault();
    pointerClient.current = { clientX: event.clientX, clientY: event.clientY };
    start.current = calculatePoint(event.clientX, event.clientY);
    event.currentTarget.setPointerCapture(event.pointerId);
    updateScrollVelocity(event.clientX, event.clientY);
    if (!animId.current) {
      animId.current = requestAnimationFrame(scrollLoop);
    }
  };

  const moveDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (!start.current) return;
    pointerClient.current = { clientX: event.clientX, clientY: event.clientY };
    updateScrollVelocity(event.clientX, event.clientY);
    updateRect(event.clientX, event.clientY);
  };

  const stopDrag = () => {
    start.current = null;
    pointerClient.current = null;
    scrollVelocity.current = { vx: 0, vy: 0 };
    if (animId.current) {
      cancelAnimationFrame(animId.current);
      animId.current = null;
    }
  };

  async function apply() {
    if (!valid || !source.current || busy) return;
    setBusy(true);
    setError('');
    try {
      if (rect.width * rect.height > 32_000_000)
        throw new Error('切り取り範囲を3200万画素以内にしてください。');
      const canvas = document.createElement('canvas');
      canvas.width = rect.width;
      canvas.height = rect.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('画像を処理できませんでした。');
      context.drawImage(
        source.current,
        rect.x,
        rect.y,
        rect.width,
        rect.height,
        0,
        0,
        rect.width,
        rect.height,
      );
      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (value) =>
            value
              ? resolve(value)
              : reject(new Error('画像を作成できませんでした。')),
          'image/png',
        ),
      );
      if (blob.size > 10 * 1024 * 1024)
        throw new Error(
          '切り取り後の画像が10MBを超えています。範囲を小さくしてください。',
        );
      const id = crypto.randomUUID();
      const name = `crop-${id}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () =>
          reject(new Error('画像を読み込めませんでした。'));
        reader.readAsDataURL(file);
      });
      await onApply({ id, name, file, url, source: 'トリミング画像' });
      onClose();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : 'トリミングできませんでした。',
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="image-crop-dialog"
      onClose={onClose}
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      aria-labelledby="image-crop-title"
    >
      <h2 id="image-crop-title">画像をトリミング</h2>
      <p>
        残す範囲をドラッグしてください。数値でも調整できます。元の画像は保持します。
      </p>
      {error && <p role="alert">{error}</p>}
      <div
        ref={stage}
        className="image-crop-stage"
        style={{
          aspectRatio:
            size.width && size.height
              ? `${size.width} / ${size.height}`
              : undefined,
        }}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={stopDrag}
        onPointerCancel={stopDrag}
      >
        <img
          ref={source}
          src={image.url}
          alt="切り取る画像"
          draggable={false}
          onError={() => setError('画像を読み込めませんでした。')}
          onLoad={(event) => {
            const { naturalWidth: width, naturalHeight: height } =
              event.currentTarget;
            setSize({ width, height });
            setRect({ x: 0, y: 0, width, height });
          }}
        />
        {size.width > 0 && (
          <div
            className="image-crop-selection"
            style={{
              left: `${(rect.x / size.width) * 100}%`,
              top: `${(rect.y / size.height) * 100}%`,
              width: `${(rect.width / size.width) * 100}%`,
              height: `${(rect.height / size.height) * 100}%`,
            }}
          />
        )}
      </div>
      <fieldset disabled={busy} className="image-crop-fields">
        <legend>切り取り範囲（ピクセル）</legend>
        {(
          [
            ['x', '左'],
            ['y', '上'],
            ['width', '幅'],
            ['height', '高さ'],
          ] as const
        ).map(([key, label]) => (
          <label key={key}>
            {label}
            <input
              type="number"
              min={key === 'x' || key === 'y' ? 0 : 1}
              value={rect[key]}
              onChange={(event) =>
                setRect((previous) => ({
                  ...previous,
                  [key]: Number(event.target.value),
                }))
              }
            />
          </label>
        ))}
      </fieldset>
      <div className="image-crop-actions">
        <button
          type="button"
          disabled={busy}
          onClick={() => setRect({ x: 0, y: 0, ...size })}
        >
          全体に戻す
        </button>
        <button type="button" disabled={busy} onClick={onClose}>
          キャンセル
        </button>
        <button
          type="button"
          disabled={busy || !valid}
          onClick={() => void apply()}
        >
          {busy ? '処理中…' : '切り取りを適用'}
        </button>
      </div>
    </dialog>
  );
}
