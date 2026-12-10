/**
 * Owner commands: create and revoke links, read the statistics.
 * Reached through `ssh <host> <command>` with the owner's SSH key, or locally
 * with `bun run resume <command>`. There is deliberately no web admin page.
 */
import {
  PASSWORD_LINK,
  type ResumeEvent,
  type ResumeLink,
  createLink,
  findLink,
  readEvents,
  readLinks,
  revokeLink,
} from './store';
import { SITE, SSH_HOST, printable, style, visibleLength } from './text';

const HELP = [
  'links                       list all links',
  'links add <label> [--days N]  create a link, optionally expiring',
  'links revoke <code|label>   disable a link',
  'stats                       one line per link',
  'stats <code|label>          every event of one link',
];

function duration(ms: number) {
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
    : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`;
}

function when(iso: string | undefined) {
  return !iso ? '-' : `${iso.slice(0, 10)} ${iso.slice(11, 16)}`;
}

function table(rows: string[][]): string[] {
  const widths = rows[0].map((_, column) =>
    Math.max(...rows.map((row) => visibleLength(row[column] ?? ''))),
  );
  return rows.map((row, index) => {
    const line = row
      .map(
        (cell, column) =>
          cell + ' '.repeat(widths[column] - visibleLength(cell)),
      )
      .join('  ')
      .trimEnd();
    return index === 0 ? style.dim(line) : line;
  });
}

function state(link: ResumeLink) {
  if (link.revokedAt) return 'revoked';
  if (link.expiresAt && Date.parse(link.expiresAt) < Date.now())
    return 'expired';
  return link.expiresAt ? `until ${link.expiresAt.slice(0, 10)}` : 'active';
}

type Visit = { depth: number; ms: number; section?: string };

/** Collapses the progress reports of each visit into its furthest point. */
function summarise(events: ResumeEvent[]) {
  const visits = new Map<string, Visit>();
  let last: string | undefined;
  const count = { bots: 0, curl: 0, pdf: 0, ssh: 0, unconfirmed: 0 };
  const confirmed = new Set<string>();

  for (const event of events) {
    if (event.type === 'preview') {
      count.bots += 1;
      continue;
    }
    if (event.type === 'load') {
      continue; // counted below, once we know whether the browser confirmed it
    }
    last = event.t;
    if (event.type === 'export') count.pdf += 1;
    if (event.type === 'open' && event.via === 'curl') count.curl += 1;
    if (event.type === 'open' && event.via === 'ssh') count.ssh += 1;
    if (event.type === 'open' && event.via === 'web' && event.sid) {
      confirmed.add(event.sid);
    }
    if (event.type === 'read' && event.sid) {
      const visit = visits.get(event.sid) ?? { depth: 0, ms: 0 };
      visit.ms = Math.max(visit.ms, event.ms ?? 0);
      if ((event.depth ?? 0) >= visit.depth) {
        visit.depth = event.depth ?? 0;
        visit.section = event.section ?? visit.section;
      }
      visits.set(event.sid, visit);
    }
  }
  for (const event of events) {
    if (event.type === 'load' && event.sid && !confirmed.has(event.sid)) {
      count.unconfirmed += 1;
    }
  }

  let deepest: Visit = { depth: 0, ms: 0 };
  let total = 0;
  for (const visit of visits.values()) {
    total += visit.ms;
    if (visit.depth >= deepest.depth) deepest = visit;
  }
  return { ...count, deepest, last, opened: confirmed.size, total };
}

function listLinks(): string[] {
  const links = readLinks();
  if (links.length === 0) {
    return ['No links yet. Create one: links add "Company name"'];
  }
  return table([
    ['LABEL', 'STATE', 'CREATED', 'LINK'],
    ...links.map((link) => [
      printable(link.label),
      state(link),
      link.createdAt.slice(0, 10),
      `${SITE}/r/${link.token}`,
    ]),
  ]);
}

function overview(): string[] {
  const events = readEvents();
  const rows = [
    ...readLinks().map((link) => ({ label: link.label, token: link.token })),
    { label: '(shared password)', token: PASSWORD_LINK },
  ]
    .map((link) => ({
      ...link,
      summary: summarise(events.filter((event) => event.link === link.token)),
    }))
    .filter((row) => row.token !== PASSWORD_LINK || row.summary.last);

  if (rows.length === 0) return ['No links yet.'];
  return [
    ...table([
      [
        'LABEL',
        'OPENED',
        'LAST',
        'READ',
        'REACHED',
        'PDF',
        'CURL',
        'SSH',
        'BOTS',
      ],
      ...rows.map(({ label, summary }) => [
        printable(label),
        String(summary.opened) +
          (summary.unconfirmed ? style.dim(` +${summary.unconfirmed}?`) : ''),
        when(summary.last),
        summary.total ? duration(summary.total) : '-',
        summary.deepest.depth
          ? `${summary.deepest.depth}%${summary.deepest.section ? ` ${printable(summary.deepest.section)}` : ''}`
          : '-',
        String(summary.pdf),
        String(summary.curl),
        String(summary.ssh),
        String(summary.bots),
      ]),
    ]),
    '',
    style.dim(
      'OPENED counts browser visits that ran the page. "+n?" loaded it without confirming (no JavaScript).',
    ),
    style.dim(
      'READ is time with the page visible, summed over visits. BOTS are link previews and scanners.',
    ),
  ];
}

function timeline(query: string): string[] {
  const link =
    query === PASSWORD_LINK
      ? { label: '(shared password)', token: PASSWORD_LINK }
      : findLink(query);
  if (!link) return [`No single link matches "${printable(query)}".`];

  const events = readEvents().filter((event) => event.link === link.token);
  // Keep only the last progress report of each visit.
  const lastRead = new Map<string, ResumeEvent>();
  for (const event of events) {
    if (event.type === 'read' && event.sid) lastRead.set(event.sid, event);
  }
  const shown = events.filter(
    (event) => event.type !== 'read' || lastRead.get(event.sid ?? '') === event,
  );

  const detail = (event: ResumeEvent) => {
    if (event.type === 'read') {
      return `${duration(event.ms ?? 0)}, reached ${event.depth ?? 0}%${event.section ? ` (${printable(event.section)})` : ''}`;
    }
    return printable(event.ua ?? '').slice(0, 60);
  };

  return [
    `${style.bold(printable(link.label))}  ${style.dim(`${SITE}/r/${link.token}`)}`,
    '',
    ...(shown.length === 0
      ? ['Nothing yet.']
      : table([
          ['WHEN (UTC)', 'VIA', 'WHAT', 'VISITOR', 'DETAIL'],
          ...shown.map((event) => [
            when(event.t),
            event.via,
            event.type,
            event.ip ?? '-',
            detail(event),
          ]),
        ])),
  ];
}

/** Runs one owner command and returns the lines to print. */
export function runOwnerCommand(argv: string[]): string[] {
  const [command, ...rest] = argv;

  if (command === 'links') {
    const [action, ...args] = rest;
    if (!action) return listLinks();

    if (action === 'add') {
      const daysAt = args.indexOf('--days');
      const days = daysAt >= 0 ? Number(args[daysAt + 1]) : undefined;
      if (daysAt >= 0 && !(Number(days) > 0)) return ['--days needs a number.'];
      const label = (daysAt >= 0 ? args.toSpliced(daysAt, 2) : args).join(' ');
      try {
        const link = createLink(label, days);
        return [
          `${style.bold(printable(link.label))}${link.expiresAt ? style.dim(`  valid until ${link.expiresAt.slice(0, 10)}`) : ''}`,
          '',
          `  web   ${SITE}/r/${link.token}`,
          `  pdf   ${SITE}/r/${link.token}/pdf`,
          `  curl  curl -L ${SITE}/r/${link.token}`,
          `  ssh   ssh ${link.token}@${SSH_HOST}`,
        ];
      } catch (error) {
        return [
          error instanceof Error ? error.message : 'Could not create link.',
        ];
      }
    }

    if (action === 'revoke') {
      const link = revokeLink(args.join(' '));
      return [
        link
          ? `Revoked: ${printable(link.label)} (${link.token})`
          : 'No single link matches that.',
      ];
    }
  }

  if (command === 'stats') {
    return rest.length > 0 ? timeline(rest.join(' ')) : overview();
  }

  return HELP;
}

export const OWNER_COMMANDS = new Set(['links', 'stats', 'help']);
