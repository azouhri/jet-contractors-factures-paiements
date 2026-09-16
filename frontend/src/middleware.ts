import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// Paths that do NOT require authentication
const publicPaths = ['/login', '/forgot-password', '/reset-password', '/api'];

// Middleware to protect routes
export function middleware(request: NextRequest) {
  // Check if the path is public
  const path = request.nextUrl.pathname;
  const isPublicPath = publicPaths.some(
    (publicPath) => path === publicPath || path.startsWith(`${publicPath}/`)
  );

  // Check if path is for static assets or Next.js internals
  const isStaticOrInternal =
    path.startsWith('/_next') ||
    path.startsWith('/_static') ||
    path.startsWith('/_vercel') ||
    /\.[a-zA-Z0-9]+$/.test(path); // Files like favicon.ico, robots.txt, etc.

  // Check if user is authenticated (via the 'authenticated' cookie)
  const authenticated = request.cookies.get('authenticated')?.value === 'true';

  // If the path is not public and the user is not authenticated and it's not a static asset
  if (!isPublicPath && !authenticated && !isStaticOrInternal) {
    // Store the original URL to redirect back after login
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.searchParams.set('redirect', request.nextUrl.pathname);

    // Return a redirect response
    return NextResponse.redirect(url);
  }

  // If trying to access login page while already logged in
  if ((path === '/login' || path === '/') && authenticated) {
    const url = request.nextUrl.clone();
    url.pathname = '/dashboard';
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

// Define which paths this middleware should run on
export const config = {
  matcher: [
    /*
     * Match all paths except for:
     * 1. /_next (Next.js internals)
     * 2. /_static (inside /public)
     * 3. /_vercel (Vercel internals)
     * 4. all files in the /public (favicon, robots.txt, etc.)
     */
    '/((?!_next|_static|_vercel|[\\w-]+\\.\\w+).*)',
  ],
};
