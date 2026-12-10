/**
 * File-based store for personalised resume links and what happened to them.
 *
 * Two files in RESUME_DATA_DIR (default ./.data):
 *   links.json    every link, written only by the owner commands
 *   events.jsonl  one JSON object per line, appended by web, curl and SSH
 *
 * The web app and the SSH service are separate processes that share this
 * directory, so nothing is cached in memory for longer than a file's mtime.
 */
import {
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';

export const DATA_DIR = path.resolve(
  /* turbopackIgnore: true */ process.env.RESUME_DATA_DIR ?? '.data',
);
const LINKS_FILE = path.join(DATA_DIR, 'links.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.jsonl');
const SECRET_FILE = path.join(DATA_DIR, 'secret');

/** Pseudo link for visitors who used the shared password instead of a link. */
export const PASSWORD_LINK = 'password';

export type ResumeLink = {
  createdAt: string;
  expiresAt?: string;
  label: string;
  revokedAt?: string;
  token: string;
};

export type Via = 'web' | 'curl' | 'ssh';

export type ResumeEvent = {
  /** Deepest point reached, 0 to 100. */
  depth?: number;
  /** Short hash of the address, to tell visitors apart without storing IPs. */
  ip?: string;
  link: string;
  /** Milliseconds the page was actually visible / the pager was open. */
  ms?: number;
  /** Last section heading that was on screen. */
  section?: string;
  /** Groups the events of one visit. */
  sid?: string;
  t: string;
  /**
   * load     the page was served to something that does not look like a bot
   * open     the browser confirmed it (ran the page), or curl/SSH showed it
   * preview  fetched by a known bot or link-preview service
   * read     progress report of an open visit (time, depth)
   * export   PDF downloaded or print dialog opened
   */
  type: 'load' | 'open' | 'preview' | 'read' | 'export';
  ua?: string;
  via: Via;
};

function ensureDir() {
  if (!existsSync(/* turbopackIgnore: true */ DATA_DIR))
    mkdirSync(DATA_DIR, { mode: 0o700, recursive: true });
}

// ---------------------------------------------------------------------------
// Links
// ---------------------------------------------------------------------------

let linkCache: { links: ResumeLink[]; mtime: number } | null = null;

export function readLinks(): ResumeLink[] {
  try {
    const mtime = statSync(LINKS_FILE).mtimeMs;
    if (linkCache?.mtime === mtime) return linkCache.links;
    const parsed = JSON.parse(readFileSync(LINKS_FILE, 'utf8')) as {
      links?: ResumeLink[];
    };
    linkCache = { links: parsed.links ?? [], mtime };
    return linkCache.links;
  } catch {
    return [];
  }
}

function writeLinks(links: ResumeLink[]) {
  ensureDir();
  const temporary = `${LINKS_FILE}.${process.pid}.tmp`;
  writeFileSync(temporary, `${JSON.stringify({ links }, null, 2)}\n`, {
    mode: 0o600,
  });
  renameSync(temporary, LINKS_FILE);
  linkCache = null;
}

// No 0/o/1/l/i: the code has to survive being read aloud or typed from paper.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const TOKEN_PATTERN = /^[a-z0-9-]{8,64}$/u;

function randomCode(length: number) {
  let code = '';
  for (let i = 0; i < length; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  return code;
}

function slugify(label: string) {
  return label
    .toLowerCase()
    .normalize('NFKD')
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replaceAll(/^-+|-+$/gu, '')
    .slice(0, 20);
}

/** `Acme GmbH` becomes something like `acme-gmbh-k7m2xq9dpw4c` (60 random bits). */
export function createLink(label: string, days?: number): ResumeLink {
  const clean = label
    .replaceAll(/\p{Cc}/gu, '')
    .trim()
    .slice(0, 80);
  if (!clean) throw new Error('A label is required, e.g. the company name.');
  const slug = slugify(clean);
  const link: ResumeLink = {
    createdAt: new Date().toISOString(),
    label: clean,
    token: `${slug ? `${slug}-` : ''}${randomCode(12)}`,
  };
  if (days && days > 0) {
    link.expiresAt = new Date(Date.now() + days * 86_400_000).toISOString();
  }
  writeLinks([...readLinks(), link]);
  return link;
}

/** Finds a link by token, or by label when exactly one link has it. */
export function findLink(query: string): ResumeLink | undefined {
  const links = readLinks();
  const byToken = links.find((link) => link.token === query);
  if (byToken) return byToken;
  const needle = query.toLowerCase();
  const byLabel = links.filter((link) =>
    link.label.toLowerCase().includes(needle),
  );
  return byLabel.length === 1 ? byLabel[0] : undefined;
}

export function revokeLink(query: string): ResumeLink | undefined {
  const target = findLink(query);
  if (!target || target.revokedAt) return target;
  const revokedAt = new Date().toISOString();
  writeLinks(
    readLinks().map((link) =>
      link.token === target.token ? { ...link, revokedAt } : link,
    ),
  );
  return { ...target, revokedAt };
}

/** The link behind a token, if it exists and may still be used. */
export function resolveToken(token: unknown): ResumeLink | undefined {
  if (typeof token !== 'string' || !TOKEN_PATTERN.test(token)) return undefined;
  const link = readLinks().find((entry) => entry.token === token);
  if (!link || link.revokedAt) return undefined;
  if (link.expiresAt && Date.parse(link.expiresAt) < Date.now())
    return undefined;
  return link;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export function recordEvent(event: Omit<ResumeEvent, 't'>) {
  try {
    ensureDir();
    const line: ResumeEvent = { t: new Date().toISOString(), ...event };
    if (line.ua) line.ua = line.ua.slice(0, 200);
    if (line.section) line.section = line.section.slice(0, 80);
    appendFileSync(EVENTS_FILE, `${JSON.stringify(line)}\n`, { mode: 0o600 });
  } catch (error) {
    // Tracking must never break showing the resume.
    console.error('resume: could not record event', error);
  }
}

export function readEvents(): ResumeEvent[] {
  try {
    return readFileSync(EVENTS_FILE, 'utf8')
      .split('\n')
      .filter(Boolean)
      .flatMap((line) => {
        try {
          return [JSON.parse(line) as ResumeEvent];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

// ---------------------------------------------------------------------------
// Signed visit ids
// ---------------------------------------------------------------------------

function secret(): Buffer {
  try {
    return readFileSync(SECRET_FILE);
  } catch {
    ensureDir();
    const value = randomBytes(32);
    try {
      writeFileSync(SECRET_FILE, value, { flag: 'wx', mode: 0o600 });
      return value;
    } catch {
      return readFileSync(SECRET_FILE); // another process won the race
    }
  }
}

const VISIT_TTL_MS = 12 * 3_600_000;

function sign(payload: string) {
  return createHmac('sha256', secret()).update(payload).digest('base64url');
}

/**
 * A visit id handed to the browser when the resume is shown. Progress reports
 * are only accepted with a valid one, so nobody can invent visits for a link.
 */
export function issueVisit(link: string): string {
  const payload = `${randomBytes(6).toString('base64url')}.${link}.${Date.now() + VISIT_TTL_MS}`;
  return `${payload}.${sign(payload)}`;
}

export function verifyVisit(
  visit: unknown,
): { link: string; sid: string } | undefined {
  if (typeof visit !== 'string' || visit.length > 300) return undefined;
  const cut = visit.lastIndexOf('.');
  if (cut < 0) return undefined;
  const payload = visit.slice(0, cut);
  const given = Buffer.from(visit.slice(cut + 1));
  const expected = Buffer.from(sign(payload));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return undefined;
  }
  const [sid, link, expires] = payload.split('.');
  return !sid || !link || Number(expires) < Date.now()
    ? undefined
    : { link, sid };
}

/** Stable per-address tag that cannot be turned back into the address. */
export function hashAddress(address: string | undefined): string | undefined {
  return !address || address === 'unknown'
    ? undefined
    : createHmac('sha256', secret()).update(address).digest('hex').slice(0, 8);
}

const BOT_PATTERN =
  /bot|crawl|spider|preview|slack|whatsapp|telegram|discord|facebookexternalhit|linkedin|twitter|skype|teams|outlook|safelinks|proofpoint|mimecast|barracuda|headless|lighthouse|python-requests|go-http-client|java\/|okhttp|axios|node-fetch|scrapy|monitor|uptime/iu;

export function looksLikeBot(userAgent: string | null | undefined): boolean {
  return !userAgent || BOT_PATTERN.test(userAgent);
}
