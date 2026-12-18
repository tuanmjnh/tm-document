'use client';

import { getKvValue, setKvValue } from '@/lib/cache/offline-db';
import {
  createDemoDispatchRecords,
  type DispatchRecord,
} from '@/shared/dispatch/schema';

export const DISPATCH_KV_KEY = 'tm_dispatch_records_v1';

export async function listDispatchRecords(): Promise<DispatchRecord[]> {
  const stored = await getKvValue<DispatchRecord[] | null>(DISPATCH_KV_KEY, null);
  if (stored && Array.isArray(stored)) {
    return stored;
  }
  const seeded = createDemoDispatchRecords();
  await setKvValue(DISPATCH_KV_KEY, seeded);
  return seeded;
}

export async function saveDispatchRecord(
  record: DispatchRecord
): Promise<DispatchRecord[]> {
  const list = await listDispatchRecords();
  const now = new Date().toISOString();
  const normalized: DispatchRecord = {
    ...record,
    createdAt: record.createdAt || now,
    updatedAt: now,
  };
  const exists = list.some((r) => r.id === normalized.id);
  const next = exists
    ? list.map((r) => (r.id === normalized.id ? normalized : r))
    : [normalized, ...list];
  await setKvValue(DISPATCH_KV_KEY, next);
  return next;
}

export async function deleteDispatchRecord(id: string): Promise<DispatchRecord[]> {
  const list = await listDispatchRecords();
  const next = list.filter((r) => r.id !== id);
  await setKvValue(DISPATCH_KV_KEY, next);
  return next;
}

export async function resetDemoDispatchRecords(): Promise<DispatchRecord[]> {
  const seeded = createDemoDispatchRecords();
  await setKvValue(DISPATCH_KV_KEY, seeded);
  return seeded;
}

export async function restoreDispatchRecordsSnapshot(
  incoming: DispatchRecord[],
  mode: 'merge' | 'replace'
): Promise<number> {
  if (!Array.isArray(incoming)) return 0;
  if (mode === 'replace') {
    await setKvValue(DISPATCH_KV_KEY, incoming);
    return incoming.length;
  }
  const existing = await listDispatchRecords();
  const byId = new Map<string, DispatchRecord>();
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
  await setKvValue(DISPATCH_KV_KEY, Array.from(byId.values()));
  return incoming.length;
}
