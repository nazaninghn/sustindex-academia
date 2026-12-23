/* The public address of the site, for the texts that need a full one: link previews, robots.txt and the sitemap.
 * Plain TypeScript with no imports, so Node's test runner can execute it directly (tests/link-preview.test.mjs).
 */

type Env = Record<string, string | undefined>;

/** NEXT_PUBLIC_SITE_URL, else the production address Vercel reports. A wrong value must not break the build. */
export function siteUrl(env: Env): string {
  const vercel = env.VERCEL_PROJECT_PRODUCTION_URL;
  for (const address of [env.NEXT_PUBLIC_SITE_URL, vercel && `https://${vercel}`]) {
    if (address && /^https:\/\//.test(address) && URL.canParse(address)) return new URL(address).origin;
  }
  return 'https://sustindex-academia.vercel.app';
}

export const SITE_URL = siteUrl(process.env);
