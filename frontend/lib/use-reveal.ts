'use client';

import React from 'react';

/** What to do with a section: leave it as it was served, hide it below the screen, or play its entrance. */
export type Reveal = 'shown' | 'wait' | 'in';

/**
 * Entrance of a section when it scrolls into view, once.
 *
 * The page is served with every section visible. Only when the scripts run, the sections that are
 * still below the screen are hidden until they scroll in. So a text never waits for the scripts on
 * a slow phone, and is there without scripts and for people who asked for less motion.
 */
export function useReveal<T extends HTMLElement>(threshold: number, rootMargin = '0px') {
  const ref = React.useRef<T>(null);
  const [state, setState] = React.useState<Reveal>('shown');

  React.useEffect(() => {
    const section = ref.current;
    if (!section || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (section.getBoundingClientRect().top < window.innerHeight) return;   // somebody may be reading it already
    setState('wait');
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setState('in'); io.disconnect(); }
    }, { threshold, rootMargin });
    io.observe(section);
    return () => io.disconnect();
  }, [threshold, rootMargin]);

  return [ref, state] as const;
}
