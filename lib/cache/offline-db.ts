import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { clearAllPageOptions } from '@/lib/storage/page-options';
import {
  createSampleCongVan,
  createSampleQuyetDinh,
  type DocModel,
} from '@/shared/docmodel/schema';
import { SYSTEM_PROFILES, type StyleProfile } from '@/shared/profiles/vn-profiles';
import {
  createChromeLocalDefaultProvider,
  createDefaultAiProviders,
  createDefaultStorageProviders,
  isChromeLocalProvider,
  isLoopbackUrl,
  type UserAiProvider,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import {
  PRESET_MAX_COUNT,
  createDefaultAiPresets,
  type AiPromptPreset,
} from '@/shared/ai/presets';
import { createHoaPhatStarterPreset } from '@/shared/ai/product-csv';
import {
  createStarterTemplates,
  type DocumentTemplateRecord,
} from '@/shared/templates/template-engine';

export interface StoredDoc {
  id: string;
  title: string;
  profileId: string;
  model: DocModel;
  version: number;
  updatedAt: string;
  pinned?: boolean;
  tags?: string[];
  versions?: Array<{ version: number; savedAt: string; note: string; model: DocModel }>;
}

export interface LibraryFileRecord {
  id: string;
  root: 'input' | 'output';
  folder: string;
  name: string;
  mime: string;
  size: number;
  format: string;
  blob: Blob;
  createdAt: string;
  deletedAt?: string | null;
}

export interface JobRecord {
  id: string;
  opId: string;
  label: string;
  runtime: 'browser' | 'server';
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  progress: number;
  inputSummary: string;
  outputSummary?: string;
  artifactFileId?: string;
  error?: string;
  createdAt: string;
  finishedAt?: string;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  category: 'job' | 'style' | 'offline' | 'reminder' | 'system';
  read: boolean;
  targetView?: string;
  createdAt: string;
}

export interface NotificationSettings {
  enabled: boolean;
  onJobComplete: boolean;
  onStyleIssues: boolean;
  onOfflineChange: boolean;
  autoReminderMinutes: number; // 0 = off
}

export interface LocalAiConfig {
  id: string;
  name: string;
  mode: 'server-gemini' | 'local-ollama';
  baseUrl: string;
  model: string;
  isDefault: boolean;
}

interface TmDocumentSchema extends DBSchema {
  docs: { key: string; value: StoredDoc; indexes: { 'by-updated': string } };
  files: { key: string; value: LibraryFileRecord; indexes: { 'by-root': string } };
  jobs: { key: string; value: JobRecord; indexes: { 'by-created': string } };
  profiles: { key: string; value: StyleProfile };
  notifications: { key: string; value: AppNotification; indexes: { 'by-created': string } };
  kv: { key: string; value: { key: string; value: unknown; expiresAt?: number } };
}

const DB_NAME = 'tm-document-db';
const DB_VERSION = 1;

// Fast in-memory L1 cache for instant data access
const memoryCache = new Map<string, { data: unknown; ts: number }>();
let cacheHits = 0;
let cacheMisses = 0;

export function getMemoryCacheMetrics() {
  return {
    entries: memoryCache.size,
    hits: cacheHits,
    misses: cacheMisses,
    hitRate:
      cacheHits + cacheMisses > 0
        ? Math.round((cacheHits / (cacheHits + cacheMisses)) * 100)
        : 100,
  };
}

const localClearHooks = new Set<() => void>();

export function registerLocalClearHook(fn: () => void): () => void {
  localClearHooks.add(fn);
  return () => {
    localClearHooks.delete(fn);
  };
}

export function invalidateMemoryCache(prefix?: string, resetStats = false) {
  if (!prefix) {
    memoryCache.clear();
    if (resetStats) {
      cacheHits = 0;
      cacheMisses = 0;
    }
    return;
  }
  for (const k of memoryCache.keys()) {
    if (k.startsWith(prefix)) memoryCache.delete(k);
  }
}

let dbPromise: Promise<IDBPDatabase<TmDocumentSchema>> | null = null;

async function getDb(): Promise<IDBPDatabase<TmDocumentSchema>> {
  if (typeof window === 'undefined') {
    throw new Error('IndexedDB chỉ khả dụng trên trình duyệt.');
  }
  if (!dbPromise) {
    dbPromise = openDB<TmDocumentSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('docs')) {
          const s = db.createObjectStore('docs', { keyPath: 'id' });
          s.createIndex('by-updated', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('files')) {
          const s = db.createObjectStore('files', { keyPath: 'id' });
          s.createIndex('by-root', 'root');
        }
        if (!db.objectStoreNames.contains('jobs')) {
          const s = db.createObjectStore('jobs', { keyPath: 'id' });
          s.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('profiles')) {
          db.createObjectStore('profiles', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('notifications')) {
          const s = db.createObjectStore('notifications', { keyPath: 'id' });
          s.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('kv')) {
          db.createObjectStore('kv', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function ensureSeededData(): Promise<void> {
  const db = await getDb();
  const seeded = await db.get('kv', 'seeded_v1');
  if (seeded) return;

  // Seed system style profiles
  for (const prof of SYSTEM_PROFILES) {
    await db.put('profiles', prof);
  }

  // Seed sample Vietnamese administrative documents
  const congVan = createSampleCongVan();
  const quyetDinh = createSampleQuyetDinh();

  await db.put('docs', {
    id: 'doc-cong-van-01',
    title: congVan.meta.title || 'Công văn mẫu',
    profileId: 'vn-nd30-2020',
    model: congVan,
    version: 1,
    updatedAt: new Date().toISOString(),
    versions: [
      { version: 1, savedAt: new Date().toISOString(), note: 'Bản khởi tạo mẫu', model: congVan },
    ],
  });

  await db.put('docs', {
    id: 'doc-quyet-dinh-02',
    title: quyetDinh.meta.title || 'Quyết định mẫu',
    profileId: 'vn-nd30-2020',
    model: quyetDinh,
    version: 1,
    updatedAt: new Date(Date.now() - 3600_000).toISOString(),
    versions: [
      {
        version: 1,
        savedAt: new Date(Date.now() - 3600_000).toISOString(),
        note: 'Bản mẫu chuẩn NĐ 30/2020',
        model: quyetDinh,
      },
    ],
  });

  // Seed a sample notification
  await db.put('notifications', {
    id: 'notif-welcome',
    title: 'TM Document đã sẵn sàng ngoại tuyến',
    body: 'Bộ nhớ đệm IndexedDB và 3 bộ quy chuẩn thể thức VN đã được đồng bộ cục bộ trên thiết bị của bạn.',
    category: 'system',
    read: false,
    targetView: 'editor',
    createdAt: new Date().toISOString(),
  });

  // Seed default notification settings
  await db.put('kv', {
    key: 'notification_settings',
    value: {
      enabled: true,
      onJobComplete: true,
      onStyleIssues: true,
      onOfflineChange: true,
      autoReminderMinutes: 0,
    } satisfies NotificationSettings,
  });

  // Seed default AI connections (no secrets stored!)
  await db.put('kv', {
    key: 'ai_connections',
    value: [
      {
        id: 'gemini-server',
        name: 'Gemini AI (Máy chủ ứng dụng)',
        mode: 'server-gemini',
        baseUrl: '/api/v1/ai/tasks',
        model: 'gemini-4-hydrogen',
        isDefault: true,
      },
      {
        id: 'local-ollama',
        name: 'Ollama Cục Bộ (Trình duyệt)',
        mode: 'local-ollama',
        baseUrl: 'http://localhost:11434',
        model: 'qwen2.5:7b',
        isDefault: false,
      },
    ] satisfies LocalAiConfig[],
  });

  await db.put('kv', { key: 'seeded_v1', value: true });
}

// --- Docs Repository ---
export async function listDocs(): Promise<StoredDoc[]> {
  const cached = memoryCache.get('docs:all');
  if (cached && Date.now() - cached.ts < 5000) {
    cacheHits++;
    return cached.data as StoredDoc[];
  }
  cacheMisses++;
  const db = await getDb();
  const items = await db.getAll('docs');
  items.sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    return b.updatedAt.localeCompare(a.updatedAt);
  });
  memoryCache.set('docs:all', { data: items, ts: Date.now() });
  return items;
}

export async function saveDoc(doc: StoredDoc, snapshotNote?: string): Promise<StoredDoc> {
  const db = await getDb();
  const existing = await db.get('docs', doc.id);
  const nextVersion = existing ? existing.version + 1 : doc.version || 1;
  const now = new Date().toISOString();
  const versions = [...(existing?.versions || doc.versions || [])];
  if (snapshotNote || !existing) {
    versions.unshift({
      version: nextVersion,
      savedAt: now,
      note: snapshotNote || 'Lưu tự động',
      model: structuredClone(doc.model),
    });
  }
  const updated: StoredDoc = {
    ...doc,
    pinned: doc.pinned ?? existing?.pinned ?? false,
    tags: doc.tags ?? existing?.tags ?? [],
    version: nextVersion,
    updatedAt: now,
    versions: versions.slice(0, 20),
  };
  await db.put('docs', updated);
  invalidateMemoryCache('docs:');
  return updated;
}

export async function toggleDocPin(id: string): Promise<StoredDoc | null> {
  const db = await getDb();
  const existing = await db.get('docs', id);
  if (!existing) return null;
  const updated: StoredDoc = {
    ...existing,
    pinned: !existing.pinned,
  };
  await db.put('docs', updated);
  invalidateMemoryCache('docs:');
  return updated;
}

export async function updateDocTags(id: string, rawTags: string[]): Promise<StoredDoc | null> {
  const db = await getDb();
  const existing = await db.get('docs', id);
  if (!existing) return null;
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawTags) {
    const clean = raw.trim().replace(/^#+/, '').slice(0, 24);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(clean);
    if (normalized.length >= 8) break;
  }
  const updated: StoredDoc = {
    ...existing,
    tags: normalized,
  };
  await db.put('docs', updated);
  invalidateMemoryCache('docs:');
  return updated;
}

export async function deleteDoc(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('docs', id);
  invalidateMemoryCache('docs:');
}

// --- Profiles Repository ---
export async function listProfiles(): Promise<StyleProfile[]> {
  const cached = memoryCache.get('profiles:all');
  if (cached && Date.now() - cached.ts < 10_000) {
    cacheHits++;
    return cached.data as StyleProfile[];
  }
  cacheMisses++;
  const db = await getDb();
  const items = await db.getAll('profiles');
  const result = items.length > 0 ? items : SYSTEM_PROFILES;
  memoryCache.set('profiles:all', { data: result, ts: Date.now() });
  return result;
}

export async function saveProfile(profile: StyleProfile): Promise<void> {
  const db = await getDb();
  await db.put('profiles', profile);
  invalidateMemoryCache('profiles:');
}

export async function deleteProfile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('profiles', id);
  invalidateMemoryCache('profiles:');
}

// --- Library Files Repository ---
export async function listLibraryFiles(includeDeleted = false): Promise<LibraryFileRecord[]> {
  const db = await getDb();
  const all = await db.getAll('files');
  return all
    .filter((f) => (includeDeleted ? true : !f.deletedAt))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveLibraryFile(record: Omit<LibraryFileRecord, 'id' | 'createdAt'>): Promise<LibraryFileRecord> {
  const db = await getDb();
  const full: LibraryFileRecord = {
    ...record,
    id: `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
    deletedAt: null,
  };
  await db.put('files', full);
  return full;
}

export async function softDeleteLibraryFile(id: string): Promise<void> {
  const db = await getDb();
  const rec = await db.get('files', id);
  if (!rec) return;
  await db.put('files', { ...rec, deletedAt: new Date().toISOString() });
}

export async function restoreLibraryFile(id: string): Promise<void> {
  const db = await getDb();
  const rec = await db.get('files', id);
  if (!rec) return;
  await db.put('files', { ...rec, deletedAt: null });
}

export async function purgeLibraryFile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('files', id);
}

// --- Jobs Repository ---
export async function listJobs(): Promise<JobRecord[]> {
  const db = await getDb();
  const items = await db.getAll('jobs');
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function saveJob(job: JobRecord): Promise<void> {
  const db = await getDb();
  await db.put('jobs', job);
}

export async function deleteJob(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('jobs', id);
}

export async function clearJobs(): Promise<void> {
  const db = await getDb();
  await db.clear('jobs');
}

// --- Notifications Repository ---
export async function listNotifications(): Promise<AppNotification[]> {
  const db = await getDb();
  const items = await db.getAll('notifications');
  return items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function addNotificationRecord(
  notif: Omit<AppNotification, 'id' | 'createdAt' | 'read'>
): Promise<AppNotification> {
  const db = await getDb();
  const full: AppNotification = {
    ...notif,
    id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    read: false,
    createdAt: new Date().toISOString(),
  };
  await db.put('notifications', full);
  return full;
}

export async function markAllNotificationsRead(): Promise<void> {
  const db = await getDb();
  const all = await db.getAll('notifications');
  for (const n of all) {
    if (!n.read) await db.put('notifications', { ...n, read: true });
  }
}

export async function clearNotifications(): Promise<void> {
  const db = await getDb();
  await db.clear('notifications');
}

// --- Settings / KV ---
export async function getKvValue<T>(key: string, fallback: T): Promise<T> {
  const cached = memoryCache.get(`kv:${key}`);
  if (cached && Date.now() - cached.ts < 10_000) {
    cacheHits++;
    return cached.data as T;
  }
  cacheMisses++;
  const db = await getDb();
  const rec = await db.get('kv', key);
  const val = rec ? (rec.value as T) : fallback;
  memoryCache.set(`kv:${key}`, { data: val, ts: Date.now() });
  return val;
}

export async function setKvValue<T>(key: string, value: T): Promise<void> {
  const db = await getDb();
  await db.put('kv', { key, value });
  memoryCache.set(`kv:${key}`, { data: value, ts: Date.now() });
}

export async function getStorageQuotaEstimate(): Promise<{ usedBytes: number; quotaBytes: number }> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    const est = await navigator.storage.estimate();
    return { usedBytes: est.usage || 0, quotaBytes: est.quota || 0 };
  }
  return { usedBytes: 0, quotaBytes: 0 };
}

export interface IndexedDbStoreCounts {
  docs: number;
  files: number;
  jobs: number;
  profiles: number;
  notifications: number;
  kv: number;
  total: number;
}

export async function getIndexedDbStoreCounts(): Promise<IndexedDbStoreCounts> {
  if (typeof window === 'undefined') {
    return { docs: 0, files: 0, jobs: 0, profiles: 0, notifications: 0, kv: 0, total: 0 };
  }
  const db = await getDb();
  const [docs, files, jobs, profiles, notifications, kv] = await Promise.all([
    db.count('docs'),
    db.count('files'),
    db.count('jobs'),
    db.count('profiles'),
    db.count('notifications'),
    db.count('kv'),
  ]);
  return {
    docs,
    files,
    jobs,
    profiles,
    notifications,
    kv,
    total: docs + files + jobs + profiles + notifications + kv,
  };
}

export async function getCacheStorageStats(): Promise<{ cacheCount: number; entries: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { cacheCount: 0, entries: 0 };
  }
  try {
    const keys = await window.caches.keys();
    let entries = 0;
    for (const key of keys) {
      const cache = await window.caches.open(key);
      const reqs = await cache.keys();
      entries += reqs.length;
    }
    return { cacheCount: keys.length, entries };
  } catch {
    return { cacheCount: 0, entries: 0 };
  }
}

export interface DetailedStorageBreakdown {
  docs: { count: number; totalVersions: number; trimmableVersions: number; bytes: number };
  activeFiles: { count: number; bytes: number };
  trashedFiles: { count: number; bytes: number };
  jobs: { count: number; oldCount: number; bytes: number };
  notifications: { count: number; readCount: number; bytes: number };
  templatesAndConfig: { kvCount: number; profileCount: number; bytes: number };
  totalIndexedDbBytes: number;
}

function estimateJsonBytes(value: unknown): number {
  try {
    const str = JSON.stringify(value);
    if (!str) return 0;
    return typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(str).length : str.length * 2;
  } catch {
    return 0;
  }
}

export async function getDetailedStorageBreakdown(): Promise<DetailedStorageBreakdown> {
  if (typeof window === 'undefined') {
    return {
      docs: { count: 0, totalVersions: 0, trimmableVersions: 0, bytes: 0 },
      activeFiles: { count: 0, bytes: 0 },
      trashedFiles: { count: 0, bytes: 0 },
      jobs: { count: 0, oldCount: 0, bytes: 0 },
      notifications: { count: 0, readCount: 0, bytes: 0 },
      templatesAndConfig: { kvCount: 0, profileCount: 0, bytes: 0 },
      totalIndexedDbBytes: 0,
    };
  }
  const db = await getDb();
  const [docs, files, jobs, profiles, notifications, kv] = await Promise.all([
    db.getAll('docs'),
    db.getAll('files'),
    db.getAll('jobs'),
    db.getAll('profiles'),
    db.getAll('notifications'),
    db.getAll('kv'),
  ]);

  let totalVersions = 0;
  let trimmableVersions = 0;
  let docsBytes = 0;
  for (const d of docs) {
    const vLen = d.versions?.length || 0;
    totalVersions += vLen;
    if (vLen > 5) trimmableVersions += vLen - 5;
    docsBytes += estimateJsonBytes(d);
  }

  let activeFileCount = 0;
  let activeFileBytes = 0;
  let trashedFileCount = 0;
  let trashedFileBytes = 0;
  for (const f of files) {
    const sz = f.blob?.size || f.size || 0;
    if (f.deletedAt) {
      trashedFileCount++;
      trashedFileBytes += sz;
    } else {
      activeFileCount++;
      activeFileBytes += sz;
    }
  }

  const jobsBytes = estimateJsonBytes(jobs);
  const oldJobsCount = Math.max(0, jobs.length - 20);

  const readNotifCount = notifications.filter((n) => n.read).length;
  const notifsBytes = estimateJsonBytes(notifications);

  const templatesConfigBytes = estimateJsonBytes(kv) + estimateJsonBytes(profiles);

  return {
    docs: { count: docs.length, totalVersions, trimmableVersions, bytes: docsBytes },
    activeFiles: { count: activeFileCount, bytes: activeFileBytes },
    trashedFiles: { count: trashedFileCount, bytes: trashedFileBytes },
    jobs: { count: jobs.length, oldCount: oldJobsCount, bytes: jobsBytes },
    notifications: { count: notifications.length, readCount: readNotifCount, bytes: notifsBytes },
    templatesAndConfig: {
      kvCount: kv.length,
      profileCount: profiles.length,
      bytes: templatesConfigBytes,
    },
    totalIndexedDbBytes:
      docsBytes + activeFileBytes + trashedFileBytes + jobsBytes + notifsBytes + templatesConfigBytes,
  };
}

export async function purgeTrashedLibraryFiles(): Promise<{
  removedCount: number;
  freedBytes: number;
}> {
  const db = await getDb();
  const all = await db.getAll('files');
  const trashed = all.filter((f) => Boolean(f.deletedAt));
  let freedBytes = 0;
  for (const f of trashed) {
    freedBytes += f.blob?.size || f.size || 0;
    await db.delete('files', f.id);
  }
  return { removedCount: trashed.length, freedBytes };
}

export async function pruneOldJobs(
  keepLatest = 20
): Promise<{ removedCount: number; freedBytes: number }> {
  const db = await getDb();
  const all = await db.getAll('jobs');
  all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const toDelete = all.slice(keepLatest);
  let freedBytes = 0;
  for (const j of toDelete) {
    freedBytes += estimateJsonBytes(j);
    await db.delete('jobs', j.id);
  }
  return { removedCount: toDelete.length, freedBytes };
}

export async function clearReadNotifications(): Promise<{ removedCount: number }> {
  const db = await getDb();
  const all = await db.getAll('notifications');
  const readItems = all.filter((n) => n.read);
  for (const n of readItems) {
    await db.delete('notifications', n.id);
  }
  return { removedCount: readItems.length };
}

export async function trimDocVersionHistories(
  keepLatest = 5
): Promise<{ trimmedVersions: number; freedBytes: number }> {
  const db = await getDb();
  const docs = await db.getAll('docs');
  let trimmedVersions = 0;
  let freedBytes = 0;
  for (const d of docs) {
    const versions = d.versions || [];
    if (versions.length > keepLatest) {
      const removed = versions.slice(keepLatest);
      trimmedVersions += removed.length;
      freedBytes += estimateJsonBytes(removed);
      await db.put('docs', {
        ...d,
        versions: versions.slice(0, keepLatest),
      });
    }
  }
  if (trimmedVersions > 0) {
    invalidateMemoryCache('docs:');
  }
  return { trimmedVersions, freedBytes };
}

export async function clearAllBrowserCaches(): Promise<{
  deletedCaches: number;
  clearedMemoryEntries: number;
}> {
  const clearedMemoryEntries = memoryCache.size;
  invalidateMemoryCache(undefined, true);

  let deletedCaches = 0;
  if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((k) => window.caches.delete(k)));
      deletedCaches = keys.length;
    } catch {
      // Ignore restricted cache storage environments
    }
  }

  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
    try {
      const ch = new MessageChannel();
      await new Promise<void>((resolve) => {
        ch.port1.onmessage = () => resolve();
        navigator.serviceWorker.controller!.postMessage({ type: 'CLEAR_CACHES' }, [ch.port2]);
        window.setTimeout(resolve, 1000);
      });
    } catch {
      // Ignore SW messaging failures
    }
  }

  return { deletedCaches, clearedMemoryEntries };
}

export async function clearIndexedDbOnly(opts?: { reseed?: boolean }): Promise<void> {
  const db = await getDb();
  await Promise.all([
    db.clear('docs'),
    db.clear('files'),
    db.clear('jobs'),
    db.clear('profiles'),
    db.clear('notifications'),
    db.clear('kv'),
  ]);
  for (const hook of localClearHooks) {
    try {
      hook();
    } catch {
      // Ignore hook errors
    }
  }
  invalidateMemoryCache(undefined, true);

  if (opts?.reseed) {
    await ensureSeededData();
  } else {
    // Keep seeded marker so empty IndexedDB stays clean until user creates data or explicitly resets
    await db.put('kv', { key: 'seeded_v1', value: true });
    for (const prof of SYSTEM_PROFILES) {
      await db.put('profiles', prof);
    }
  }
}

export async function wipeAllLocalData(): Promise<void> {
  await clearAllBrowserCaches();
  await clearIndexedDbOnly({ reseed: true });
  clearAllPageOptions();
}

// --- Multi-Provider AI Repository (metadata only; secrets never stored here) ---
const AI_PROVIDERS_KEY = 'ai_providers_v2';
const STORAGE_PROVIDERS_KEY = 'storage_providers_v2';

// Alias máy chủ (rewrite /freellmapi trong next.config.ts) đọc port từ FREELLMAPI_ORIGIN.
// Bản ghi cũ lưu URL tuyệt đối http://127.0.0.1:<port> → bị FreeLLMAPI chặn CORS và hỏng
// ngay khi đổi port, nên quy về alias ngay khi đọc; người dùng không phải sửa Base URL tay.
const SERVER_PROXIED_BASE_ALIAS: Record<string, string> = {
  freellmapi: '/freellmapi/v1',
};

function normalizeStoredProvider(provider: UserAiProvider): UserAiProvider {
  const alias = SERVER_PROXIED_BASE_ALIAS[provider.definitionKey];
  const baseUrl = (provider.baseUrl || '').trim();
  if (!alias || !baseUrl || baseUrl === alias) return provider;
  if (!isLoopbackUrl(baseUrl)) return provider;
  return { ...provider, baseUrl: alias, mode: 'browser_local' };
}

const CHROME_AI_MIGRATION_KEY = 'tm_ai_chrome_local_seeded_v1';
const CHROME_AI_MODELS_V030_KEY = 'tm_ai_chrome_local_models_v030';

export async function listAiProviders(): Promise<UserAiProvider[]> {
  const existing = await getKvValue<UserAiProvider[] | null>(AI_PROVIDERS_KEY, null);
  if (existing && Array.isArray(existing) && existing.length > 0) {
    let normalized = existing.map(normalizeStoredProvider);
    let mutated = false;

    const alreadyMigrated = await getKvValue<boolean>(CHROME_AI_MIGRATION_KEY, false);
    if (!alreadyMigrated) {
      await setKvValue(CHROME_AI_MIGRATION_KEY, true);
      if (!normalized.some((p) => isChromeLocalProvider(p))) {
        normalized = [
          normalized[0],
          createChromeLocalDefaultProvider(),
          ...normalized.slice(1),
        ];
        mutated = true;
      }
    }

    const modelsV030Migrated = await getKvValue<boolean>(CHROME_AI_MODELS_V030_KEY, false);
    if (!modelsV030Migrated) {
      await setKvValue(CHROME_AI_MODELS_V030_KEY, true);
      const defaultChromeModels = createChromeLocalDefaultProvider().models;
      normalized = normalized.map((p) => {
        if (!isChromeLocalProvider(p)) return p;
        const merged = Array.from(new Set([...(p.models || []), ...defaultChromeModels]));
        if (merged.length === (p.models || []).length) return p;
        mutated = true;
        return {
          ...p,
          models: merged,
          selectedModel: p.selectedModel || 'gemini-nano',
        };
      });
    }

    if (mutated) {
      await setKvValue(AI_PROVIDERS_KEY, normalized);
    }
    return normalized;
  }
  const seeded = createDefaultAiProviders();
  await setKvValue(CHROME_AI_MIGRATION_KEY, true);
  await setKvValue(CHROME_AI_MODELS_V030_KEY, true);
  await setKvValue(AI_PROVIDERS_KEY, seeded);
  return seeded;
}

export async function saveAiProvider(provider: UserAiProvider): Promise<UserAiProvider[]> {
  const list = await listAiProviders();
  const idx = list.findIndex((p) => p.id === provider.id);
  const now = new Date().toISOString();
  let next: UserAiProvider[];
  if (idx >= 0) {
    next = list.map((p) => (p.id === provider.id ? { ...provider, updatedAt: now } : p));
  } else {
    next = [...list, { ...provider, createdAt: provider.createdAt || now, updatedAt: now }];
  }
  if (provider.isDefault) {
    next = next.map((p) => ({ ...p, isDefault: p.id === provider.id }));
  } else if (!next.some((p) => p.isDefault) && next.length > 0) {
    next[0] = { ...next[0], isDefault: true };
  }
  await setKvValue(AI_PROVIDERS_KEY, next);
  return next;
}

export async function deleteAiProvider(id: string): Promise<UserAiProvider[]> {
  const list = await listAiProviders();
  let next = list.filter((p) => p.id !== id);
  if (next.length === 0) {
    next = createDefaultAiProviders();
  } else if (!next.some((p) => p.isDefault)) {
    next[0] = { ...next[0], isDefault: true };
  }
  await setKvValue(AI_PROVIDERS_KEY, next);
  return next;
}

export async function setDefaultAiProvider(id: string): Promise<UserAiProvider[]> {
  const list = await listAiProviders();
  const next = list.map((p) => ({ ...p, isDefault: p.id === id }));
  await setKvValue(AI_PROVIDERS_KEY, next);
  return next;
}

// --- Multi-Provider Storage Repository (metadata only; secrets never stored here) ---
export async function listStorageProviders(): Promise<UserStorageProvider[]> {
  const existing = await getKvValue<UserStorageProvider[] | null>(STORAGE_PROVIDERS_KEY, null);
  if (existing && Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  const seeded = createDefaultStorageProviders();
  await setKvValue(STORAGE_PROVIDERS_KEY, seeded);
  return seeded;
}

export async function saveStorageProvider(
  storage: UserStorageProvider
): Promise<UserStorageProvider[]> {
  const list = await listStorageProviders();
  const idx = list.findIndex((s) => s.id === storage.id);
  const now = new Date().toISOString();
  let next: UserStorageProvider[];
  if (idx >= 0) {
    next = list.map((s) => (s.id === storage.id ? { ...storage, updatedAt: now } : s));
  } else {
    next = [...list, { ...storage, createdAt: storage.createdAt || now, updatedAt: now }];
  }
  if (storage.isDefault) {
    next = next.map((s) => ({ ...s, isDefault: s.id === storage.id }));
  } else if (!next.some((s) => s.isDefault) && next.length > 0) {
    next[0] = { ...next[0], isDefault: true };
  }
  await setKvValue(STORAGE_PROVIDERS_KEY, next);
  return next;
}

export async function deleteStorageProvider(id: string): Promise<UserStorageProvider[]> {
  const list = await listStorageProviders();
  let next = list.filter((s) => s.id !== id);
  if (next.length === 0) {
    next = createDefaultStorageProviders();
  } else if (!next.some((s) => s.isDefault)) {
    next[0] = { ...next[0], isDefault: true };
  }
  await setKvValue(STORAGE_PROVIDERS_KEY, next);
  return next;
}

export async function setDefaultStorageProvider(id: string): Promise<UserStorageProvider[]> {
  const list = await listStorageProviders();
  const next = list.map((s) => ({ ...s, isDefault: s.id === id }));
  await setKvValue(STORAGE_PROVIDERS_KEY, next);
  return next;
}

// --- AI Prompt Presets Repository (persisted offline in IndexedDB kv) ---
const AI_PRESETS_KEY = 'ai_prompt_presets_v1';

function notifyPresetsChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('tm-ai-presets-changed'));
  }
}

export async function listAiPresets(): Promise<AiPromptPreset[]> {
  const existing = await getKvValue<AiPromptPreset[] | null>(AI_PRESETS_KEY, null);
  if (existing && Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  const seeded = [createHoaPhatStarterPreset(), ...createDefaultAiPresets()];
  await setKvValue(AI_PRESETS_KEY, seeded);
  return seeded;
}

export async function saveAiPreset(preset: AiPromptPreset): Promise<AiPromptPreset[]> {
  const list = await listAiPresets();
  const now = new Date().toISOString();
  const idx = list.findIndex((p) => p.id === preset.id);
  let next: AiPromptPreset[];
  if (idx >= 0) {
    next = list.map((p) => (p.id === preset.id ? { ...preset, updatedAt: now } : p));
  } else {
    if (list.length >= PRESET_MAX_COUNT) {
      throw new Error(`Đã đạt giới hạn tối đa ${PRESET_MAX_COUNT} preset.`);
    }
    next = [{ ...preset, updatedAt: now }, ...list];
  }
  await setKvValue(AI_PRESETS_KEY, next);
  notifyPresetsChanged();
  return next;
}

export async function bulkSaveAiPresets(presets: AiPromptPreset[]): Promise<AiPromptPreset[]> {
  const clipped = presets.slice(0, PRESET_MAX_COUNT);
  await setKvValue(AI_PRESETS_KEY, clipped);
  notifyPresetsChanged();
  return clipped;
}

export async function deleteAiPreset(id: string): Promise<AiPromptPreset[]> {
  const list = await listAiPresets();
  const next = list.filter((p) => p.id !== id);
  await setKvValue(AI_PRESETS_KEY, next);
  notifyPresetsChanged();
  return next;
}

export async function resetAiPresetsToDefault(): Promise<AiPromptPreset[]> {
  const seeded = [createHoaPhatStarterPreset(), ...createDefaultAiPresets()];
  await setKvValue(AI_PRESETS_KEY, seeded);
  notifyPresetsChanged();
  return seeded;
}

// --- Word (.docx) & Excel (.xlsx) Templates Repository (persisted offline in IndexedDB kv) ---
const DOC_TEMPLATES_KEY = 'doc_templates_v1';
const DOC_TEMPLATES_SEEDED_KEY = 'doc_templates_seeded_v1';

export async function listDocumentTemplates(): Promise<DocumentTemplateRecord[]> {
  const existing = await getKvValue<DocumentTemplateRecord[] | null>(DOC_TEMPLATES_KEY, null);
  if (existing && Array.isArray(existing)) {
    return existing;
  }
  const alreadySeeded = await getKvValue<boolean>(DOC_TEMPLATES_SEEDED_KEY, false);
  if (alreadySeeded) {
    return [];
  }
  const seeded = await createStarterTemplates();
  await setKvValue(DOC_TEMPLATES_KEY, seeded);
  await setKvValue(DOC_TEMPLATES_SEEDED_KEY, true);
  return seeded;
}

export async function saveDocumentTemplate(
  template: DocumentTemplateRecord
): Promise<DocumentTemplateRecord[]> {
  const list = await listDocumentTemplates();
  const now = new Date().toISOString();
  const idx = list.findIndex((item) => item.id === template.id);
  let next: DocumentTemplateRecord[];
  if (idx >= 0) {
    next = list.map((item) =>
      item.id === template.id ? { ...template, updatedAt: now } : item
    );
  } else {
    next = [{ ...template, createdAt: template.createdAt || now, updatedAt: now }, ...list];
  }
  await setKvValue(DOC_TEMPLATES_KEY, next);
  await setKvValue(DOC_TEMPLATES_SEEDED_KEY, true);
  return next;
}

export async function bulkSaveDocumentTemplates(
  templates: DocumentTemplateRecord[]
): Promise<DocumentTemplateRecord[]> {
  await setKvValue(DOC_TEMPLATES_KEY, templates);
  await setKvValue(DOC_TEMPLATES_SEEDED_KEY, true);
  return templates;
}

export async function deleteDocumentTemplate(id: string): Promise<DocumentTemplateRecord[]> {
  const list = await listDocumentTemplates();
  const next = list.filter((item) => item.id !== id);
  await setKvValue(DOC_TEMPLATES_KEY, next);
  await setKvValue(DOC_TEMPLATES_SEEDED_KEY, true);
  return next;
}

export async function incrementTemplateUsage(id: string): Promise<DocumentTemplateRecord[]> {
  const list = await listDocumentTemplates();
  const now = new Date().toISOString();
  const next = list.map((item) =>
    item.id === id
      ? { ...item, usageCount: (item.usageCount || 0) + 1, updatedAt: now }
      : item
  );
  await setKvValue(DOC_TEMPLATES_KEY, next);
  return next;
}

export async function resetStarterDocumentTemplates(): Promise<DocumentTemplateRecord[]> {
  const existing = await listDocumentTemplates();
  const starters = await createStarterTemplates();
  const customOnly = existing.filter((item) => !item.isSystem);
  const merged = [...customOnly, ...starters];
  await setKvValue(DOC_TEMPLATES_KEY, merged);
  await setKvValue(DOC_TEMPLATES_SEEDED_KEY, true);
  return merged;
}


