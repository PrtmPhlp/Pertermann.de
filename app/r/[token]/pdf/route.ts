import { renderResumePdf } from '@/lib/resume/pdf';
import { NO_STORE_HEADERS, getClientIp, isCli } from '@/lib/resume/request';
import { ResumeUnavailableError, getResumeMarkdown } from '@/lib/resume/source';
import {
  hashAddress,
  looksLikeBot,
  recordEvent,
  resolveToken,
  verifyVisit,
} from '@/lib/resume/store';
import type { NextRequest } from 'next/server';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const link = resolveToken((await params).token);
  if (!link) {
    return new Response('Not found\n', {
      headers: NO_STORE_HEADERS,
      status: 404,
    });
  }

  let pdf: Uint8Array;
  try {
    pdf = await renderResumePdf(await getResumeMarkdown());
  } catch (error) {
    console.error('resume pdf failed', error);
    const status = error instanceof ResumeUnavailableError ? error.status : 500;
    return new Response('Resume is unavailable right now.\n', {
      headers: NO_STORE_HEADERS,
      status,
    });
  }

  const userAgent = request.headers.get('user-agent');
  // The page adds ?v=<visit>, which ties the download to that visit.
  const visit = verifyVisit(request.nextUrl.searchParams.get('v'));
  recordEvent({
    ip: hashAddress(getClientIp(request.headers)),
    link: link.token,
    sid: visit?.link === link.token ? visit.sid : undefined,
    type: !isCli(userAgent) && looksLikeBot(userAgent) ? 'preview' : 'export',
    ua: userAgent ?? undefined,
    via: isCli(userAgent) ? 'curl' : 'web',
  });

  return new Response(Buffer.from(pdf), {
    headers: {
      ...NO_STORE_HEADERS,
      'Content-Disposition': 'attachment; filename="pertermann-resume.pdf"',
      'Content-Type': 'application/pdf',
    },
  });
}
