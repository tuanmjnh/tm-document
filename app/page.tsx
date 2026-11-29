import { Suspense } from 'react';
import { AuthGate } from '@/components/auth/AuthGate';
import { TmDocumentShell } from '@/components/TmDocumentShell';

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <AuthGate>
        <TmDocumentShell routeView="dashboard" />
      </AuthGate>
    </Suspense>
  );
}
