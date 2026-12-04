'use client';

import { getKvValue, setKvValue } from '@/lib/cache/offline-db';
import {
  parseContractNumberInput,
  type CatalogItem,
  type ClauseBlock,
  type ContractCase,
  type ContractPack,
  type LegalCitation,
  type PartyProfile,
} from '@/shared/contracts/schema';
import {
  DEMO_CATALOG_ITEMS,
  DEMO_PARTY_PROFILES,
  SYSTEM_CLAUSE_BLOCKS,
  SYSTEM_CONTRACT_PACKS,
  SYSTEM_LEGAL_CITATIONS,
  createDemoContractCaseForPack,
} from '@/shared/contracts/presets';
import { writeContractPrefs } from '@/lib/storage/contract-prefs';

export const CONTRACT_KV_KEYS = {
  parties: 'contract_parties_v1',
  catalog: 'contract_catalog_v1',
  citations: 'contract_citations_v1',
  clauses: 'contract_clauses_v1',
  customPacks: 'contract_packs_v1',
  cases: 'contract_cases_v1',
} as const;

export interface ContractLibrarySnapshot {
  parties: PartyProfile[];
  catalog: CatalogItem[];
  citations: LegalCitation[];
  clauses: ClauseBlock[];
  customPacks: ContractPack[];
}

export interface ContractWorkspaceSyncPayload {
  library: ContractLibrarySnapshot;
  cases: ContractCase[];
  updatedAt: string;
}

// ============================================================================
// CRUD HELPERS (OFFLINE-FIRST INDEXEDDB VIA KV STORE)
// ============================================================================

export async function listContractParties(): Promise<PartyProfile[]> {
  const stored = await getKvValue<PartyProfile[] | null>(CONTRACT_KV_KEYS.parties, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const seeded = DEMO_PARTY_PROFILES.map((p) => ({ ...p }));
    await setKvValue(CONTRACT_KV_KEYS.parties, seeded);
    return seeded;
  }
  return stored;
}

export async function saveContractParty(party: PartyProfile): Promise<PartyProfile[]> {
  const all = await listContractParties();
  const now = new Date().toISOString();
  const nextParty: PartyProfile = { ...party, updatedAt: now };
  const exists = all.some((p) => p.id === nextParty.id);
  let nextList = exists
    ? all.map((p) => (p.id === nextParty.id ? nextParty : p))
    : [nextParty, ...all];
  if (nextParty.isDefaultSelf) {
    nextList = nextList.map((p) => ({
      ...p,
      isDefaultSelf: p.id === nextParty.id,
      role: p.id === nextParty.id ? 'self' : p.role === 'self' ? 'contractor' : p.role,
    }));
  }
  await setKvValue(CONTRACT_KV_KEYS.parties, nextList);
  return nextList;
}

export async function deleteContractParty(id: string): Promise<PartyProfile[]> {
  const all = await listContractParties();
  const nextList = all.filter((p) => p.id !== id);
  await setKvValue(CONTRACT_KV_KEYS.parties, nextList);
  return nextList;
}

export async function listContractCatalog(): Promise<CatalogItem[]> {
  const stored = await getKvValue<CatalogItem[] | null>(CONTRACT_KV_KEYS.catalog, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const seeded = DEMO_CATALOG_ITEMS.map((c) => ({ ...c }));
    await setKvValue(CONTRACT_KV_KEYS.catalog, seeded);
    return seeded;
  }
  return stored;
}

export async function saveContractCatalogItem(item: CatalogItem): Promise<CatalogItem[]> {
  const all = await listContractCatalog();
  const nextItem: CatalogItem = { ...item, updatedAt: new Date().toISOString() };
  const exists = all.some((c) => c.id === nextItem.id);
  const nextList = exists
    ? all.map((c) => (c.id === nextItem.id ? nextItem : c))
    : [nextItem, ...all];
  await setKvValue(CONTRACT_KV_KEYS.catalog, nextList);
  return nextList;
}

export async function deleteContractCatalogItem(id: string): Promise<CatalogItem[]> {
  const all = await listContractCatalog();
  const nextList = all.filter((c) => c.id !== id);
  await setKvValue(CONTRACT_KV_KEYS.catalog, nextList);
  return nextList;
}

/**
 * Bulk-imports catalog items from pasted TSV/CSV text:
 * Columns: Tên hàng hóa | Thông số kỹ thuật | ĐVT | Đơn giá | Danh mục
 */
export async function importCatalogFromDelimitedText(raw: string): Promise<{
  added: number;
  catalog: CatalogItem[];
}> {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { added: 0, catalog: await listContractCatalog() };
  }

  const all = await listContractCatalog();
  const now = new Date().toISOString();
  const created: CatalogItem[] = [];

  for (let i = 0; i < lines.length; i++) {
    const sep = lines[i].includes('\t') ? '\t' : lines[i].includes(';') ? ';' : ',';
    const cols = lines[i].split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));
    const name = cols[0] || '';
    if (!name || /^(tên hàng|ten_hang|name|hạng mục|stt)$/i.test(name)) continue;

    created.push({
      id: `cat-imp-${Date.now()}-${i}`,
      name,
      spec: cols[1] || '',
      unit: cols[2] || 'Bộ',
      defaultPrice: parseContractNumberInput(cols[3] || '0'),
      category: cols[4] || 'Nhập nhanh',
      sku: '',
      vatRate: 0,
      notes: '',
      updatedAt: now,
    });
  }

  const nextList = [...created, ...all];
  await setKvValue(CONTRACT_KV_KEYS.catalog, nextList);
  return { added: created.length, catalog: nextList };
}

export async function listContractCitations(): Promise<LegalCitation[]> {
  const stored = await getKvValue<LegalCitation[] | null>(CONTRACT_KV_KEYS.citations, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const seeded = SYSTEM_LEGAL_CITATIONS.map((c) => ({ ...c }));
    await setKvValue(CONTRACT_KV_KEYS.citations, seeded);
    return seeded;
  }
  return stored;
}

export async function saveContractCitations(items: LegalCitation[]): Promise<LegalCitation[]> {
  await setKvValue(CONTRACT_KV_KEYS.citations, items);
  return items;
}

export async function listContractClauses(): Promise<ClauseBlock[]> {
  const stored = await getKvValue<ClauseBlock[] | null>(CONTRACT_KV_KEYS.clauses, null);
  if (!stored || !Array.isArray(stored) || stored.length === 0) {
    const seeded = SYSTEM_CLAUSE_BLOCKS.map((c) => ({ ...c }));
    await setKvValue(CONTRACT_KV_KEYS.clauses, seeded);
    return seeded;
  }
  return stored;
}

export async function listCustomContractPacks(): Promise<ContractPack[]> {
  const stored = await getKvValue<ContractPack[] | null>(CONTRACT_KV_KEYS.customPacks, null);
  return Array.isArray(stored) ? stored : [];
}

export async function listAllContractPacks(): Promise<ContractPack[]> {
  const custom = await listCustomContractPacks();
  const customById = new Map(custom.map((p) => [p.id, p]));
  const mergedSystem = SYSTEM_CONTRACT_PACKS.map((sys) => customById.get(sys.id) || sys);
  const extraCustom = custom.filter(
    (c) => !SYSTEM_CONTRACT_PACKS.some((sys) => sys.id === c.id)
  );
  return [...mergedSystem, ...extraCustom];
}

export async function saveCustomContractPack(pack: ContractPack): Promise<ContractPack[]> {
  const custom = await listCustomContractPacks();
  const nextPack: ContractPack = { ...pack, updatedAt: new Date().toISOString() };
  const exists = custom.some((p) => p.id === nextPack.id);
  const nextCustom = exists
    ? custom.map((p) => (p.id === nextPack.id ? nextPack : p))
    : [nextPack, ...custom];
  await setKvValue(CONTRACT_KV_KEYS.customPacks, nextCustom);
  return listAllContractPacks();
}

export async function deleteCustomContractPack(id: string): Promise<ContractPack[]> {
  const custom = await listCustomContractPacks();
  await setKvValue(
    CONTRACT_KV_KEYS.customPacks,
    custom.filter((p) => p.id !== id)
  );
  return listAllContractPacks();
}

export async function listContractCases(includeDeleted = false): Promise<ContractCase[]> {
  const stored = await getKvValue<ContractCase[] | null>(CONTRACT_KV_KEYS.cases, null);
  if (!stored || !Array.isArray(stored)) {
    const seeded = [createDemoContractCaseForPack(SYSTEM_CONTRACT_PACKS[0])];
    await setKvValue(CONTRACT_KV_KEYS.cases, seeded);
    return seeded;
  }
  return includeDeleted ? stored : stored.filter((c) => !c.deletedAt);
}

export async function saveContractCase(contractCase: ContractCase): Promise<ContractCase[]> {
  const all = await listContractCases(true);
  const now = new Date().toISOString();
  const nextCase: ContractCase = { ...contractCase, updatedAt: now, deletedAt: null };
  const exists = all.some((c) => c.id === nextCase.id);
  const nextAll = exists
    ? all.map((c) => (c.id === nextCase.id ? nextCase : c))
    : [nextCase, ...all];
  await setKvValue(CONTRACT_KV_KEYS.cases, nextAll);
  return nextAll.filter((c) => !c.deletedAt);
}

export async function deleteContractCase(id: string): Promise<ContractCase[]> {
  const all = await listContractCases(true);
  const now = new Date().toISOString();
  const nextAll = all.map((c) =>
    c.id === id ? { ...c, deletedAt: now, updatedAt: now } : c
  );
  await setKvValue(CONTRACT_KV_KEYS.cases, nextAll);
  return nextAll.filter((c) => !c.deletedAt);
}

export async function resetContractDemoData(): Promise<{
  parties: PartyProfile[];
  catalog: CatalogItem[];
  citations: LegalCitation[];
  clauses: ClauseBlock[];
  packs: ContractPack[];
  cases: ContractCase[];
}> {
  const parties = DEMO_PARTY_PROFILES.map((p) => ({ ...p }));
  const catalog = DEMO_CATALOG_ITEMS.map((c) => ({ ...c }));
  const citations = SYSTEM_LEGAL_CITATIONS.map((c) => ({ ...c }));
  const clauses = SYSTEM_CLAUSE_BLOCKS.map((c) => ({ ...c }));
  const cases = [createDemoContractCaseForPack(SYSTEM_CONTRACT_PACKS[0])];

  await Promise.all([
    setKvValue(CONTRACT_KV_KEYS.parties, parties),
    setKvValue(CONTRACT_KV_KEYS.catalog, catalog),
    setKvValue(CONTRACT_KV_KEYS.citations, citations),
    setKvValue(CONTRACT_KV_KEYS.clauses, clauses),
    setKvValue(CONTRACT_KV_KEYS.customPacks, []),
    setKvValue(CONTRACT_KV_KEYS.cases, cases),
  ]);

  return {
    parties,
    catalog,
    citations,
    clauses,
    packs: SYSTEM_CONTRACT_PACKS,
    cases,
  };
}

// ============================================================================
// BACKUP & CLOUD SYNC SNAPSHOTS (LWW BY updatedAt)
// ============================================================================

export async function exportContractLibrarySnapshot(): Promise<ContractLibrarySnapshot> {
  const [parties, catalog, citations, clauses, customPacks] = await Promise.all([
    listContractParties(),
    listContractCatalog(),
    listContractCitations(),
    listContractClauses(),
    listCustomContractPacks(),
  ]);
  return { parties, catalog, citations, clauses, customPacks };
}

export async function restoreContractLibrarySnapshot(
  snapshot: Partial<ContractLibrarySnapshot>,
  mode: 'merge' | 'replace'
): Promise<number> {
  let count = 0;
  if (Array.isArray(snapshot.parties)) {
    const next =
      mode === 'replace'
        ? snapshot.parties
        : mergeByIdUpdatedAt(await listContractParties(), snapshot.parties);
    await setKvValue(CONTRACT_KV_KEYS.parties, next);
    count += snapshot.parties.length;
  }
  if (Array.isArray(snapshot.catalog)) {
    const next =
      mode === 'replace'
        ? snapshot.catalog
        : mergeByIdUpdatedAt(await listContractCatalog(), snapshot.catalog);
    await setKvValue(CONTRACT_KV_KEYS.catalog, next);
    count += snapshot.catalog.length;
  }
  if (Array.isArray(snapshot.citations)) {
    await setKvValue(CONTRACT_KV_KEYS.citations, snapshot.citations);
    count += snapshot.citations.length;
  }
  if (Array.isArray(snapshot.clauses)) {
    await setKvValue(CONTRACT_KV_KEYS.clauses, snapshot.clauses);
    count += snapshot.clauses.length;
  }
  if (Array.isArray(snapshot.customPacks)) {
    const next =
      mode === 'replace'
        ? snapshot.customPacks
        : mergeByIdUpdatedAt(await listCustomContractPacks(), snapshot.customPacks);
    await setKvValue(CONTRACT_KV_KEYS.customPacks, next);
    count += snapshot.customPacks.length;
  }
  return count;
}

export async function restoreContractCasesSnapshot(
  incoming: ContractCase[],
  mode: 'merge' | 'replace'
): Promise<number> {
  if (!Array.isArray(incoming)) return 0;
  const next =
    mode === 'replace'
      ? incoming
      : mergeByIdUpdatedAt(await listContractCases(true), incoming);
  await setKvValue(CONTRACT_KV_KEYS.cases, next);
  return incoming.length;
}

function mergeByIdUpdatedAt<T extends { id: string; updatedAt?: string }>(
  local: T[],
  remote: T[]
): T[] {
  const byId = new Map<string, T>();
  for (const item of local) {
    if (item && typeof item.id === 'string') byId.set(item.id, item);
  }
  for (const item of remote) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
    } else {
      const prevTs = prev.updatedAt || '';
      const nextTs = item.updatedAt || '';
      if (nextTs >= prevTs) {
        byId.set(item.id, item);
      }
    }
  }
  return Array.from(byId.values());
}

export interface ContractCloudSyncResult {
  ok: boolean;
  syncedAt?: string;
  message: string;
  mergedCasesCount?: number;
}

export async function syncContractWorkspaceWithCloud(
  getIdToken: () => Promise<string | null>
): Promise<ContractCloudSyncResult> {
  try {
    const token = await getIdToken();
    if (!token) {
      return { ok: false, message: 'Chưa đăng nhập Google — đang lưu cục bộ trên trình duyệt.' };
    }

    const [localLibrary, localCases] = await Promise.all([
      exportContractLibrarySnapshot(),
      listContractCases(true),
    ]);

    const res = await fetch('/api/v1/contracts/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        library: localLibrary,
        cases: localCases,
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

    const remoteData = json.data as ContractWorkspaceSyncPayload | undefined;
    if (remoteData?.library) {
      await restoreContractLibrarySnapshot(remoteData.library, 'merge');
    }
    if (Array.isArray(remoteData?.cases)) {
      await restoreContractCasesSnapshot(remoteData.cases, 'merge');
    }

    const syncedAt = remoteData?.updatedAt || new Date().toISOString();
    writeContractPrefs({ lastSyncedAt: syncedAt });

    return {
      ok: true,
      syncedAt,
      mergedCasesCount: Array.isArray(remoteData?.cases)
        ? remoteData.cases.filter((c) => !c.deletedAt).length
        : localCases.filter((c) => !c.deletedAt).length,
      message: 'Đã đồng bộ dữ liệu Hợp đồng với MongoDB Cloud.',
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi đồng bộ dữ liệu hợp đồng.',
    };
  }
}
