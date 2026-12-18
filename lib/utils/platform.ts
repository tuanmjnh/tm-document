import { detectPlatformInfo, type PlatformInfo } from '@/lib/auth/navigation';

export type { PlatformInfo };

export function detectIsInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getPlatformInfo(): PlatformInfo {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isMobile: false,
      isStandalone: false,
      isInIframe: false,
      shouldUseRedirectAuth: false,
    };
  }

  const nav = window.navigator as Navigator & { standalone?: boolean };
  return detectPlatformInfo({
    userAgent: nav.userAgent || '',
    platform: nav.platform || '',
    maxTouchPoints: nav.maxTouchPoints || 0,
    displayModeStandalone:
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches,
    navigatorStandalone: nav.standalone === true,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
    isInIframe: detectIsInIframe(),
  });
}
