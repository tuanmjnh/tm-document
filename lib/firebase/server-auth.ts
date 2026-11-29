import { getApp, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import type { NextRequest } from 'next/server';
import firebaseConfig from '@/firebase-applet-config.json';

const ADMIN_APP_NAME = 'tm-document-auth-verifier';

function getFirebaseAdminApp(): App {
  const existing = getApps().find((a) => a.name === ADMIN_APP_NAME);
  if (existing) return existing;
  // Verifying ID tokens with verifyIdToken(token) only requires projectId (no IAM needed)
  return initializeApp(
    {
      projectId: firebaseConfig.projectId,
    },
    ADMIN_APP_NAME
  );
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
