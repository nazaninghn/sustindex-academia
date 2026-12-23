import type { Metadata } from 'next';
import { pageTitle } from '@/lib/page-titles';

/** For search engines; in the browser components/PageTitle.tsx takes over. */
export const metadata: Metadata = { title: pageTitle('/login', 'en') };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
