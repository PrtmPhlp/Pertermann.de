'use client';

import { usePlausible } from 'next-plausible';
import { useEffect } from 'react';

const REPORT_EVERY_MS = 15_000;

/**
 * Reports how the resume is read: that it was opened in a real browser, how
 * long it was visible, how far down the reader got, and whether it was printed.
 * Renders nothing.
 */
export default function Tracker({
  link,
  visit,
}: {
  /** Link code, sent to Plausible as a property so visits can be told apart. */
  link: string;
  /** Signed visit id from the server; reports without it are rejected. */
  visit: string;
}) {
  const plausible = usePlausible();

  useEffect(() => {
    const send = (payload: Record<string, unknown>) => {
      const body = JSON.stringify({ v: visit, ...payload });
      // sendBeacon survives the tab being closed; fetch is the fallback.
      if (!navigator.sendBeacon?.('/api/resume/event', body)) {
        void fetch('/api/resume/event', {
          body,
          keepalive: true,
          method: 'POST',
        });
      }
    };

    let visibleMs = 0;
    let since = document.visibilityState === 'visible' ? Date.now() : 0;
    let depth = 0;
    let section = '';
    let reported = '';

    const measure = () => {
      const element = document.querySelector('#resume-document');
      if (!element) return;
      const box = element.getBoundingClientRect();
      const seen = (window.innerHeight - box.top) / Math.max(box.height, 1);
      const now = Math.round(Math.max(0, Math.min(seen, 1)) * 100);
      if (now < depth) return;
      depth = now;
      // The last section heading that has scrolled into the upper two thirds.
      for (const heading of element.querySelectorAll<HTMLElement>(
        '[data-section]',
      )) {
        if (heading.getBoundingClientRect().top < window.innerHeight * 0.66) {
          section = heading.dataset.section ?? section;
        }
      }
    };

    const report = () => {
      const ms = visibleMs + (since ? Date.now() - since : 0);
      const state = `${Math.round(ms / 1000)}|${depth}|${section}`;
      if (state === reported) return;
      reported = state;
      send({ depth, ms, section, type: 'read' });
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        since = Date.now();
      } else {
        if (since) visibleMs += Date.now() - since;
        since = 0;
        report();
      }
    };
    const onPrint = () => {
      send({ type: 'export' });
      plausible('Resume Export', { props: { link, method: 'print' } });
    };
    const onPdf = (event: MouseEvent) => {
      if ((event.target as HTMLElement).closest?.('a[download]')) {
        plausible('Resume Export', { props: { link, method: 'pdf' } });
      }
    };

    send({ type: 'open' });
    plausible('Resume Open', { props: { link } });
    measure();

    const timer = window.setInterval(report, REPORT_EVERY_MS);
    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    window.addEventListener('pagehide', report);
    window.addEventListener('beforeprint', onPrint);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('click', onPdf);
    return () => {
      report();
      window.clearInterval(timer);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
      window.removeEventListener('pagehide', report);
      window.removeEventListener('beforeprint', onPrint);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('click', onPdf);
    };
  }, [link, plausible, visit]);

  return null;
}
