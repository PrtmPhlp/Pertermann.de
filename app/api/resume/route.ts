import { getClientIp } from '@/lib/resume/request';
import { ResumeUnavailableError, getResumeMarkdown } from '@/lib/resume/source';
import {
  PASSWORD_LINK,
  hashAddress,
  issueVisit,
  recordEvent,
  verifyVisit,
} from '@/lib/resume/store';
import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';

const RESUME_PASSWORD = process.env.RESUME_PASSWORD;
const RATE_LIMIT_WINDOW_MS = Number(
  process.env.RESUME_RATE_LIMIT_WINDOW_MS ?? 900_000,
);
const RATE_LIMIT_MAX_ATTEMPTS = Number(
  process.env.RESUME_RATE_LIMIT_MAX_ATTEMPTS ?? 10,
);
const MAX_TRACKED_CLIENTS = 10_000;
const MAX_BODY_BYTES = 1024;

type AttemptEntry = {
  count: number;
  resetAt: number;
};

const attempts = new Map<string, AttemptEntry>();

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
    const clientIp = getClientIp(request.headers);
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

    const content = await getResumeMarkdown();
    const visit = issueVisit(PASSWORD_LINK);
    recordEvent({
      ip: hashAddress(clientIp),
      link: PASSWORD_LINK,
      sid: verifyVisit(visit)?.sid,
      type: 'load',
      ua: request.headers.get('user-agent') ?? undefined,
      via: 'web',
    });

    return jsonNoStore({ content, visit }, 200);
  } catch (error) {
    if (error instanceof SyntaxError) {
      return jsonNoStore({ error: 'Ungültige Anfrage' }, 400);
    }

    if (error instanceof ResumeUnavailableError) {
      return jsonNoStore({ error: error.message }, error.status);
    }

    console.error('Unexpected resume API error:', error);
    return jsonNoStore({ error: 'Interner Fehler' }, 500);
  }
}
