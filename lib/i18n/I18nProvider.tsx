'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { MotionConfig } from 'motion/react';
import { TRANSLATIONS, type Locale, type TranslationDict } from '@/lib/i18n/translations';

interface I18nContextValue {
  locale: Locale;
  dateLocale: string;
  setLocale: (next: Locale) => void;
  t: TranslationDict;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'vi',
  dateLocale: 'vi-VN',
  setLocale: () => {},
  t: TRANSLATIONS.vi,
});

const STORAGE_KEY = 'tm_doc_lang';

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('vi');

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'vi') {
      const timer = window.setTimeout(() => {
        setLocaleState(saved);
        document.documentElement.lang = saved;
      }, 0);
      return () => window.clearTimeout(timer);
    }
    document.documentElement.lang = 'vi';
  }, []);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    localStorage.setItem(STORAGE_KEY, next);
    document.documentElement.lang = next;
  }, []);

  const value: I18nContextValue = {
    locale,
    dateLocale: locale === 'en' ? 'en-US' : 'vi-VN',
    setLocale,
    t: TRANSLATIONS[locale],
  };

  return (
    <MotionConfig reducedMotion="user">
      <NextIntlClientProvider
        locale={locale}
        messages={TRANSLATIONS[locale]}
        timeZone="Asia/Ho_Chi_Minh"
      >
        <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
      </NextIntlClientProvider>
    </MotionConfig>
  );
}

export function useI18n() {
  return useContext(I18nContext);
}
