import { useEffect } from 'react';
import { IMAGE_TYPE, dragScrollSpeed } from './importWorkspaceDraft';

/** Native dragging suppresses wheel scrolling, so keep scrolling at viewport edges. */
export function useImportDragScroll() {
  useEffect(() => {
    let frame = 0;
    let pointerY = -1;
    let lastEvent = 0;
    let previousFrame = 0;
    function stop() {
      cancelAnimationFrame(frame);
      frame = 0;
      pointerY = -1;
      previousFrame = 0;
    }
    function tick(time: number) {
      const factor = previousFrame
        ? Math.min(2, (time - previousFrame) / (1000 / 60))
        : 1;
      previousFrame = time;
      const speed =
        performance.now() - lastEvent < 1000
          ? dragScrollSpeed(pointerY, window.innerHeight)
          : 0;
      if (speed) window.scrollBy({ top: speed * factor, behavior: 'instant' });
      frame = requestAnimationFrame(tick);
    }
    function track(event: globalThis.DragEvent) {
      if (!event.dataTransfer?.types.includes(IMAGE_TYPE)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      pointerY = event.clientY;
      lastEvent = performance.now();
      if (!frame) frame = requestAnimationFrame(tick);
    }
    document.addEventListener('dragover', track, true);
    document.addEventListener('drop', stop, true);
    document.addEventListener('dragend', stop, true);
    window.addEventListener('blur', stop);
    return () => {
      stop();
      document.removeEventListener('dragover', track, true);
      document.removeEventListener('drop', stop, true);
      document.removeEventListener('dragend', stop, true);
      window.removeEventListener('blur', stop);
    };
  }, []);
}
