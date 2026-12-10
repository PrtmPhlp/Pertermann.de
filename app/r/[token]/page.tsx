import { getClientIp } from '@/lib/resume/request';
import { getResumeMarkdown } from '@/lib/resume/source';
import {
  hashAddress,
  issueVisit,
  looksLikeBot,
  recordEvent,
  resolveToken,
  verifyVisit,
} from '@/lib/resume/store';
import { SSH_HOST } from '@/lib/resume/text';
import ResumeDocument from '@/ui/resume/ResumeDocument';
import Tracker from '@/ui/resume/Tracker';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  description: 'Lebenslauf',
  robots: { follow: false, index: false },
  title: 'Resume',
};

/** The resume behind a personal link: no password, and every visit is logged. */
export default async function PersonalResume({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const link = resolveToken((await params).token);
  if (!link) notFound();

  const markdown = await getResumeMarkdown();
  const requestHeaders = await headers();
  const userAgent = requestHeaders.get('user-agent');
  const bot = looksLikeBot(userAgent);
  const visit = issueVisit(link.token);

  recordEvent({
    ip: hashAddress(getClientIp(requestHeaders)),
    link: link.token,
    sid: verifyVisit(visit)?.sid,
    type: bot ? 'preview' : 'load',
    ua: userAgent ?? undefined,
    via: 'web',
  });

  return (
    <>
      <ResumeDocument
        markdown={markdown}
        pdfHref={`/r/${link.token}/pdf?v=${encodeURIComponent(visit)}`}
        sshHint={`ssh ${link.token}@${SSH_HOST}`}
      />
      <Tracker link={link.token} visit={visit} />
    </>
  );
}
