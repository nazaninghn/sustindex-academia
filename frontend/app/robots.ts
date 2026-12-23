import type { MetadataRoute } from 'next';
import { PROTECTED_PREFIXES } from '@/lib/auth-paths';
import { SITE_URL } from '@/lib/site-url';

/** /robots.txt: search engines may read the public pages. The others only show the login page to them. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: [...PROTECTED_PREFIXES, '/reset-password'] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
