/**
 * Distance-aware smooth scroll utilities respecting prefers-reduced-motion.
 */

export function computeScrollDuration(distancePx: number): number {
  const abs = Math.max(0, Math.abs(distancePx));
  return Math.min(1200, Math.max(350, Math.round(abs * 0.45)));
}

export function easeInOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped < 0.5
    ? 4 * clamped * clamped * clamped
    : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
}

export function smoothScrollToTop(
  container: HTMLElement | null | undefined,
  onDone?: () => void
): () => void {
  if (!container) return () => {};
  const startTop = container.scrollTop;
  if (startTop <= 1) {
    onDone?.();
    return () => {};
  }

  const prefersReduced =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  if (prefersReduced) {
    container.scrollTop = 0;
    onDone?.();
    return () => {};
  }

  const duration = computeScrollDuration(startTop);
  const startTime = performance.now();
  let rafId = 0;
  let cancelled = false;

  const cancelOnUserInput = () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
    cleanup();
  };

  const cleanup = () => {
    container.removeEventListener('wheel', cancelOnUserInput);
    container.removeEventListener('touchstart', cancelOnUserInput);
    container.removeEventListener('pointerdown', cancelOnUserInput);
  };

  container.addEventListener('wheel', cancelOnUserInput, { passive: true, once: true });
  container.addEventListener('touchstart', cancelOnUserInput, { passive: true, once: true });
  container.addEventListener('pointerdown', cancelOnUserInput, { passive: true, once: true });

  const step = (now: number) => {
    if (cancelled) return;
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeInOutCubic(progress);
    container.scrollTop = Math.round(startTop * (1 - eased));
    if (progress < 1) {
      rafId = requestAnimationFrame(step);
    } else {
      container.scrollTop = 0;
      cleanup();
      onDone?.();
    }
  };

  rafId = requestAnimationFrame(step);

  return () => {
    cancelled = true;
    if (rafId) cancelAnimationFrame(rafId);
    cleanup();
  };
}
