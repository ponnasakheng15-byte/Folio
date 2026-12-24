import { useEffect, useState } from 'react';

/**
 * Keeps an element mounted during its symmetrical exit animation so
 * closing dialogs, drawers, and popovers decelerate out cleanly.
 */
export function useAnimatedPresence(isOpen: boolean, exitDurationMs = 300) {
  const [rendered, setRendered] = useState(isOpen);
  const [phase, setPhase] = useState<'open' | 'closing'>(isOpen ? 'open' : 'closing');

  useEffect(() => {
    if (isOpen) {
      setRendered(true);
      setPhase('open');
      return;
    }

    if (!rendered) return;

    setPhase('closing');
    const timer = window.setTimeout(() => {
      setRendered(false);
    }, exitDurationMs);

    return () => window.clearTimeout(timer);
  }, [isOpen, exitDurationMs, rendered]);

  return { rendered, phase };
}
