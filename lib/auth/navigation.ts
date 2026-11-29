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
