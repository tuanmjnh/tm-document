'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { getPlatformInfo } from '@/lib/utils/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

function subscribeMedia(cb: () => void) {
  const mql = window.matchMedia('(display-mode: standalone)');
  mql.addEventListener('change', cb);
  return () => mql.removeEventListener('change', cb);
}

function getStandaloneSnapshot() {
  return getPlatformInfo().isStandalone;
}

function getIosSnapshot() {
  return getPlatformInfo().isIOS;
}

const noopSub = () => () => {};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedOverride, setInstalledOverride] = useState(false);

  const isStandalone = useSyncExternalStore(subscribeMedia, getStandaloneSnapshot, () => false);
  const isIOS = useSyncExternalStore(noopSub, getIosSnapshot, () => false);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const onAppInstalled = () => {
      setInstalledOverride(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setInstalledOverride(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled: isStandalone || installedOverride,
    isIOS,
    install,
  };
}
