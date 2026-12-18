const DEFAULT_NEXT_PATH = '/dashboard';
const SAFE_REDIRECT_ORIGIN = 'https://tm-document.local';

export function getProtectedRouteRedirect(
  pathWithQuery: string,
  authenticated: boolean
): string | null {
  if (authenticated) return null;

  const path = pathWithQuery || DEFAULT_NEXT_PATH;
  const pathname = path.split(/[?#]/, 1)[0] || '/';
  if (pathname === '/login') return null;

  return `/login?next=${encodeURIComponent(path)}`;
}

export function getSafeNextPath(value: string | null): string {
  if (!value) return DEFAULT_NEXT_PATH;

  try {
    const url = new URL(value, SAFE_REDIRECT_ORIGIN);
    if (url.origin !== SAFE_REDIRECT_ORIGIN || url.pathname === '/login') {
      return DEFAULT_NEXT_PATH;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_NEXT_PATH;
  }
}

function isEphemeralOrLocalHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase();
  return (
    !h ||
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h.endsWith('.run.app') ||
    h.endsWith('.googleusercontent.com') ||
    h.endsWith('.usercontent.goog') ||
    h === 'aistudio.google.com' ||
    h.endsWith('.aistudio.google.com')
  );
}

export function resolveFirebaseAuthDomain(params: {
  hostname?: string;
  host?: string;
  fallbackAuthDomain?: string;
  projectId?: string;
  isInIframe?: boolean;
}): string {
  const hostname = params.hostname?.trim() || '';
  const host = params.host?.trim() || '';
  const fallbackAuthDomain = params.fallbackAuthDomain?.trim() || '';
  const projectId = params.projectId?.trim() || '';

  const normalizedDefault =
    fallbackAuthDomain || (projectId ? `${projectId}.firebaseapp.com` : '');

  // Use first-party window.location.host on deployed production origins (Vercel, Netlify,
  // Cloudflare, Custom Domain) so /__/auth/* reverse proxy bypasses Safari iOS ITP.
  // Keep Firebase's default authDomain on localhost, ephemeral AI Studio previews, and iframes.
  if (
    !params.isInIframe &&
    hostname &&
    host &&
    !isEphemeralOrLocalHost(hostname) &&
    Boolean(projectId || fallbackAuthDomain)
  ) {
    return host;
  }

  return normalizedDefault;
}

export interface PlatformDetectionInput {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
  referrer?: string;
  isInIframe?: boolean;
}

export interface PlatformInfo {
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isStandalone: boolean;
  isInIframe: boolean;
  shouldUseRedirectAuth: boolean;
}

export function detectPlatformInfo(input: PlatformDetectionInput): PlatformInfo {
  const ua = input.userAgent || '';
  const platform = input.platform || '';
  const maxTouchPoints = Number(input.maxTouchPoints || 0);

  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (platform === 'MacIntel' && maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobi|Android/i.test(ua);

  const isStandalone =
    Boolean(input.displayModeStandalone) ||
    input.navigatorStandalone === true ||
    Boolean(input.referrer && input.referrer.includes('android-app://'));

  const isInIframe = Boolean(input.isInIframe);

  // Inside embedded iframes (e.g. preview frames), Google blocks full-page OAuth redirects via
  // X-Frame-Options: DENY, so popup flow must be used instead of redirect.
  const shouldUseRedirectAuth = !isInIframe && (isIOS || isStandalone || isMobile);

  return {
    isIOS,
    isAndroid,
    isMobile,
    isStandalone,
    isInIframe,
    shouldUseRedirectAuth,
  };
}
