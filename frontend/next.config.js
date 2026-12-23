/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // `next dev` only: open the site as 127.0.0.1 too, and do not write an AGENTS.md into the project.
  allowedDevOrigins: ['127.0.0.1'],
  agentRules: false,
  experimental: { agentUpgrade: false },
  env: {
    // Fix C-1: must be the bare origin — no /api/v1 suffix.
    // api.ts builds every path as `${API_URL}/api/v1/...`, so adding /api/v1 here
    // would produce double-prefixed URLs like /api/v1/api/v1/surveys/ → 404.
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000',
  },
  images: {
    // Every picture comes from public/, so no other host is allowed here: the optimizer must not work on foreign files.
    // An address with a query string must be listed with it; change it here together with the page.
    localPatterns: [
      { pathname: '/assets/**', search: '' },
      { pathname: '/assets/left2.jpg', search: '?v=20261109-1326' },
    ],
    // The qualities used by the pages; Next.js answers any other one with 400.
    qualities: [75, 80, 85],
  },
}

// Authenticated pages must never be served from the browser's HTTP cache or its back/forward cache,
// so Back after logout / session expiry cannot reveal a stale private page.
const PRIVATE = ['/dashboard', '/surveys', '/questionnaire', '/results', '/history', '/action-plan',
                 '/compare', '/courses', '/documents', '/profile', '/admin'];

// Every page: another site must not show ours inside its own page (a trap for the password on /login),
// and gets no more than our address as the referrer. The backend sends the same ones for its pages.
const EVERY_PAGE = [
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
  { key: 'X-Frame-Options', value: 'DENY' },   // the same for old browsers
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
];

nextConfig.headers = async () => [
  { source: '/:path*', headers: EVERY_PAGE },
  ...PRIVATE.flatMap((p) => [p, `${p}/:path*`].map((source) => ({
    source,
    headers: [{ key: 'Cache-Control', value: 'no-store, max-age=0' }],
  }))),
];

module.exports = nextConfig
