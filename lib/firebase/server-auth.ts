import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

const ADMIN_APP_NAME = 'tm-document-auth-verifier';
const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
// Standard 5-minute clock skew tolerance matching Google Auth libraries
const CLOCK_SKEW_SECONDS = 300;

interface CachedGoogleCerts {
  certs: Record<string, string>;
  expiresAtMs: number;
}

let cachedCerts: CachedGoogleCerts | null = null;

export function getFirebaseServerProjectId(): string {
  return (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ||
    process.env.FIREBASE_PROJECT_ID?.trim() ||
    ''
  );
}

function getAllowedFirebaseProjectIds(): string[] {
  const ids = [
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim(),
    process.env.FIREBASE_PROJECT_ID?.trim(),
  ].filter((v): v is string => Boolean(v));
  return Array.from(new Set(ids));
}

export function getFirebaseServerDatabaseId(): string {
  return (
    process.env.FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    process.env.NEXT_PUBLIC_FIREBASE_FIRESTORE_DATABASE_ID?.trim() ||
    '(default)'
  );
}

function normalizePrivateKey(raw: string): string {
  const unquoted = raw.replace(/^["']|["']$/g, '').trim();
  return unquoted.replace(/\\n/g, '\n');
}

async function verifyWithFirebaseAdminFallback(
  token: string,
  projectId: string
): Promise<VerifiedFirebaseUser | null> {
  if (!projectId) return null;
  const [{ cert, getApps, initializeApp }, { getAuth }] = await Promise.all([
    import('firebase-admin/app'),
    import('firebase-admin/auth'),
  ]);

  const appName = `${ADMIN_APP_NAME}-${projectId}`;
  let adminApp = getApps().find((a) => a.name === appName);
  if (!adminApp) {
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
    const privateKey = process.env.FIREBASE_PRIVATE_KEY?.trim();

    if (clientEmail && privateKey) {
      try {
        adminApp = initializeApp(
          {
            credential: cert({
              projectId,
              clientEmail,
              privateKey: normalizePrivateKey(privateKey),
            }),
            projectId,
          },
          appName
        );
      } catch {
        // Fall through to projectId-only initialization
      }
    }

    if (!adminApp) {
      adminApp = initializeApp({ projectId }, appName);
    }
  }

  const decoded = await getAuth(adminApp).verifyIdToken(token);
  if (!decoded.uid) return null;
  return buildVerifiedUserFromClaims(decoded.uid, decoded as unknown as Record<string, unknown>);
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  name: string;
  picture: string;
  emailVerified: boolean;
}

function decodeBase64UrlToBuffer(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  return Buffer.from(padded, 'base64');
}

function decodeJsonSegment(segment: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(decodeBase64UrlToBuffer(segment).toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function fetchGooglePublicCerts(forceRefresh = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (!forceRefresh && cachedCerts && cachedCerts.expiresAtMs > now) {
    return cachedCerts.certs;
  }

  const res = await fetch(GOOGLE_SECURETOKEN_CERTS_URL, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`CERT_FETCH_HTTP_${res.status}`);
  }

  const certs = (await res.json()) as Record<string, string>;
  if (!certs || typeof certs !== 'object' || Object.keys(certs).length === 0) {
    throw new Error('CERT_FETCH_EMPTY');
  }

  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Math.min(86400, Number(maxAgeMatch[1]))) : 3600;

  cachedCerts = {
    certs,
    expiresAtMs: now + maxAgeSec * 1000,
  };
  return certs;
}

function buildVerifiedUserFromClaims(
  uid: string,
  claims: Record<string, unknown>
): VerifiedFirebaseUser {
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase() : '';
  const rawName = typeof claims.name === 'string' ? claims.name.trim() : '';
  return {
    uid,
    email,
    name: rawName || (email ? email.split('@')[0] : 'TM Document User'),
    picture: typeof claims.picture === 'string' ? claims.picture : '',
    emailVerified: Boolean(claims.email_verified),
  };
}

/**
 * Cryptographically verifies a Firebase ID token (RS256) directly against Google's
 * official SecureToken X.509 public certificates, enforcing every Firebase ID token claim
 * (alg, kid, RS256 signature, aud, iss, sub, exp, iat, auth_time) with standard clock-skew tolerance.
 */
export async function verifyFirebaseIdTokenWithGoogleCerts(
  token: string,
  allowedProjectIds: string[]
): Promise<VerifiedFirebaseUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerSeg, payloadSeg, sigSeg] = parts;
  if (!headerSeg || !payloadSeg || !sigSeg) return null;

  const header = decodeJsonSegment(headerSeg);
  const payload = decodeJsonSegment(payloadSeg);
  if (!header || !payload) return null;

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const aud = typeof payload.aud === 'string' ? payload.aud : '';
  if (!aud || !allowedProjectIds.includes(aud)) {
    return null;
  }

  const expectedIssuer = `https://securetoken.google.com/${aud}`;
  if (payload.iss !== expectedIssuer) {
    return null;
  }

  const sub = typeof payload.sub === 'string' ? payload.sub : '';
  if (!sub || sub.length > 128) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const exp = typeof payload.exp === 'number' ? payload.exp : 0;
  const iat = typeof payload.iat === 'number' ? payload.iat : 0;
  const authTime = typeof payload.auth_time === 'number' ? payload.auth_time : undefined;

  if (!exp || exp <= nowSec - CLOCK_SKEW_SECONDS) {
    return null;
  }
  if (!iat || iat > nowSec + CLOCK_SKEW_SECONDS) {
    return null;
  }
  if (authTime !== undefined && authTime > nowSec + CLOCK_SKEW_SECONDS) {
    return null;
  }

  let certs = await fetchGooglePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    // Key rotation: refresh once from Google's official certificate endpoint
    certs = await fetchGooglePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem || typeof certPem !== 'string') {
    return null;
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerSeg}.${payloadSeg}`);
  verifier.end();

  const signature = decodeBase64UrlToBuffer(sigSeg);
  const validSignature = verifier.verify(certPem, signature);
  if (!validSignature) {
    return null;
  }

  return buildVerifiedUserFromClaims(sub, payload);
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

  const allowedProjectIds = getAllowedFirebaseProjectIds();
  if (allowedProjectIds.length === 0) {
    console.warn('[auth] Missing Firebase project ID environment variable.');
    return null;
  }

  // Primary: Native Node RS256 verification against Google's official X.509 public certs
  // (immune to webpack bundling, Cloud Run ADC project mismatches, private key formatting, and minor clock skew)
  try {
    const verified = await verifyFirebaseIdTokenWithGoogleCerts(token, allowedProjectIds);
    if (verified) return verified;
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'UNKNOWN';
    console.warn(`[auth] Direct Google cert verification failed (${reason}); trying firebase-admin fallback.`);
  }

  // Fallback: lazy-loaded firebase-admin SDK verifier (Node.js runtimes)
  for (const projectId of allowedProjectIds) {
    try {
      const verified = await verifyWithFirebaseAdminFallback(token, projectId);
      if (verified) return verified;
    } catch (err) {
      const code = (err as { code?: string })?.code || 'VERIFY_FAILED';
      console.warn(`[auth] firebase-admin verifyIdToken failed for ${projectId}: ${code}`);
    }
  }

  return null;
}
