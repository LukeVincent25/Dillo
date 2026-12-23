export type ViewportSize = { width: number; height: number };

/** Visible phone viewport, including Safari chrome that innerHeight can miss. */
export function readViewportSize(): ViewportSize {
  const visual = window.visualViewport;
  const width = visual && visual.width > 0 ? visual.width : window.innerWidth;
  const height = visual && visual.height > 0 ? visual.height : window.innerHeight;
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
  };
}

export function bindViewport(onChange: () => void): () => void {
  const handler = () => onChange();
  window.addEventListener("resize", handler);
  window.addEventListener("orientationchange", handler);
  window.visualViewport?.addEventListener("resize", handler);
  window.visualViewport?.addEventListener("scroll", handler);
  return () => {
    window.removeEventListener("resize", handler);
    window.removeEventListener("orientationchange", handler);
    window.visualViewport?.removeEventListener("resize", handler);
    window.visualViewport?.removeEventListener("scroll", handler);
  };
}

/** Stop page pan, pinch-zoom, and iOS rubber-banding on the playfield. */
export function lockPlayfieldGestures(root: HTMLElement): () => void {
  const block = (event: Event) => {
    const target = event.target;
    if (target instanceof Element && target.closest(".overlay, input, textarea, select, button")) {
      return;
    }
    event.preventDefault();
  };
  const opts: AddEventListenerOptions = { passive: false };
  root.addEventListener("touchmove", block, opts);
  root.addEventListener("gesturestart", block, opts);
  document.addEventListener("touchmove", block, opts);
  return () => {
    root.removeEventListener("touchmove", block);
    root.removeEventListener("gesturestart", block);
    document.removeEventListener("touchmove", block);
  };
}
