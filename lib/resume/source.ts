/**
 * Loads the resume as Markdown: from the private file server in production,
 * from a local file when RESUME_LOCAL_FILE is set or no file server is
 * configured (default: the example file).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const CDN_TIMEOUT_MS = Number(process.env.RESUME_CDN_TIMEOUT_MS ?? 5000);
const ALLOWED_CDN_HOSTS = new Set(['files.pertermann.de', 'fileserver']);
const CACHE_MS = 60_000;

export class ResumeUnavailableError extends Error {
  constructor(
    message: string,
    readonly status: 500 | 502 | 504,
  ) {
    super(message);
  }
}

function safeCdnUrl(): URL | null {
  const raw = process.env.RESUME_CDN_URL;
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    if (!ALLOWED_CDN_HOSTS.has(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

function looksLikeHtmlDocument(content: string): boolean {
  return /^\s*<(?:!doctype|html|head|body)\b/iu.test(content);
}

let cache: { at: number; markdown: string } | null = null;

async function fetchFromCdn(url: URL): Promise<string> {
  const password = process.env.RESUME_CDN_PASS;
  if (!password)
    throw new ResumeUnavailableError('CDN-Konfiguration fehlt', 500);
  const credentials = Buffer.from(
    `${process.env.RESUME_CDN_USER}:${password}`,
  ).toString('base64');

  let response: Response;
  try {
    response = await fetch(url, {
      cache: 'no-store',
      headers: {
        Accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.1',
        Authorization: `Basic ${credentials}`,
      },
      signal: AbortSignal.timeout(CDN_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout =
      error instanceof Error &&
      (error.name === 'TimeoutError' || error.name === 'AbortError');
    console.error(timeout ? 'CDN fetch timed out' : 'CDN fetch failed', error);
    throw new ResumeUnavailableError(
      timeout
        ? 'Lebenslauf konnte nicht geladen werden (Timeout)'
        : 'Lebenslauf konnte nicht geladen werden',
      timeout ? 504 : 502,
    );
  }

  if (!response.ok) {
    console.error('CDN fetch failed:', response.status);
    throw new ResumeUnavailableError(
      'Lebenslauf konnte nicht geladen werden',
      502,
    );
  }
  const content = await response.text();
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/html') || looksLikeHtmlDocument(content)) {
    console.error('CDN returned unexpected HTML response.');
    throw new ResumeUnavailableError(
      'Lebenslauf konnte nicht geladen werden',
      502,
    );
  }
  return content;
}

export async function getResumeMarkdown(): Promise<string> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.markdown;

  let markdown: string;
  if (process.env.RESUME_CDN_URL && !process.env.RESUME_LOCAL_FILE) {
    const url = safeCdnUrl();
    if (!url) throw new ResumeUnavailableError('Ungültige CDN-URL', 500);
    markdown = await fetchFromCdn(url);
  } else {
    const file = path.resolve(
      /* turbopackIgnore: true */
      process.env.RESUME_LOCAL_FILE ?? 'data/resume.example.md',
    );
    try {
      markdown = await readFile(/* turbopackIgnore: true */ file, 'utf8');
    } catch {
      throw new ResumeUnavailableError(
        'Lebenslauf ist nicht konfiguriert',
        500,
      );
    }
  }

  // Tidy what the line-based renderers do not understand: <br> lines and
  // the trailing double spaces Markdown uses for hard line breaks.
  markdown = markdown
    .replaceAll('\r', '')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => !/^\s*<br\s*\/?>$/iu.test(line))
    .join('\n');

  cache = { at: Date.now(), markdown };
  return markdown;
}
