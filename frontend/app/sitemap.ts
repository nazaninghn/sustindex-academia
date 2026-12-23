import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site-url';

/** /sitemap.xml: the pages a visitor can read without an account. */
export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/about', '/register', '/login'].map((path) => ({ url: SITE_URL + path }));
}
