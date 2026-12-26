import { NextRequest, NextResponse } from 'next/server';

/**
 * Per-request Content-Security-Policy with a fresh nonce (from Thali). Next stamps
 * the nonce on its own scripts; 'strict-dynamic' lets them load Google Identity.
 */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64');
  const isDev = process.env.NODE_ENV === 'development';

  const csp = [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? ` 'unsafe-eval'` : ''}`,
    // Google Identity injects its button stylesheet and inline styles.
    `style-src 'self' 'unsafe-inline' https://accounts.google.com`,
    `font-src 'self'`,
    `img-src 'self' data: blob:`,
    // The two food databases the app asks directly (lib/webFood.ts).
    `connect-src 'self' https://accounts.google.com https://api.nal.usda.gov https://search.openfoodfacts.org`,
    `frame-src https://accounts.google.com`,
    `worker-src 'self'`,
    `manifest-src 'self'`,
    `object-src 'none'`,
    `base-uri 'self'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ');

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: ['/((?!api|_next/static|_next/image|favicon.ico|sw.js|manifest.json|icons/).*)'],
};
