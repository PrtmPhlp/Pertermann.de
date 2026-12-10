/** Request helpers shared by the resume routes. */

// Number of trusted reverse proxies in front of the app. Each one appends the
// address it saw to X-Forwarded-For, so the real client is that many entries
// from the right; everything further left is supplied by the client.
const TRUSTED_PROXY_HOPS = Math.max(
  1,
  Number(process.env.RESUME_TRUSTED_PROXY_HOPS ?? 1),
);

export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    const chain = forwarded
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean);
    const client = chain.at(-TRUSTED_PROXY_HOPS) ?? chain[0];
    if (client) return client;
  }
  return headers.get('x-real-ip')?.trim() || 'unknown';
}

export const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};

const CLI_PATTERN = /^(curl|wget|httpie|xh)\b/iu;
export const isCli = (userAgent: string | null) =>
  CLI_PATTERN.test(userAgent ?? '');
