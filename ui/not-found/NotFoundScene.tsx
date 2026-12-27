'use client';

import { OPEN_COMMAND_PALETTE_EVENT } from '../CommandPalette';
import SceneBoundary from '../SceneBoundary';
import Particles404 from './Particles404';
import { Canvas } from '@react-three/fiber';
import { useReducedMotion } from 'framer-motion';
import { useTheme } from 'next-themes';
import Link from 'next/link';
import { useEffect, useState } from 'react';

export default function NotFoundScene() {
  const [mounted, setMounted] = useState(false);
  const { resolvedTheme } = useTheme();
  const still = useReducedMotion() ?? false;

  useEffect(() => {
    // The theme is only known in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    // Hides the footer sphere (see globals.css): one 3D scene is enough here.
    document.documentElement.dataset.notFound = 'true';
    return () => {
      delete document.documentElement.dataset.notFound;
    };
  }, []);

  const dark = resolvedTheme === 'dark';

  return (
    <div className="flex flex-col items-center pb-8 text-center">
      {/* touch-none: dragging over the particles must not scroll the page. */}
      <div className="relative h-[46vh] min-h-64 w-screen max-w-[100vw] shrink-0 touch-none select-none">
        {mounted && (
          <SceneBoundary
            fallback={
              <div
                aria-hidden
                className="text-primary flex h-full items-center justify-center text-9xl font-bold"
              >
                404
              </div>
            }
          >
            <Canvas camera={{ fov: 50, position: [0, 0, 6] }} dpr={[1, 2]}>
              <Particles404
                background={dark ? '#000000' : '#ffffff'}
                color={dark ? '#ffffff' : '#111111'}
                still={still}
              />
            </Canvas>
          </SceneBoundary>
        )}
      </div>

      <h1 className="text-primary mt-2 text-xl font-semibold">
        <span className="sr-only">404 – </span>Page not found
      </h1>

      <div className="mt-6 flex items-center gap-3 text-sm">
        <Link
          className="text-primary rounded-full bg-gray-200 px-4 py-2 transition-colors hover:bg-gray-300 dark:bg-gray-800 dark:hover:bg-gray-700"
          href="/"
        >
          Back home
        </Link>
        <button
          className="text-secondary hover:text-primary cursor-pointer rounded-full px-4 py-2 transition-colors"
          onClick={() =>
            window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE_EVENT))
          }
          type="button"
        >
          Search <kbd className="font-mono text-xs">⌘K</kbd>
        </button>
      </div>
    </div>
  );
}
