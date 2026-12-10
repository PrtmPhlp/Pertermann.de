const { withContentCollections } = require('@content-collections/next');

/** @type {import('next').NextConfig} */
const nextConfig = {
  async headers() {
    return [
      {
        headers: [
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains',
          },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
        source: '/:path*',
      },
      {
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
        ],
        source: '/resume',
      },
      {
        headers: [
          {
            key: 'Cache-Control',
            value: 'no-store, no-cache, must-revalidate, max-age=0',
          },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
        source: '/api/resume',
      },
      {
        headers: [
          { key: 'Referrer-Policy', value: 'no-referrer' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
        source: '/r/:path*',
      },
    ];
  },
  output: 'standalone',

  pageExtensions: ['js', 'jsx', 'ts', 'tsx', 'md', 'mdx'],

  poweredByHeader: false,
  // Terminal clients (curl, wget, HTTPie) get plain text instead of HTML.
  async rewrites() {
    const terminal = [
      {
        key: 'user-agent',
        type: 'header',
        value: '([Cc]url|[Ww]get|HTTPie|xh)/.*',
      },
    ];
    return {
      beforeFiles: [
        { destination: '/api/cli', has: terminal, source: '/' },
        {
          destination: '/api/cli/r/:token',
          has: terminal,
          source: '/r/:token',
        },
      ],
    };
  },
  transpilePackages: ['troika-three-text'],
  turbopack: {},
};

module.exports = withContentCollections(nextConfig);
