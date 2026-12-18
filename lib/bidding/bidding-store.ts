'use client';

import { getKvValue, setKvValue } from '@/lib/cache/offline-db';
import { createDemoBiddingProjects } from '@/shared/bidding/master-data';
import type { BiddingAuditEntry, BiddingProject } from '@/shared/bidding/schema';
import {
  listAllContractPacks,
  listContractCases,
  listContractParties,
  saveContractCase,
} from '@/lib/contracts/contract-store';
import {
  createDemoContractCaseForPack,
  SYSTEM_CONTRACT_PACKS,
} from '@/shared/contracts/presets';
import { readAppFormatSettings } from '@/lib/storage/app-format-settings';
import type { ContractCase, ContractIndustry } from '@/shared/contracts/schema';

export const BIDDING_KV_KEY = 'bidding_projects_v1';
export const CONTRACT_OPEN_CASE_KV_KEY = 'tm_contract_open_case_v1';

// ============================================================================
// CRUD HELPERS (OFFLINE-FIRST INDEXEDDB VIA KV STORE)
// ============================================================================

export async function listBiddingProjects(includeDeleted = false): Promise<BiddingProject[]> {
  const stored = await getKvValue<BiddingProject[] | null>(BIDDING_KV_KEY, null);
  if (!stored || !Array.isArray(stored)) {
    const seeded = createDemoBiddingProjects();
    await setKvValue(BIDDING_KV_KEY, seeded);
    return seeded;
  }
  return includeDeleted ? stored : stored.filter((p) => !p.deletedAt);
}

export async function saveBiddingProject(project: BiddingProject): Promise<BiddingProject[]> {
  const all = await listBiddingProjects(true);
  const now = new Date().toISOString();
  const nextProject: BiddingProject = {
    ...project,
    updatedAt: now,
    deletedAt: null,
  };
  const exists = all.some((p) => p.id === nextProject.id);
  const nextAll = exists
    ? all.map((p) => (p.id === nextProject.id ? nextProject : p))
    : [nextProject, ...all];
  await setKvValue(BIDDING_KV_KEY, nextAll);
  return nextAll.filter((p) => !p.deletedAt);
}

export async function deleteBiddingProject(id: string): Promise<BiddingProject[]> {
  const all = await listBiddingProjects(true);
  const now = new Date().toISOString();
  const nextAll = all.map((p) =>
    p.id === id ? { ...p, deletedAt: now, updatedAt: now } : p
  );
  await setKvValue(BIDDING_KV_KEY, nextAll);
  return nextAll.filter((p) => !p.deletedAt);
}

export async function resetBiddingDemoData(): Promise<BiddingProject[]> {
  const seeded = createDemoBiddingProjects();
  await setKvValue(BIDDING_KV_KEY, seeded);
  return seeded;
}

export async function restoreBiddingProjectsSnapshot(
  incoming: BiddingProject[],
  mode: 'merge' | 'replace'
): Promise<number> {
  if (!Array.isArray(incoming)) return 0;
  if (mode === 'replace') {
    await setKvValue(BIDDING_KV_KEY, incoming);
    return incoming.length;
  }
  const existing = await listBiddingProjects(true);
  const byId = new Map<string, BiddingProject>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') byId.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = byId.get(item.id);
    if (!prev || (item.updatedAt || '') >= (prev.updatedAt || '')) {
      byId.set(item.id, item);
    }
  }
  await setKvValue(BIDDING_KV_KEY, Array.from(byId.values()));
  return incoming.length;
}

// ============================================================================
// CONTRACT STUDIO BRIDGE (CREATE / OPEN LINKED CONTRACT CASE)
// ============================================================================

function mapPackageTypeToIndustry(pkgType: BiddingProject['packageType']): ContractIndustry {
  if (pkgType === 'CONSTRUCTION') return 'xay-lap';
  if (pkgType === 'CONSULTING') return 'tu-van';
  if (pkgType === 'NON_CONSULTING') return 'dich-vu';
  return 'mua-sam';
}

export async function ensureLinkedContractCaseForBidding(
  project: BiddingProject
): Promise<{
  contractCase: ContractCase;
  updatedProject: BiddingProject;
  createdNew: boolean;
}> {
  const existingCases = await listContractCases();
  if (project.linkedContractCaseId) {
    const found = existingCases.find((c) => c.id === project.linkedContractCaseId);
    if (found) {
      await setKvValue(CONTRACT_OPEN_CASE_KV_KEY, found.id);
      return { contractCase: found, updatedProject: project, createdNew: false };
    }
  }

  const [packs, parties] = await Promise.all([
    listAllContractPacks(),
    listContractParties(),
  ]);
  const targetIndustry = mapPackageTypeToIndustry(project.packageType);
  const matchedPack =
    packs.find((p) => p.industry === targetIndustry) ||
    packs[0] ||
    SYSTEM_CONTRACT_PACKS[0];

  const investorParty = project.investorPartyId
    ? parties.find((p) => p.id === project.investorPartyId)
    : parties.find((p) => p.name === project.investorName);
  const contractorParty = project.contractorPartyId
    ? parties.find((p) => p.id === project.contractorPartyId)
    : parties.find((p) => p.name === project.contractorName);

  const sysFmt = readAppFormatSettings();
  const baseCase = createDemoContractCaseForPack(
    matchedPack,
    investorParty || parties.find((p) => p.role === 'client') || parties[0],
    contractorParty || parties.find((p) => p.isDefaultSelf) || parties[1] || parties[0],
    {
      dateFormat: sysFmt.dateFormat,
      numberFormat: sysFmt.numberFormat,
      currencyCode: project.currencyCode === 'USD' ? 'USD' : sysFmt.currencyCode,
      currencyUnitLabel: project.currencyCode === 'USD' ? 'USD' : sysFmt.currencyUnitLabel,
      currencyShortSymbol: project.currencyCode === 'USD' ? '$' : sysFmt.currencyShortSymbol,
      currencyWordUnit: project.currencyCode === 'USD' ? 'đô la Mỹ' : sysFmt.currencyWordUnit,
    }
  );

  const now = new Date().toISOString();
  const linkedCase: ContractCase = {
    ...baseCase,
    id: `case-bid-${Date.now()}`,
    title: project.packageName,
    meta: {
      ...baseCase.meta,
      contractNumber: project.packageCode
        ? `HĐ-${project.packageCode}`
        : baseCase.meta.contractNumber,
      packageName: project.packageName,
      location: 'Hà Nội',
    },
    partyA: {
      ...baseCase.partyA,
      name: project.investorName || baseCase.partyA.name,
    },
    partyB: {
      ...baseCase.partyB,
      name: project.contractorName || baseCase.partyB.name,
    },
    items:
      project.estimatedPrice > 0
        ? [
            {
              id: `item-bid-${Date.now()}`,
              stt: 1,
              name: project.packageName,
              spec: `Gói thầu ${project.packageCode || ''} (${matchedPack.name})`.trim(),
              unit: 'Gói',
              quantity: 1,
              unitPrice: project.estimatedPrice,
            },
          ]
        : baseCase.items,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
  };

  await saveContractCase(linkedCase);
  await setKvValue(CONTRACT_OPEN_CASE_KV_KEY, linkedCase.id);

  const updatedProject: BiddingProject = {
    ...project,
    linkedContractCaseId: linkedCase.id,
    auditLog: appendBiddingAuditEntry(project, {
      action: 'contract-linked',
      detail: `Liên kết sang Bộ Hợp đồng ${linkedCase.meta.contractNumber}`,
    }),
    updatedAt: now,
  };
  await saveBiddingProject(updatedProject);

  return { contractCase: linkedCase, updatedProject, createdNew: true };
}

// ============================================================================
// AUDIT LOG & PER-USER CLOUD SYNC (MONGODB + FIREBASE AUTH)
// ============================================================================

export function appendBiddingAuditEntry(
  project: BiddingProject,
  entry: {
    action: BiddingAuditEntry['action'];
    detail: string;
    taskId?: string;
    actor?: string;
  }
): BiddingAuditEntry[] {
  const next: BiddingAuditEntry = {
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: new Date().toISOString(),
    actor: entry.actor || 'Người dùng',
    action: entry.action,
    taskId: entry.taskId,
    detail: entry.detail.slice(0, 380),
  };
  return [next, ...(project.auditLog || [])].slice(0, 200);
}

const BIDDING_SYNC_META_STORAGE_KEY = 'tm_bidding_sync_meta_v1';

export function readBiddingSyncMeta(): { lastSyncedAt?: string } {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(BIDDING_SYNC_META_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { lastSyncedAt?: string }) : {};
  } catch {
    return {};
  }
}

export function writeBiddingSyncMeta(meta: { lastSyncedAt?: string }): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BIDDING_SYNC_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // ignore storage quota errors
  }
}

export interface BiddingCloudSyncResult {
  ok: boolean;
  syncedAt?: string;
  mergedCount?: number;
  message: string;
}

export async function syncBiddingProjectsWithCloud(
  getIdToken: () => Promise<string | null>
): Promise<BiddingCloudSyncResult> {
  try {
    const token = await getIdToken();
    if (!token) {
      return {
        ok: false,
        message: 'Chưa đăng nhập Google — đang lưu cục bộ trên trình duyệt.',
      };
    }

    const localProjects = await listBiddingProjects(true);
    const res = await fetch('/api/v1/bidding/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        projects: localProjects,
        clientUpdatedAt: new Date().toISOString(),
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      return {
        ok: false,
        message: json?.error?.message || `Không thể đồng bộ (${res.status}).`,
      };
    }

    const remoteProjects = Array.isArray(json.data?.projects)
      ? (json.data.projects as BiddingProject[])
      : localProjects;
    await restoreBiddingProjectsSnapshot(remoteProjects, 'merge');

    const syncedAt = String(json.data?.updatedAt || new Date().toISOString());
    writeBiddingSyncMeta({ lastSyncedAt: syncedAt });

    return {
      ok: true,
      syncedAt,
      mergedCount: remoteProjects.filter((p) => !p.deletedAt).length,
      message: 'Đã đồng bộ hồ sơ Đấu thầu lên Đám mây.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi đồng bộ dữ liệu Đấu thầu.',
    };
  }
}

