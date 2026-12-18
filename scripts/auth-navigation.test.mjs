import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectPlatformInfo,
  getProtectedRouteRedirect,
  getSafeNextPath,
  resolveFirebaseAuthDomain,
} from '../lib/auth/navigation.ts';

test('unauthenticated workspace redirects to login with the return path', () => {
  assert.equal(
    getProtectedRouteRedirect('/editor?docId=abc', false),
    '/login?next=%2Feditor%3FdocId%3Dabc'
  );
});

test('authenticated workspace does not redirect', () => {
  assert.equal(getProtectedRouteRedirect('/editor?docId=abc', true), null);
});

test('login route does not redirect to itself', () => {
  assert.equal(getProtectedRouteRedirect('/login', false), null);
});

test('safe next path preserves an internal workspace route', () => {
  assert.equal(getSafeNextPath('/editor?docId=abc#title'), '/editor?docId=abc#title');
});

test('safe next path falls back for an external URL', () => {
  assert.equal(getSafeNextPath('https://example.com/phishing'), '/dashboard');
});

test('safe next path falls back for a protocol-relative URL', () => {
  assert.equal(getSafeNextPath('//example.com/phishing'), '/dashboard');
});

test('safe next path prevents a login loop', () => {
  assert.equal(getSafeNextPath('/login?next=%2Feditor'), '/dashboard');
});

test('safe next path falls back when the parameter is missing', () => {
  assert.equal(getSafeNextPath(null), '/dashboard');
});

test('resolveFirebaseAuthDomain uses current host on deployed non-localhost origins when configured', () => {
  assert.equal(
    resolveFirebaseAuthDomain({
      hostname: 'tm-doc.vercel.app',
      host: 'tm-doc.vercel.app',
      fallbackAuthDomain: 'demo-proj.firebaseapp.com',
      projectId: 'demo-proj',
    }),
    'tm-doc.vercel.app'
  );
});

test('resolveFirebaseAuthDomain keeps configured authDomain on localhost and ephemeral preview hosts or iframes', () => {
  assert.equal(
    resolveFirebaseAuthDomain({
      hostname: 'localhost',
      host: 'localhost:3000',
      fallbackAuthDomain: 'demo-proj.firebaseapp.com',
      projectId: 'demo-proj',
    }),
    'demo-proj.firebaseapp.com'
  );

  assert.equal(
    resolveFirebaseAuthDomain({
      hostname: '127.0.0.1',
      host: '127.0.0.1:3000',
      fallbackAuthDomain: '',
      projectId: 'demo-proj',
    }),
    'demo-proj.firebaseapp.com'
  );

  assert.equal(
    resolveFirebaseAuthDomain({
      hostname: 'ais-dev-sample.asia-east1.run.app',
      host: 'ais-dev-sample.asia-east1.run.app',
      fallbackAuthDomain: 'demo-proj.firebaseapp.com',
      projectId: 'demo-proj',
    }),
    'demo-proj.firebaseapp.com'
  );

  assert.equal(
    resolveFirebaseAuthDomain({
      hostname: 'tm-doc.vercel.app',
      host: 'tm-doc.vercel.app',
      fallbackAuthDomain: 'demo-proj.firebaseapp.com',
      projectId: 'demo-proj',
      isInIframe: true,
    }),
    'demo-proj.firebaseapp.com'
  );
});

test('detectPlatformInfo handles Desktop, iPhone, iPadOS MacIntel, Android, PWA standalone, and iframes', () => {
  const desktop = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    platform: 'Win32',
    maxTouchPoints: 0,
  });
  assert.deepEqual(desktop, {
    isIOS: false,
    isAndroid: false,
    isMobile: false,
    isStandalone: false,
    isInIframe: false,
    shouldUseRedirectAuth: false,
  });

  const desktopPwa = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0',
    displayModeStandalone: true,
  });
  assert.equal(desktopPwa.isStandalone, true);
  assert.equal(desktopPwa.shouldUseRedirectAuth, true);

  const ipadOs = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    platform: 'MacIntel',
    maxTouchPoints: 5,
  });
  assert.equal(ipadOs.isIOS, true);
  assert.equal(ipadOs.isMobile, true);
  assert.equal(ipadOs.shouldUseRedirectAuth, true);

  const iphonePwa = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    navigatorStandalone: true,
  });
  assert.equal(iphonePwa.isIOS, true);
  assert.equal(iphonePwa.isStandalone, true);
  assert.equal(iphonePwa.shouldUseRedirectAuth, true);

  const androidApp = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36',
    referrer: 'android-app://com.google.android.gm',
  });
  assert.equal(androidApp.isAndroid, true);
  assert.equal(androidApp.isStandalone, true);
  assert.equal(androidApp.shouldUseRedirectAuth, true);

  const mobileInIframe = detectPlatformInfo({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X)',
    isInIframe: true,
  });
  assert.equal(mobileInIframe.isIOS, true);
  assert.equal(mobileInIframe.isInIframe, true);
  assert.equal(mobileInIframe.shouldUseRedirectAuth, false);
});
