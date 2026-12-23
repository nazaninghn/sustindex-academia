import LandingPage from './LandingPage';
import StructuredData from '@/components/StructuredData';
import { pageMetadata } from '@/lib/page-metadata';

export const metadata = pageMetadata('/', 'en');

export default function Page() {
  return <><StructuredData lang="en" /><LandingPage /></>;
}
