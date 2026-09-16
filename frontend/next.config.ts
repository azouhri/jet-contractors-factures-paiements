import type { NextConfig } from 'next';

// Where the Django backend lives, as seen from the Next.js server process.
// Browser requests go to `/api/...` on the same origin; in production nginx forwards
// them to the backend, and in development (or when port 3000 is opened directly)
// the rewrite below does the same job.
const apiProxyTarget = process.env.API_PROXY_TARGET || 'http://localhost:8000';

const nextConfig: NextConfig = {
  output: 'standalone',
  // Django routes end with a slash; without this Next.js would answer 308 redirects
  // to the slash-less URL before the /api rewrite runs.
  skipTrailingSlashRedirect: true,
  async rewrites() {
    // `:path*` drops a trailing slash, so keep an explicit rule for slash-terminated URLs
    return [
      { source: '/api/:path*/', destination: `${apiProxyTarget}/api/:path*/` },
      { source: '/api/:path*', destination: `${apiProxyTarget}/api/:path*` },
      { source: '/media/:path*', destination: `${apiProxyTarget}/media/:path*` },
    ];
  },
};

export default nextConfig;
