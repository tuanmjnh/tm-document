import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { AuthGate } from '@/components/auth/AuthGate';
import { TmDocumentShell, type ViewId } from '@/components/TmDocumentShell';

const ROUTE_VIEWS: ViewId[] = [
  'dashboard',
  'editor',
  'convert',
  'pdf',
  'image',
  'utilities',
  'library',
  'profiles',
  'ai',
  'settings',
];

export function generateStaticParams() {
  return ROUTE_VIEWS.filter((v) => v !== 'dashboard').map((view) => ({ view }));
}

export default async function WorkspaceViewPage({
  params,
}: {
  params: Promise<{ view: string }>;
}) {
  const { view } = await params;
  if (!ROUTE_VIEWS.includes(view as ViewId)) {
    notFound();
  }

  return (
    <Suspense fallback={null}>
      <AuthGate>
        <TmDocumentShell routeView={view as ViewId} />
      </AuthGate>
    </Suspense>
  );
}
