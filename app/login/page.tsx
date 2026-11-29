import type { Metadata } from 'next';
import { Suspense } from 'react';
import { LoginView } from '@/components/auth/LoginView';

export const metadata: Metadata = {
  title: 'Đăng nhập | TM Document',
  robots: { index: false, follow: false },
};

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginView />
    </Suspense>
  );
}
