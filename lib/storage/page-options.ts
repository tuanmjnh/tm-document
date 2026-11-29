'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const PAGE_OPTIONS_PREFIX = 'tm_doc_opts_';

export function buildPageOptionsKey(pageKey: string): string {
  return `${PAGE_OPTIONS_PREFIX}${pageKey}_v1`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeWithDefaults<T extends Record<string, unknown>>(
  defaults: T,
  raw: Record<string, unknown>
): T {
  const merged: Record<string, unknown> = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (!(key in raw)) continue;
    const defVal = defaults[key];
    const nextVal = raw[key];
    if (isPlainObject(defVal) && isPlainObject(nextVal)) {
      merged[key] = mergeWithDefaults(defVal, nextVal);
    } else if (typeof nextVal === typeof defVal) {
      merged[key] = nextVal;
    }
  }
  return merged as T;
}

export function readPageOptions<T extends Record<string, unknown>>(
  pageKey: string,
  defaults: T,
  validator?: (raw: Record<string, unknown>) => Partial<T>
): T {
  if (typeof window === 'undefined') return defaults;
  try {
    const rawStr = window.localStorage.getItem(buildPageOptionsKey(pageKey));
    if (!rawStr) return defaults;
    const parsed: unknown = JSON.parse(rawStr);
    if (!isPlainObject(parsed)) return defaults;
    if (validator) {
      return { ...defaults, ...validator(parsed) };
    }
    return mergeWithDefaults(defaults, parsed);
  } catch {
    return defaults;
  }
}

export function writePageOptions<T extends Record<string, unknown>>(
  pageKey: string,
  value: T
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(buildPageOptionsKey(pageKey), JSON.stringify(value));
  } catch {
    // Ignore quota exceeded or private browsing restrictions
  }
}

export function clearPageOptions(pageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(buildPageOptionsKey(pageKey));
  } catch {
    // ignore
  }
}

export function clearAllPageOptions(): void {
  if (typeof window === 'undefined') return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PAGE_OPTIONS_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export function usePageOptions<T extends Record<string, unknown>>(
  pageKey: string,
  defaults: T,
  validator?: (raw: Record<string, unknown>) => Partial<T>
) {
  const defaultsRef = useRef<T>(defaults);
  const validatorRef = useRef(validator);
  const hydratedRef = useRef(false);
  const userTouchedRef = useRef(false);

  const [options, setOptions] = useState<T>(defaults);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    defaultsRef.current = defaults;
    validatorRef.current = validator;
  });

  // Restore saved options once per pageKey (SSR & hydration safe)
  useEffect(() => {
    let active = true;
    hydratedRef.current = false;
    userTouchedRef.current = false;

    Promise.resolve().then(() => {
      if (!active) return;
      if (!userTouchedRef.current) {
        const restored = readPageOptions(pageKey, defaultsRef.current, validatorRef.current);
        setOptions(restored);
      }
      hydratedRef.current = true;
      setHydrated(true);
    });

    return () => {
      active = false;
    };
  }, [pageKey]);

  // Persist whenever options change after hydration
  useEffect(() => {
    if (!hydratedRef.current && !userTouchedRef.current) return;
    writePageOptions(pageKey, options);
  }, [pageKey, options]);

  const setOption = useCallback(<K extends keyof T>(key: K, value: T[K]) => {
    userTouchedRef.current = true;
    setOptions((prev) => (prev[key] === value ? prev : { ...prev, [key]: value }));
  }, []);

  const patchOptions = useCallback((partial: Partial<T>) => {
    userTouchedRef.current = true;
    setOptions((prev) => ({ ...prev, ...partial }));
  }, []);

  const resetOptions = useCallback(() => {
    userTouchedRef.current = true;
    clearPageOptions(pageKey);
    setOptions(defaultsRef.current);
  }, [pageKey]);

  return {
    options,
    setOption,
    patchOptions,
    resetOptions,
    hydrated,
  };
}
