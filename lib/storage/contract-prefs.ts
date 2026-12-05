'use client';

import type {
  ContractCurrencyCode,
  ContractDateFormat,
  ContractIndustry,
  ContractNumberFormat,
  TableLayoutMode,
} from '@/shared/contracts/schema';

export const CONTRACT_PREFS_STORAGE_KEY = 'tm_doc_contract_prefs_v1';

export interface ContractStudioPrefs {
  defaultSelfRole: 'partyA' | 'partyB';
  defaultPackId: string;
  defaultTableLayout: TableLayoutMode;
  industryFilter: ContractIndustry | 'all';
  defaultDateFormat: ContractDateFormat;
  defaultNumberFormat: ContractNumberFormat;
  defaultCurrencyCode: ContractCurrencyCode;
  defaultCurrencyUnitLabel: string;
  defaultCurrencyShortSymbol: string;
  defaultCurrencyWordUnit: string;
  autoCloudSync: boolean;
  lastSyncedAt: string | null;
}

export const DEFAULT_CONTRACT_PREFS: ContractStudioPrefs = {
  defaultSelfRole: 'partyB',
  defaultPackId: 'mua-sam-thiet-bi-tron-goi',
  defaultTableLayout: '7-col',
  industryFilter: 'all',
  defaultDateFormat: 'dd/mm/yyyy',
  defaultNumberFormat: 'auto',
  defaultCurrencyCode: 'VND',
  defaultCurrencyUnitLabel: 'đồng',
  defaultCurrencyShortSymbol: 'đ',
  defaultCurrencyWordUnit: 'đồng',
  autoCloudSync: true,
  lastSyncedAt: null,
};

export function readContractPrefs(): ContractStudioPrefs {
  if (typeof window === 'undefined') return { ...DEFAULT_CONTRACT_PREFS };
  try {
    const raw = window.localStorage.getItem(CONTRACT_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONTRACT_PREFS };
    const parsed = JSON.parse(raw) as Partial<ContractStudioPrefs>;
    return {
      defaultSelfRole: parsed.defaultSelfRole === 'partyA' ? 'partyA' : 'partyB',
      defaultPackId:
        typeof parsed.defaultPackId === 'string' && parsed.defaultPackId.trim()
          ? parsed.defaultPackId
          : DEFAULT_CONTRACT_PREFS.defaultPackId,
      defaultTableLayout: parsed.defaultTableLayout === '6-col' ? '6-col' : '7-col',
      industryFilter: parsed.industryFilter || 'all',
      defaultDateFormat:
        parsed.defaultDateFormat === 'mm/dd/yyyy' || parsed.defaultDateFormat === 'yyyy-mm-dd'
          ? parsed.defaultDateFormat
          : 'dd/mm/yyyy',
      defaultNumberFormat:
        parsed.defaultNumberFormat === 'comma-dot' ||
        parsed.defaultNumberFormat === 'dot-comma' ||
        parsed.defaultNumberFormat === 'space-comma'
          ? parsed.defaultNumberFormat
          : 'auto',
      defaultCurrencyCode:
        parsed.defaultCurrencyCode === 'USD' ||
        parsed.defaultCurrencyCode === 'EUR' ||
        parsed.defaultCurrencyCode === 'JPY' ||
        parsed.defaultCurrencyCode === 'CUSTOM'
          ? parsed.defaultCurrencyCode
          : 'VND',
      defaultCurrencyUnitLabel:
        typeof parsed.defaultCurrencyUnitLabel === 'string' && parsed.defaultCurrencyUnitLabel.trim()
          ? parsed.defaultCurrencyUnitLabel.trim()
          : DEFAULT_CONTRACT_PREFS.defaultCurrencyUnitLabel,
      defaultCurrencyShortSymbol:
        typeof parsed.defaultCurrencyShortSymbol === 'string' &&
        parsed.defaultCurrencyShortSymbol.trim()
          ? parsed.defaultCurrencyShortSymbol.trim()
          : DEFAULT_CONTRACT_PREFS.defaultCurrencyShortSymbol,
      defaultCurrencyWordUnit:
        typeof parsed.defaultCurrencyWordUnit === 'string' && parsed.defaultCurrencyWordUnit.trim()
          ? parsed.defaultCurrencyWordUnit.trim()
          : DEFAULT_CONTRACT_PREFS.defaultCurrencyWordUnit,
      autoCloudSync:
        typeof parsed.autoCloudSync === 'boolean'
          ? parsed.autoCloudSync
          : DEFAULT_CONTRACT_PREFS.autoCloudSync,
      lastSyncedAt: typeof parsed.lastSyncedAt === 'string' ? parsed.lastSyncedAt : null,
    };
  } catch {
    return { ...DEFAULT_CONTRACT_PREFS };
  }
}

export function writeContractPrefs(patch: Partial<ContractStudioPrefs>): ContractStudioPrefs {
  const next: ContractStudioPrefs = {
    ...readContractPrefs(),
    ...patch,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CONTRACT_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }
  return next;
}
