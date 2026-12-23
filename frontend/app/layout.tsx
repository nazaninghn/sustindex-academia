import type { Metadata } from 'next';
import './globals.css';
import { AuthProvider } from '@/lib/auth';
import { LangProvider } from '@/lib/i18n';
import AuthGate from '@/components/AuthGate';
import PageTitle from '@/components/PageTitle';
import { SITE_DESCRIPTION } from '@/lib/page-titles';

/* The title comes from components/PageTitle.tsx */
export const metadata: Metadata = {
  description: SITE_DESCRIPTION,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  // Fix C-01: JSX comment nodes are siblings in the return — two roots crash
  // compilation.  Moved to a JS-style // comment here (outside JSX).
  // Fix H-07 / L-10: suppressHydrationWarning prevents the React hydration
  // mismatch warning caused by LangProvider's useEffect updating lang="en"
  // to "tr" on the client side after SSR.  The attribute is intentionally
  // different between server render and first paint.
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <LangProvider>
          <PageTitle />
          <AuthProvider>
            <AuthGate>{children}</AuthGate>
          </AuthProvider>
        </LangProvider>
      </body>
    </html>
  );
}
