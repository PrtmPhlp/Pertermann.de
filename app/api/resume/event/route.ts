import { NO_STORE_HEADERS, getClientIp } from '@/lib/resume/request';
import {
  PASSWORD_LINK,
  hashAddress,
  recordEvent,
  resolveToken,
  verifyVisit,
} from '@/lib/resume/store';
import type { NextRequest } from 'next/server';

const MAX_BODY_BYTES = 600;
const MAX_EVENTS_PER_VISIT = 300;
const MAX_TRACKED_VISITS = 5000;
const TYPES = new Set(['open', 'read', 'export']);

const perVisit = new Map<string, number>();

const done = (status: number) =>
  new Response(null, { headers: NO_STORE_HEADERS, status });

/** Progress reports from the resume page: opened, time read, depth, printed. */
export async function POST(request: NextRequest) {
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return done(400);

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return done(400);
  }

  // Only a visit id that this server signed is accepted, so reports cannot be
  // made up for a link someone merely knows the code of.
  const visit = verifyVisit(body.v);
  if (!visit || typeof body.type !== 'string' || !TYPES.has(body.type)) {
    return done(400);
  }
  if (visit.link !== PASSWORD_LINK && !resolveToken(visit.link))
    return done(400);

  const count = perVisit.get(visit.sid) ?? 0;
  if (count >= MAX_EVENTS_PER_VISIT) return done(429);
  if (perVisit.size >= MAX_TRACKED_VISITS) perVisit.clear();
  perVisit.set(visit.sid, count + 1);

  const number = (value: unknown, max: number) =>
    typeof value === 'number' && Number.isFinite(value)
      ? Math.max(0, Math.min(Math.round(value), max))
      : undefined;

  recordEvent({
    depth: body.type === 'read' ? number(body.depth, 100) : undefined,
    ip: hashAddress(getClientIp(request.headers)),
    link: visit.link,
    ms: body.type === 'read' ? number(body.ms, 86_400_000) : undefined,
    section:
      body.type === 'read' && typeof body.section === 'string'
        ? body.section
        : undefined,
    sid: visit.sid,
    type: body.type as 'open' | 'read' | 'export',
    ua:
      body.type === 'open'
        ? (request.headers.get('user-agent') ?? undefined)
        : undefined,
    via: 'web',
  });
  return done(204);
}
