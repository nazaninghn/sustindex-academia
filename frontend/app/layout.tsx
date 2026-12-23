import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { LangProvider } from '@/lib/i18n';
import AuthGate from '@/components/AuthGate';
import HtmlTag from '@/components/HtmlTag';
import PageAddress from '@/components/PageAddress';
import PageTitle from '@/components/PageTitle';
import { LINK_PREVIEW, SITE_DESCRIPTION } from '@/lib/page-titles';
import { SITE_URL } from '@/lib/site-url';

/* The title of the browser tab comes from components/PageTitle.tsx, the preview picture from app/opengraph-image.jpg */
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  description: SITE_DESCRIPTION,
  openGraph: LINK_PREVIEW,
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Fix C-01: JSX comment nodes are siblings in the return — two roots crash
  // compilation.  Moved to a JS-style // comment here (outside JSX).
  return (
    <LangProvider>
      <HtmlTag>
        <PageTitle />
        <PageAddress site={SITE_URL} />
        <AuthProvider>
          <AuthGate>{children}</AuthGate>
        </AuthProvider>
      </HtmlTag>
    </LangProvider>
  );
}
