// The security headers of the pages (next.config.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const config = createRequire(import.meta.url)('../next.config.js');
const of = (rules, source) => Object.fromEntries(rules.filter((r) => r.source === source).flatMap((r) => r.headers.map((h) => [h.key, h.value])));

test('no page can be shown inside a page of another site', async () => {
  const every = of(await config.headers(), '/:path*');   // matches "/" too
  assert.equal(every['Content-Security-Policy'], "frame-ancestors 'none'");
  assert.equal(every['X-Frame-Options'], 'DENY');
  assert.equal(every['X-Content-Type-Options'], 'nosniff');
  assert.equal(every['Referrer-Policy'], 'strict-origin-when-cross-origin');
  // Google sign-in opens a window that has to reach ours: this header would cut it off.
  assert.equal(every['Cross-Origin-Opener-Policy'], undefined);
});

test('the pages of a signed-in user are still not kept by the browser', async () => {
  const rules = await config.headers();
  for (const page of ['/dashboard', '/history', '/profile', '/admin']) {
    for (const source of [page, `${page}/:path*`]) assert.equal(of(rules, source)['Cache-Control'], 'no-store, max-age=0', source);
  }
});
