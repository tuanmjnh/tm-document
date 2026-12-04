'use client';

import type { ContractIndustry, TableLayoutMode } from '@/shared/contracts/schema';

export const CONTRACT_PREFS_STORAGE_KEY = 'tm_doc_contract_prefs_v1';

export interface ContractStudioPrefs {
  defaultSelfRole: 'partyA' | 'partyB';
  defaultPackId: string;
  defaultTableLayout: TableLayoutMode;
  industryFilter: ContractIndustry | 'all';
  autoCloudSync: boolean;
  lastSyncedAt: string | null;
}

export const DEFAULT_CONTRACT_PREFS: ContractStudioPrefs = {
  defaultSelfRole: 'partyB',
  defaultPackId: 'mua-sam-thiet-bi-tron-goi',
  defaultTableLayout: '7-col',
  industryFilter: 'all',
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
