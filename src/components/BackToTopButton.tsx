import React, { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';
import { smoothScrollToTop } from '../utils/smoothScroll';

interface BackToTopButtonProps {
  scrollRef: React.RefObject<HTMLElement | null>;
  threshold?: number;
  className?: string;
}

export const BackToTopButton: React.FC<BackToTopButtonProps> = ({
  scrollRef,
  threshold = 220,
  className = '',
}) => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      setVisible(false);
      return;
    }

    const update = () => {
      setVisible(el.scrollTop > threshold);
    };

    update();
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      el.removeEventListener('scroll', update);
    };
  }, [scrollRef, threshold]);

  return (
    <button
      type="button"
      onClick={() => smoothScrollToTop(scrollRef.current)}
      aria-label="Back to top"
      title="Back to top"
      className={`back-to-top-btn ${visible ? 'is-visible' : ''} ${className}`}
    >
      <ArrowUp className="w-4 h-4" />
    </button>
  );
};
