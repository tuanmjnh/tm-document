import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { NextRequest } from 'next/server';

const ADMIN_APP_NAME = 'tm-document-auth-verifier';

export function getFirebaseServerProjectId(): string {
  return (
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    ''
  );
}

export function getFirebaseServerDatabaseId(): string {
  return (
    process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    '(default)'
  );
}

function getFirebaseAdminApp(): App | null {
  const projectId = getFirebaseServerProjectId();
  if (!projectId) return null;

  const existing = getApps().find((a) => a.name === ADMIN_APP_NAME);
  if (existing) return existing;

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

  if (clientEmail && privateKey) {
    return initializeApp(
      {
        credential: cert({
          projectId,
          clientEmail,
          privateKey: privateKey.replace(/\\n/g, '\n'),
        }),
        projectId,
      },
      ADMIN_APP_NAME
    );
  }

  // Verifying ID tokens with verifyIdToken(token) only requires projectId (no IAM needed)
  return initializeApp({ projectId }, ADMIN_APP_NAME);
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
  picture: string;
  emailVerified: boolean;
}

export async function verifyFirebaseBearerToken(
  req: NextRequest
): Promise<VerifiedFirebaseUser | null> {
  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    return null;
  }

  try {
    const adminApp = getFirebaseAdminApp();
    if (!adminApp) return null;
    const decoded: DecodedIdToken = await getAuth(adminApp).verifyIdToken(token);
    if (!decoded.uid) return null;
    return {
      uid: decoded.uid,
      email: typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '',
      name:
        typeof decoded.name === 'string' && decoded.name.trim()
          ? decoded.name.trim()
          : typeof decoded.email === 'string'
          ? decoded.email.split('@')[0]
          : 'TM Document User',
      picture: typeof decoded.picture === 'string' ? decoded.picture : '',
      emailVerified: Boolean(decoded.email_verified),
    };
  } catch {
    return null;
  }
}
