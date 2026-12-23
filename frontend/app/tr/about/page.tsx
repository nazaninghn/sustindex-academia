import AboutPage from '../../about/page';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata = pageMetadata('/about', 'tr');

export default function Page() {
  return <AboutPage />;
}
