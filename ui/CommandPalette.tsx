'use client';

import { type Command, commands } from '@/data/cmd';
import { cn } from '@/lib/className';
import {
  ArrowTopRightOnSquareIcon,
  ArrowUturnLeftIcon,
  ComputerDesktopIcon,
  DocumentTextIcon,
  EnvelopeIcon,
  HomeIcon,
  LinkIcon,
  MagnifyingGlassIcon,
  MoonIcon,
  PencilIcon,
  RssIcon,
  SignalIcon,
  SunIcon,
} from '@heroicons/react/24/outline';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTheme } from 'next-themes';
import { usePathname, useRouter } from 'next/navigation';
import {
  type ComponentType,
  type KeyboardEvent as ReactKeyboardEvent,
  type SVGProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** Fire this on `window` to open the palette from anywhere. */
export const OPEN_COMMAND_PALETTE_EVENT = 'open-command-palette';

type Post = { slug: string; title: string };
type Icon = ComponentType<SVGProps<SVGSVGElement>>;

const SECTION_ORDER: Command['section'][] = [
  'Navigation',
  'Writing',
  'Links',
  'Theme',
  'Actions',
];

const ICONS: Record<string, Icon> = {
  'copy-url': LinkIcon,
  email: EnvelopeIcon,
  home: HomeIcon,
  publications: DocumentTextIcon,
  resources: LinkIcon,
  resume: DocumentTextIcon,
  rss: RssIcon,
  status: SignalIcon,
  'theme-dark': MoonIcon,
  'theme-light': SunIcon,
  'theme-system': ComputerDesktopIcon,
  writing: PencilIcon,
};

function iconFor(command: Command): Icon {
  if (ICONS[command.id]) return ICONS[command.id];
  if (command.section === 'Writing') return PencilIcon;
  return command.external ? ArrowTopRightOnSquareIcon : LinkIcon;
}

/** Every word of the query has to appear somewhere in the command. */
function matches(command: Command, query: string) {
  const haystack =
    `${command.name} ${command.keywords ?? ''} ${command.section} ${command.hint ?? ''}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/u)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

export default function CommandPalette({ posts }: { posts: Post[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastFocused = useRef<HTMLElement | null>(null);
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme, theme } = useTheme();
  const reduceMotion = useReducedMotion();

  const allCommands = useMemo<Command[]>(
    () => [
      ...commands,
      ...posts.map((post) => ({
        href: `/writing/${post.slug}`,
        id: `post-${post.slug}`,
        name: post.title,
        section: 'Writing' as const,
      })),
    ],
    [posts],
  );

  const results = useMemo(() => {
    const filtered = allCommands.filter((command) => matches(command, query));
    return SECTION_ORDER.flatMap((section) =>
      filtered.filter((command) => command.section === section),
    );
  }, [allCommands, query]);

  const close = useCallback(() => {
    setOpen(false);
    lastFocused.current?.focus?.();
  }, []);

  const show = useCallback(() => {
    lastFocused.current = document.activeElement as HTMLElement | null;
    setQuery('');
    setActive(0);
    setCopied(false);
    setOpen(true);
  }, []);

  // Global shortcut and the custom event used by the menu button.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (open) close();
        else show();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener(OPEN_COMMAND_PALETTE_EVENT, show);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener(OPEN_COMMAND_PALETTE_EVENT, show);
    };
  }, [close, open, show]);

  // Focus the input and stop the page behind from scrolling while open.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Keep the highlighted row in view when moving with the arrow keys.
  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${active}"]`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const run = useCallback(
    (command: Command) => {
      if (command.run === 'copy-url') {
        void navigator.clipboard?.writeText(window.location.href);
        setCopied(true);
        window.setTimeout(close, 700);
        return;
      }
      if (command.run?.startsWith('theme-')) {
        setTheme(command.run.replace('theme-', ''));
        return; // stay open so the change is visible and reversible
      }
      if (command.href) {
        const isPage = command.href.startsWith('/') && !command.external;
        if (isPage) router.push(command.href);
        else if (command.href.startsWith('mailto:'))
          window.location.href = command.href;
        else window.open(command.href, '_blank', 'noopener,noreferrer');
      }
      close();
    },
    [close, router, setTheme],
  );

  const onInputKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((index) => (index + 1) % Math.max(results.length, 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive(
        (index) =>
          (index - 1 + Math.max(results.length, 1)) %
          Math.max(results.length, 1),
      );
    } else if (event.key === 'Home') {
      event.preventDefault();
      setActive(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      setActive(Math.max(results.length - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const command = results[active];
      if (command) run(command);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'Tab') {
      event.preventDefault(); // single focus stop: keep focus in the dialog
    }
  };

  const isCurrent = (command: Command) =>
    (command.href !== undefined && command.href === pathname) ||
    command.run === `theme-${theme}`;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-[100] flex items-start justify-center bg-white/60 px-4 pt-[14vh] backdrop-blur-sm dark:bg-black/60"
          exit={{ opacity: 0 }}
          initial={{ opacity: 0 }}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) close();
          }}
          transition={{ duration: reduceMotion ? 0 : 0.12 }}
        >
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            aria-label="Command palette"
            aria-modal="true"
            className={cn(
              'w-full max-w-lg overflow-hidden rounded-xl',
              'border border-black/10 bg-white shadow-2xl dark:border-white/10 dark:bg-gray-900',
            )}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.98, y: -8 }
            }
            role="dialog"
            transition={{ duration: reduceMotion ? 0 : 0.14, ease: 'easeOut' }}
          >
            <div className="flex items-center gap-3 border-b border-black/10 px-4 dark:border-white/10">
              <MagnifyingGlassIcon
                aria-hidden="true"
                className="text-quaternary h-5 w-5 shrink-0"
              />
              <input
                aria-activedescendant={
                  results[active] ? `cmd-${results[active].id}` : undefined
                }
                aria-autocomplete="list"
                aria-controls="command-palette-list"
                aria-expanded="true"
                aria-label="Search pages, articles and actions"
                autoCapitalize="off"
                autoComplete="off"
                autoCorrect="off"
                className="text-primary h-12 w-full bg-transparent text-base outline-none placeholder:text-black/40 dark:placeholder:text-white/40"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActive(0);
                }}
                onKeyDown={onInputKeyDown}
                placeholder="Where to?"
                ref={inputRef}
                role="combobox"
                spellCheck={false}
                type="text"
                value={query}
              />
              <kbd className="text-quaternary hidden shrink-0 rounded border border-black/10 px-1.5 py-0.5 font-mono text-[11px] sm:block dark:border-white/10">
                esc
              </kbd>
            </div>

            <div
              className="max-h-[min(50vh,22rem)] overflow-y-auto overscroll-contain p-2"
              id="command-palette-list"
              ref={listRef}
              role="listbox"
            >
              {results.length === 0 && (
                <p className="text-tertiary px-3 py-8 text-center text-sm">
                  Nothing found for “{query}”.
                </p>
              )}
              {results.map((command, index) => {
                const Icon = iconFor(command);
                const firstOfSection =
                  index === 0 || results[index - 1].section !== command.section;
                const selected = index === active;
                return (
                  <div key={command.id}>
                    {firstOfSection && (
                      <p
                        className="text-quaternary px-3 pt-3 pb-1 text-xs"
                        role="presentation"
                      >
                        {command.section}
                      </p>
                    )}
                    <div
                      aria-selected={selected}
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm',
                        selected
                          ? 'text-primary bg-gray-200 dark:bg-gray-800'
                          : 'text-secondary',
                      )}
                      data-index={index}
                      id={`cmd-${command.id}`}
                      onClick={() => run(command)}
                      onMouseMove={() => {
                        if (!selected) setActive(index);
                      }}
                      role="option"
                    >
                      <Icon
                        aria-hidden="true"
                        className="text-tertiary h-4 w-4 shrink-0"
                      />
                      <span className="grow truncate">{command.name}</span>
                      {command.id === 'copy-url' && copied ? (
                        <span className="text-tertiary shrink-0 text-xs">
                          copied
                        </span>
                      ) : isCurrent(command) ? (
                        <span className="text-quaternary shrink-0 text-xs">
                          current
                        </span>
                      ) : command.hint ? (
                        <span className="text-quaternary hidden shrink-0 text-xs sm:block">
                          {command.hint}
                        </span>
                      ) : null}
                      {selected && (
                        <ArrowUturnLeftIcon
                          aria-hidden="true"
                          className="text-quaternary h-3.5 w-3.5 shrink-0 -scale-y-100"
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="text-quaternary hidden items-center gap-4 border-t border-black/10 px-4 py-2 text-xs sm:flex dark:border-white/10">
              <span>
                <kbd className="font-mono">↑↓</kbd> navigate
              </span>
              <span>
                <kbd className="font-mono">↵</kbd> open
              </span>
              <span className="ml-auto">
                <kbd className="font-mono">⌘K</kbd> toggle
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
