import { card } from '@/lib/resume/text';
import { allWritings } from 'content-collections';

/** `curl pertermann.de`: next.config.js rewrites terminal clients here. */
export function GET() {
  const posts = [...allWritings]
    .sort(
      (a, b) =>
        Number(new Date(b.publishedAt)) - Number(new Date(a.publishedAt)),
    )
    .map(({ slug, title }) => ({ slug, title }));

  return new Response(`${card(posts).join('\n')}\n`, {
    headers: {
      'Cache-Control': 'public, max-age=300',
      'Content-Type': 'text/plain; charset=utf-8',
      Vary: 'User-Agent',
    },
  });
}
