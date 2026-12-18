import { NextRequest, NextResponse } from 'next/server';

export function middleware(req: NextRequest) {
  const projectId = (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    ''
  ).trim();

  if (!projectId || !/^[a-z0-9-]+$/i.test(projectId)) {
    return NextResponse.next();
  }

  const targetUrl = new URL(
    `${req.nextUrl.pathname}${req.nextUrl.search}`,
    `https://${projectId}.firebaseapp.com`
  );

  return NextResponse.rewrite(targetUrl);
}

export const config = {
  matcher: ['/__/auth/:path*'],
};
