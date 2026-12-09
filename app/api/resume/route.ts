import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';

const RESUME_PASSWORD = process.env.RESUME_PASSWORD;
const RESUME_CDN_URL = process.env.RESUME_CDN_URL;
const RESUME_CDN_USER = process.env.RESUME_CDN_USER;
const RESUME_CDN_PASS = process.env.RESUME_CDN_PASS;

const RATE_LIMIT_WINDOW_MS = Number(
  process.env.RESUME_RATE_LIMIT_WINDOW_MS ?? 900_000,
);
const RATE_LIMIT_MAX_ATTEMPTS = Number(
  process.env.RESUME_RATE_LIMIT_MAX_ATTEMPTS ?? 10,
);
const CDN_TIMEOUT_MS = Number(process.env.RESUME_CDN_TIMEOUT_MS ?? 5000);
// Number of trusted reverse proxies in front of the app. Each one appends the
// address it saw to X-Forwarded-For, so the real client is that many entries
// from the right; everything further left is supplied by the client.
const TRUSTED_PROXY_HOPS = Math.max(
  1,
  Number(process.env.RESUME_TRUSTED_PROXY_HOPS ?? 1),
);
const MAX_TRACKED_CLIENTS = 10_000;
const MAX_BODY_BYTES = 1024;

type AttemptEntry = {
  count: number;
  resetAt: number;
};

const attempts = new Map<string, AttemptEntry>();

function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const chain = forwarded
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const client = chain.at(-TRUSTED_PROXY_HOPS) ?? chain[0];
    if (client) return client;
  }

  const realIp = request.headers.get('x-real-ip');
  return realIp?.trim() || 'unknown';
}

function checkRateLimit(clientId: string): boolean {
  const now = Date.now();
  const current = attempts.get(clientId);

  if (!current || now > current.resetAt) {
    // Keep the map bounded: drop expired entries, then the oldest ones.
    if (attempts.size >= MAX_TRACKED_CLIENTS) {
      for (const [key, entry] of attempts) {
        if (now > entry.resetAt) attempts.delete(key);
      }
      for (const key of attempts.keys()) {
        if (attempts.size < MAX_TRACKED_CLIENTS) break;
        attempts.delete(key);
      }
    }
    attempts.set(clientId, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }

  if (current.count >= RATE_LIMIT_MAX_ATTEMPTS) {
    return false;
  }

  current.count += 1;
  attempts.set(clientId, current);
  return true;
}

function passwordMatches(candidate: unknown, expected: string): boolean {
  if (typeof candidate !== 'string') return false;
  // Hash both sides so the comparison is constant-time and length-independent.
  const a = createHash('sha256').update(candidate).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

const ALLOWED_CDN_HOSTS = new Set(['files.pertermann.de', 'fileserver']);

function getSafeResumeUrl(): URL | null {
  if (!RESUME_CDN_URL) return null;
  try {
    const url = new URL(RESUME_CDN_URL);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    if (!ALLOWED_CDN_HOSTS.has(url.hostname)) return null;
    return url;
  } catch {
    return null;
  }
}

function looksLikeHtmlDocument(content: string): boolean {
  return /^\s*<(?:!doctype|html|head|body)\b/i.test(content);
}

function jsonNoStore(body: Record<string, unknown>, status: number) {
  return NextResponse.json(body, {
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
    },
    status,
  });
}

export async function POST(request: NextRequest) {
  if (!RESUME_PASSWORD) {
    return jsonNoStore({ error: 'Server-Konfiguration fehlt' }, 500);
  }

  try {
    const clientIp = getClientIp(request);
    if (!checkRateLimit(`resume:${clientIp}`)) {
      return jsonNoStore({ error: 'Zu viele Versuche. Später erneut.' }, 429);
    }

    const rawBody = await request.text();
    if (rawBody.length > MAX_BODY_BYTES) {
      return jsonNoStore({ error: 'Ungültige Anfrage' }, 400);
    }
    const body: unknown = JSON.parse(rawBody);
    const password =
      typeof body === 'object' && body !== null
        ? (body as { password?: unknown }).password
        : undefined;

    if (!passwordMatches(password, RESUME_PASSWORD)) {
      return jsonNoStore({ error: 'Falsches Passwort' }, 401);
    }

    // Fetch resume from external CDN with Basic Auth
    if (!RESUME_CDN_PASS) {
      return jsonNoStore({ error: 'CDN-Konfiguration fehlt' }, 500);
    }

    const safeResumeUrl = getSafeResumeUrl();
    if (!safeResumeUrl) {
      return jsonNoStore({ error: 'Ungültige CDN-URL' }, 500);
    }

    const credentials = Buffer.from(
      `${RESUME_CDN_USER}:${RESUME_CDN_PASS}`,
    ).toString('base64');

    const cdnResponse = await fetch(safeResumeUrl, {
      cache: 'no-store',
      headers: {
        Accept: 'text/markdown,text/plain;q=0.9,*/*;q=0.1',
        Authorization: `Basic ${credentials}`,
      },
      signal: AbortSignal.timeout(CDN_TIMEOUT_MS),
    });

    if (!cdnResponse.ok) {
      console.error('CDN fetch failed:', cdnResponse.status);
      return jsonNoStore(
        { error: 'Lebenslauf konnte nicht geladen werden' },
        502,
      );
    }

    const content = await cdnResponse.text();
    const contentType = cdnResponse.headers.get('content-type') ?? '';

    if (contentType.includes('text/html') || looksLikeHtmlDocument(content)) {
      console.error('CDN returned unexpected HTML response.');
      return jsonNoStore(
        { error: 'Lebenslauf konnte nicht geladen werden' },
        502,
      );
    }

    return jsonNoStore({ content }, 200);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonNoStore({ error: 'Ungültige Anfrage' }, 400);
    }

    const isTimeout =
      (error instanceof DOMException && error.name === 'TimeoutError') ||
      (error instanceof Error && error.name === 'AbortError');

    if (isTimeout) {
      console.error('CDN fetch timed out');
      return jsonNoStore(
        { error: 'Lebenslauf konnte nicht geladen werden (Timeout)' },
        504,
      );
    }

    console.error('Unexpected resume API error:', error);
    return jsonNoStore({ error: 'Interner Fehler' }, 500);
  }
}
