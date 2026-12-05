'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  CONTRACT_CURRENCY_PRESETS,
  formatContractCurrencyWords,
  formatContractMoney,
  splitIsoDate,
  type ContractCurrencyCode,
  type ContractDateFormat,
  type ContractNumberFormat,
} from '@/shared/contracts/schema';
import { readPageOptions, writePageOptions } from '@/lib/storage/page-options';
import {
  readContractPrefs,
  writeContractPrefs,
} from '@/lib/storage/contract-prefs';

export const APP_FORMAT_OPTIONS_KEY = 'app_format';
export const APP_FORMAT_CHANGED_EVENT = 'tm-app-format-settings-changed';

export interface AppFormatSettings {
  dateFormat: ContractDateFormat;
  numberFormat: ContractNumberFormat;
  currencyCode: ContractCurrencyCode;
  currencyUnitLabel: string;
  currencyShortSymbol: string;
  currencyWordUnit: string;
}

export const DEFAULT_APP_FORMAT_SETTINGS: AppFormatSettings = {
  dateFormat: 'dd/mm/yyyy',
  numberFormat: 'auto',
  currencyCode: 'VND',
  currencyUnitLabel: 'đồng',
  currencyShortSymbol: 'đ',
  currencyWordUnit: 'đồng',
};

function sanitizeAppFormatSettings(raw: Partial<AppFormatSettings>): AppFormatSettings {
  const dateFormat: ContractDateFormat =
    raw.dateFormat === 'mm/dd/yyyy' || raw.dateFormat === 'yyyy-mm-dd'
      ? raw.dateFormat
      : 'dd/mm/yyyy';

  const numberFormat: ContractNumberFormat =
    raw.numberFormat === 'comma-dot' ||
    raw.numberFormat === 'dot-comma' ||
    raw.numberFormat === 'space-comma'
      ? raw.numberFormat
      : 'auto';

  const currencyCode: ContractCurrencyCode =
    raw.currencyCode && raw.currencyCode in CONTRACT_CURRENCY_PRESETS
      ? (raw.currencyCode as ContractCurrencyCode)
      : 'VND';

  const preset = CONTRACT_CURRENCY_PRESETS[currencyCode];

  return {
    dateFormat,
    numberFormat,
    currencyCode,
    currencyUnitLabel:
      typeof raw.currencyUnitLabel === 'string' && raw.currencyUnitLabel.trim()
        ? raw.currencyUnitLabel.trim()
        : preset.unitLabel,
    currencyShortSymbol:
      typeof raw.currencyShortSymbol === 'string' && raw.currencyShortSymbol.trim()
        ? raw.currencyShortSymbol.trim()
        : preset.shortSymbol,
    currencyWordUnit:
      typeof raw.currencyWordUnit === 'string' && raw.currencyWordUnit.trim()
        ? raw.currencyWordUnit.trim()
        : preset.wordUnit,
  };
}

/**
 * Reads system-wide Date Format & Currency defaults (`tm_doc_opts_app_format_v1`),
 * automatically falling back to any prior Contract Studio prefs on first migration.
 */
export function readAppFormatSettings(): AppFormatSettings {
  if (typeof window === 'undefined') return { ...DEFAULT_APP_FORMAT_SETTINGS };

  const stored = readPageOptions<Record<string, unknown>>(
    APP_FORMAT_OPTIONS_KEY,
    { ...DEFAULT_APP_FORMAT_SETTINGS },
    (raw) =>
      ({ ...sanitizeAppFormatSettings(raw as Partial<AppFormatSettings>) }) as Record<
        string,
        unknown
      >
  );

  // If app_format has never been written yet, migrate any existing contract-prefs values
  const hasStoredKey = (() => {
    try {
      return Boolean(window.localStorage.getItem('tm_doc_opts_app_format_v1'));
    } catch {
      return false;
    }
  })();

  if (!hasStoredKey) {
    const legacy = readContractPrefs();
    return sanitizeAppFormatSettings({
      dateFormat: legacy.defaultDateFormat,
      numberFormat: legacy.defaultNumberFormat,
      currencyCode: legacy.defaultCurrencyCode,
      currencyUnitLabel: legacy.defaultCurrencyUnitLabel,
      currencyShortSymbol: legacy.defaultCurrencyShortSymbol,
      currencyWordUnit: legacy.defaultCurrencyWordUnit,
    });
  }

  return sanitizeAppFormatSettings(stored as Partial<AppFormatSettings>);
}

/**
 * Persists system-wide Date Format & Currency defaults to localStorage
 * (automatically included in Cloud Backup via `pageOptions` and synced with `contract-prefs`),
 * and broadcasts a live event so all active modules stay in sync.
 */
export function writeAppFormatSettings(
  patch: Partial<AppFormatSettings>
): AppFormatSettings {
  const current = readAppFormatSettings();
  const next = sanitizeAppFormatSettings({ ...current, ...patch });

  writePageOptions(APP_FORMAT_OPTIONS_KEY, { ...next } as Record<string, unknown>);
  writeContractPrefs({
    defaultDateFormat: next.dateFormat,
    defaultNumberFormat: next.numberFormat,
    defaultCurrencyCode: next.currencyCode,
    defaultCurrencyUnitLabel: next.currencyUnitLabel,
    defaultCurrencyShortSymbol: next.currencyShortSymbol,
    defaultCurrencyWordUnit: next.currencyWordUnit,
  });

  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_FORMAT_CHANGED_EVENT, { detail: next }));
  }
  return next;
}

export function resetAppFormatSettings(): AppFormatSettings {
  return writeAppFormatSettings({ ...DEFAULT_APP_FORMAT_SETTINGS });
}

export function formatDateWithAppSettings(
  rawDate: string,
  overrideFormat?: ContractDateFormat
): string {
  const fmt = overrideFormat || readAppFormatSettings().dateFormat;
  return splitIsoDate(rawDate, fmt).full;
}

export function formatMoneyWithAppSettings(
  amount: number,
  override?: Partial<AppFormatSettings>
): { formatted: string; words: string; unitLabel: string; shortSymbol: string } {
  const cfg = override
    ? sanitizeAppFormatSettings({ ...readAppFormatSettings(), ...override })
    : readAppFormatSettings();
  return {
    formatted: formatContractMoney(amount, cfg),
    words: formatContractCurrencyWords(amount, cfg),
    unitLabel: cfg.currencyUnitLabel,
    shortSymbol: cfg.currencyShortSymbol,
  };
}

/**
 * React hook subscribing to system-wide Date Format & Currency settings across all modules.
 */
export function useAppFormatSettings() {
  const [settings, setSettings] = useState<AppFormatSettings>(() => readAppFormatSettings());

  useEffect(() => {
    const sync = () => setSettings(readAppFormatSettings());
    window.addEventListener(APP_FORMAT_CHANGED_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(APP_FORMAT_CHANGED_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  const updateSettings = useCallback((patch: Partial<AppFormatSettings>) => {
    const next = writeAppFormatSettings(patch);
    setSettings(next);
    return next;
  }, []);

  const resetSettings = useCallback(() => {
    const next = resetAppFormatSettings();
    setSettings(next);
    return next;
  }, []);

  return { settings, updateSettings, resetSettings };
}
