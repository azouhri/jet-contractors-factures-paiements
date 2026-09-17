/**
 * Base URL of the application backend, without a trailing slash and without `/api`.
 *
 * - Production (behind nginx): leave NEXT_PUBLIC_API_URL empty -> same-origin `/api/...`.
 * - Local `npm run dev`: also empty; `next.config.ts` proxies `/api/*` to the Django server.
 * - Direct access to another host: NEXT_PUBLIC_API_URL=http://host:8000 (a trailing `/api` is tolerated).
 */
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || '')
  .replace(/\/api\/?$/, '')
  .replace(/\/+$/, '');
