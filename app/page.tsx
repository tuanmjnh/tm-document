import { Suspense } from 'react';
import { TmDocumentShell } from '@/components/TmDocumentShell';

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <TmDocumentShell routeView="dashboard" />
    </Suspense>
  );
}
