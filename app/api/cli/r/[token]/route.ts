import { NO_STORE_HEADERS, getClientIp } from '@/lib/resume/request';
import { getResumeMarkdown } from '@/lib/resume/source';
import { hashAddress, recordEvent, resolveToken } from '@/lib/resume/store';
import { renderMarkdown, resumeFooter } from '@/lib/resume/text';
import type { NextRequest } from 'next/server';

const text = (body: string, status = 200) =>
  new Response(body, {
    headers: {
      ...NO_STORE_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
    },
    status,
  });

/** `curl pertermann.de/r/<code>`: the resume as terminal text. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const link = resolveToken((await params).token);
  if (!link) return text('\n  This code is not valid (any more).\n\n', 404);

  let markdown: string;
  try {
    markdown = await getResumeMarkdown();
  } catch {
    return text('\n  The resume is unavailable right now.\n\n', 502);
  }

  recordEvent({
    ip: hashAddress(getClientIp(request.headers)),
    link: link.token,
    type: 'open',
    ua: request.headers.get('user-agent') ?? undefined,
    via: 'curl',
  });

  const { lines } = renderMarkdown(markdown, 80);
  return text(
    `\n${[...lines, ...resumeFooter(link.token)].map((line) => `  ${line}`).join('\n')}\n`,
  );
}
