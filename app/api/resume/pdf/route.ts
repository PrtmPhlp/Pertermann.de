import { renderResumePdf } from '@/lib/resume/pdf';
import { NO_STORE_HEADERS, getClientIp } from '@/lib/resume/request';
import { getResumeMarkdown } from '@/lib/resume/source';
import {
  PASSWORD_LINK,
  hashAddress,
  recordEvent,
  verifyVisit,
} from '@/lib/resume/store';
import type { NextRequest } from 'next/server';

/** PDF for visitors who came in with the shared password (no link code). */
export async function GET(request: NextRequest) {
  const visit = verifyVisit(request.nextUrl.searchParams.get('v'));
  if (visit?.link !== PASSWORD_LINK) {
    return new Response('Not found\n', {
      headers: NO_STORE_HEADERS,
      status: 404,
    });
  }

  try {
    const pdf = await renderResumePdf(await getResumeMarkdown());
    recordEvent({
      ip: hashAddress(getClientIp(request.headers)),
      link: PASSWORD_LINK,
      sid: visit.sid,
      type: 'export',
      ua: request.headers.get('user-agent') ?? undefined,
      via: 'web',
    });
    return new Response(Buffer.from(pdf), {
      headers: {
        ...NO_STORE_HEADERS,
        'Content-Disposition': 'attachment; filename="pertermann-resume.pdf"',
        'Content-Type': 'application/pdf',
      },
    });
  } catch (error) {
    console.error('resume pdf failed', error);
    return new Response('Resume is unavailable right now.\n', {
      headers: NO_STORE_HEADERS,
      status: 502,
    });
  }
}
