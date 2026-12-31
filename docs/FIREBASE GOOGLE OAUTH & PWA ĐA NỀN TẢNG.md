# TECHNICAL IMPLEMENTATION STANDARD: FIREBASE GOOGLE OAUTH & CROSS-PLATFORM PWA

> **Mandatory instruction for AI Coding Assistants:** This document is the Single Source of Truth for the project. **DO NOT** ask the user to choose an Auth provider. Inspect the existing codebase, retrieve `projectId` from the existing Firebase config, and implement the **Firebase Auth + Reverse Proxy `/__/auth/*`** architecture combined with the cross-platform PWA optimizations below.

---

## PART 1: CROSS-PLATFORM HTML META TAGS

Insert the following block inside `<head>` of the root HTML entry point (`index.html`, `app/layout.tsx`, or `pages/_document.tsx`) so the PWA renders edge-to-edge with proper icons and iOS notch/Dynamic Island support:

```html
<!-- 1. Viewport tuned for PWA & iOS Notch / Dynamic Island -->
<meta
  name="viewport"
  content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover"
/>

<!-- 2. Web App Manifest link (Android, Desktop & iOS 16.4+) -->
<link rel="manifest" href="/manifest.json" />
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#0f172a" media="(prefers-color-scheme: dark)" />

<!-- 3. Apple iOS / iPadOS PWA Meta Tags (required since WebKit ignores parts of manifest.json) -->
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="apple-mobile-web-app-title" content="[APP_NAME]" />

<!-- 4. Standard iOS Icons (Note: use solid background, NOT transparent) -->
<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180x180.png" />
<link rel="apple-touch-icon" sizes="152x152" href="/icons/apple-touch-icon-152x152.png" />
<link rel="apple-touch-icon" sizes="167x167" href="/icons/apple-touch-icon-167x167.png" />
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon-180x180.png" />

<!-- 5. Desktop Favicons -->
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32x32.png" />
<link rel="icon" type="image/png" sizes="16x16" href="/icons/favicon-16x16.png" />
```

---

## PART 2: STANDARD `manifest.json`

Create or update `public/manifest.json` with `scope: "/"` to prevent iOS from bouncing OAuth flows out to Safari:

```json
{
  "name": "[Full Application Name]",
  "short_name": "[Short Name]",
  "description": "[Brief application description]",
  "start_url": "/?source=pwa",
  "scope": "/",
  "display": "standalone",
  "orientation": "portrait",
  "background_color": "#ffffff",
  "theme_color": "#ffffff",
  "icons": [
    {
      "src": "/icons/icon-192x192.png",
      "sizes": "192x192",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icons/icon-512x512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "any"
    },
    {
      "src": "/icons/icon-maskable-512x512.png",
      "sizes": "512x512",
      "type": "image/png",
      "purpose": "maskable"
    }
  ]
}
```

### AI Icon Verification Rules:
1. If `public/icons/` is missing required files, generate valid SVG/PNG assets with solid backgrounds to prevent 404 errors.
2. `apple-touch-icon-180x180.png`: must use a solid background color (no transparency).

---

## PART 3: CSS SAFE AREA & NATIVE PWA FEEL

Add the following rules to your global stylesheet (`globals.css` / `index.css`) so notches, Dynamic Island, and home indicator bars never obscure UI:

```css
:root {
  --sat: env(safe-area-inset-top, 0px);
  --sar: env(safe-area-inset-right, 0px);
  --sab: env(safe-area-inset-bottom, 0px);
  --sal: env(safe-area-inset-left, 0px);
}

/* Disable overscroll bounce */
html, body {
  overscroll-behavior-y: none;
  -webkit-tap-highlight-color: transparent;
}

/* Top fixed header */
.pwa-header {
  padding-top: max(12px, env(safe-area-inset-top));
}

/* Bottom navigation bar */
.pwa-bottom-nav {
  padding-bottom: max(12px, env(safe-area-inset-bottom));
}
```

---

## PART 4: FIREBASE GOOGLE AUTH ARCHITECTURE (BYPASSING iOS ITP)

### 1. How It Works
* **Desktop Browsers**: Use `signInWithPopup` for a smooth, reload-free experience.
* **iOS / iPadOS / Android / Standalone PWA**: Always use `signInWithRedirect` + `getRedirectResult` (WebKit blocks `window.open` inside PWAs and Google blocks iframe/popover auth).
* **Safari iOS 16.1+ ITP Fix**: Safari blocks third-party storage/cookies from `<project-id>.firebaseapp.com`. Therefore the app **MUST** proxy `/__/auth/*` on the hosting domain and set Firebase `authDomain` to `window.location.host`.

### 2. Step 1: Configure Reverse Proxy (Read `projectId` from Project)
Locate `projectId` in the existing Firebase config and add the matching rewrite rule for your hosting platform:

* **Vercel (`vercel.json`):**
  ```json
  {
    "rewrites": [
      {
        "source": "/__/auth/:path*",
        "destination": "https://[FIREBASE_PROJECT_ID].firebaseapp.com/__/auth/:path*"
      }
    ]
  }
  ```
  *(Note: In Vite/React Router SPAs with a catch-all `"/(.*)" -> "/index.html"` rule, `/__/auth/:path*` **MUST appear above** the SPA fallback rule).*

* **Next.js (`next.config.js` / `next.config.mjs` / `next.config.ts`):**
  ```javascript
  async rewrites() {
    return [
      {
        source: '/__/auth/:path*',
        destination: 'https://[FIREBASE_PROJECT_ID].firebaseapp.com/__/auth/:path*',
      },
    ];
  }
  ```

### 3. Step 2: Dynamic `authDomain` in Firebase Init (`firebase.ts`)
Instead of hardcoding `[PROJECT_ID].firebaseapp.com`, resolve `authDomain` to the active browser host in production:

```typescript
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth } from 'firebase/auth';

const defaultAuthDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;

// In production (Vercel / Custom Domain), point authDomain to the active host
// to leverage the /__/auth/* reverse proxy and bypass iOS Safari ITP restrictions
const resolvedAuthDomain =
  typeof window !== 'undefined' && window.location.hostname !== 'localhost'
    ? window.location.host
    : defaultAuthDomain;

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: resolvedAuthDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();
export const auth = getAuth(app);
```

### 4. Step 3: Platform Detection Helper (`utils/platform.ts`)

```typescript
export interface PlatformInfo {
  isIOS: boolean;
  isAndroid: boolean;
  isMobile: boolean;
  isStandalone: boolean;
  shouldUseRedirectAuth: boolean;
}

export function getPlatformInfo(): PlatformInfo {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isAndroid: false,
      isMobile: false,
      isStandalone: false,
      shouldUseRedirectAuth: false,
    };
  }

  const ua = window.navigator.userAgent || '';

  // Detect iOS (including iPadOS 13+ reporting MacIntel)
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  const isAndroid = /Android/i.test(ua);
  const isMobile = isIOS || isAndroid || /Mobi|Android/i.test(ua);

  // Detect installed standalone PWA mode
  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true ||
    document.referrer.includes('android-app://');

  // Always use Redirect on iOS, standalone PWA, or mobile browsers
  const shouldUseRedirectAuth = isIOS || isStandalone || isMobile;

  return {
    isIOS,
    isAndroid,
    isMobile,
    isStandalone,
    shouldUseRedirectAuth,
  };
}
```

### 5. Step 4: Sign-In & Redirect Handler Service (`services/auth.ts`)

```typescript
import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  User,
} from 'firebase/auth';
import { auth } from '../firebase'; // Adjust path for your project
import { getPlatformInfo } from '../utils/platform';

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

/**
 * Triggers Google sign-in:
 * - Automatically uses Redirect on iOS, Mobile, and Standalone PWA.
 * - Automatically uses Popup on Desktop browsers.
 */
export async function loginWithGoogle(): Promise<User | null> {
  const { shouldUseRedirectAuth } = getPlatformInfo();

  if (shouldUseRedirectAuth) {
    sessionStorage.setItem('google_auth_redirecting', 'true');
    await signInWithRedirect(auth, provider);
    return null;
  } else {
    const result = await signInWithPopup(auth, provider);
    return result.user;
  }
}

/**
 * MUST be invoked once on app startup (in App / RootLayout useEffect)
 * to retrieve the authenticated User after returning from Google Redirect.
 */
export async function handleGoogleRedirectResult(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    sessionStorage.removeItem('google_auth_redirecting');
    return result?.user || null;
  } catch (error) {
    sessionStorage.removeItem('google_auth_redirecting');
    console.error('[Firebase Auth] Google Redirect error:', error);
    throw error;
  }
}

export function isRedirectingAuth(): boolean {
  if (typeof window === 'undefined') return false;
  return sessionStorage.getItem('google_auth_redirecting') === 'true';
}
```

---

## PART 5: SERVICE WORKER & SMART PWA INSTALL PROMPT

### 1. Service Worker Rule (`sw.js`)
* **NEVER** cache `/__/auth/*` or `accounts.google.com`. Always let these requests pass straight through to the network (`NetworkOnly`) to prevent stale OAuth session state.

### 2. OS-Aware PWA Install Prompt UI
* **Android / Desktop:** Listen for `beforeinstallprompt` and render an **"Install App"** button.
* **iOS (Safari / Chrome iOS):** When `isIOS === true && isStandalone === false`, show 2-step instructions:
  1. Tap the **Share** icon in the browser toolbar.
  2. Choose **Add to Home Screen**.

---

## PART 6: FINAL MANUAL CONSOLE STEPS

After code changes are complete, remind the user to finish 2 console configurations:
1. **Firebase Console:** Go to **Authentication -> Settings -> Authorized domains** -> click **Add domain** and add your deployment domain (e.g., `your-app.vercel.app`).
2. **Google Cloud Console (same Firebase project):** Go to **APIs & Services -> Credentials -> OAuth 2.0 Client IDs (Web client)** -> add `https://your-app.vercel.app/__/auth/handler` under **Authorized redirect URIs**.