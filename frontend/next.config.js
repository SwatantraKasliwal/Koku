const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');

// Outside Docker, take the one value the web app needs from the project's .env. The
// rest (database, JWT secret) is the backend's business and stays out of this process.
const envFile = path.join(__dirname, '../.env');
if (!process.env.GOOGLE_CLIENT_ID && fs.existsSync(envFile)) {
  process.env.GOOGLE_CLIENT_ID = parseEnv(fs.readFileSync(envFile, 'utf8')).GOOGLE_CLIENT_ID ?? '';
}

// Stamped into the app and served at /version, so an open app can tell it is out of date.
process.env.BUILD_ID ??= Date.now().toString(36);

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  env: { BUILD_ID: process.env.BUILD_ID },
  agentRules: false,
  experimental: { agentUpgrade: false },

  // /api/* is proxied to the backend, so the browser only ever sees one origin.
  async rewrites() {
    const dest = process.env.API_URL ?? 'http://localhost:5050';
    return [{ source: '/api/:path*', destination: `${dest}/api/:path*` }];
  },

  // The per-request, nonce-based Content-Security-Policy is set in src/proxy.ts.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=15552000; includeSubDomains' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache' }] },
    ];
  },
};

module.exports = nextConfig;
