import NotFoundScene from '@/ui/not-found/NotFoundScene';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  description: 'This page could not be found.',
  title: '404 – Page not found',
};

export default function NotFound() {
  return <NotFoundScene />;
}
