'use client';

import pkg from '@/package.json';
import {
  IMPORTANT_BACKUP_SECTION_KEYS,
  collectBackupSnapshot,
  getLiveBackupCounts,
} from '@/lib/backup/backup-engine';
import { listDocs, listDocumentTemplates } from '@/lib/cache/offline-db';

export const AUTO_CLOUD_BACKUP_KEY = 'tm_doc_auto_cloud_backup_v1';

export type AutoBackupIntervalMinutes = 15 | 30 | 60;

export interface AutoCloudBackupConfig {
  enabled: boolean;
  intervalMinutes: AutoBackupIntervalMinutes;
  lastAutoAt: string | null;
  lastFingerprint: string | null;
  lastError: string | null;
}

export const DEFAULT_AUTO_CLOUD_BACKUP_CONFIG: AutoCloudBackupConfig = {
  enabled: false,
  intervalMinutes: 30,
  lastAutoAt: null,
  lastFingerprint: null,
  lastError: null,
};

export function readAutoCloudBackupConfig(): AutoCloudBackupConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_AUTO_CLOUD_BACKUP_CONFIG };
  try {
    const raw = window.localStorage.getItem(AUTO_CLOUD_BACKUP_KEY);
    if (!raw) return { ...DEFAULT_AUTO_CLOUD_BACKUP_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AutoCloudBackupConfig>;
    const interval: AutoBackupIntervalMinutes =
      parsed.intervalMinutes === 15 ||
      parsed.intervalMinutes === 30 ||
      parsed.intervalMinutes === 60
        ? parsed.intervalMinutes
        : 30;
    return {
      enabled: Boolean(parsed.enabled),
      intervalMinutes: interval,
      lastAutoAt: typeof parsed.lastAutoAt === 'string' ? parsed.lastAutoAt : null,
      lastFingerprint: typeof parsed.lastFingerprint === 'string' ? parsed.lastFingerprint : null,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
    };
  } catch {
    return { ...DEFAULT_AUTO_CLOUD_BACKUP_CONFIG };
  }
}

export function writeAutoCloudBackupConfig(next: AutoCloudBackupConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTO_CLOUD_BACKUP_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent('tm-auto-backup-config-changed', { detail: next }));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Computes a lightweight deterministic fingerprint of important local workspace data
 * so auto cloud backup only uploads when something actually changed.
 */
export async function computeWorkspaceBackupFingerprint(): Promise<string> {
  const [counts, docs, templates] = await Promise.all([
    getLiveBackupCounts(),
    listDocs().catch(() => []),
    listDocumentTemplates().catch(() => []),
  ]);

  const latestDocUpdated = docs.reduce(
    (max, d) => (d.updatedAt > max ? d.updatedAt : max),
    ''
  );
  const latestTplUpdated = templates.reduce(
    (max, t) => (t.updatedAt > max ? t.updatedAt : max),
    ''
  );

  return [
    `d:${counts.docs}:${latestDocUpdated}`,
    `t:${counts.templates}:${latestTplUpdated}`,
    `cl:${counts.contractLibrary ?? 0}`,
    `cc:${counts.contractCases ?? 0}`,
    `bp:${counts.biddingProjects ?? 0}`,
    `p:${counts.profiles}`,
    `a:${counts.aiPresets}`,
    `ap:${counts.aiProviders}`,
    `sp:${counts.storageProviders}`,
  ].join('|');
}

export interface AutoBackupRunResult {
  status: 'skipped-disabled' | 'skipped-interval' | 'skipped-unchanged' | 'uploaded' | 'error';
  message?: string;
  config: AutoCloudBackupConfig;
}

/**
 * Silently uploads a cloud snapshot of important workspace sections (NO local secrets)
 * if enabled, interval has elapsed (or force=true), and local data fingerprint changed.
 */
export async function runAutoCloudBackupIfNeeded(params: {
  getIdToken: () => Promise<string | null>;
  force?: boolean;
}): Promise<AutoBackupRunResult> {
  const cfg = readAutoCloudBackupConfig();
  if (!cfg.enabled && !params.force) {
    return { status: 'skipped-disabled', config: cfg };
  }

  if (!params.force && cfg.lastAutoAt) {
    const elapsedMs = Date.now() - new Date(cfg.lastAutoAt).getTime();
    if (Number.isFinite(elapsedMs) && elapsedMs < cfg.intervalMinutes * 60_000) {
      return { status: 'skipped-interval', config: cfg };
    }
  }

  try {
    const fingerprint = await computeWorkspaceBackupFingerprint();
    if (!params.force && cfg.lastFingerprint && cfg.lastFingerprint === fingerprint) {
      return { status: 'skipped-unchanged', config: cfg };
    }

    const token = await params.getIdToken();
    if (!token) {
      return { status: 'error', message: 'No auth token available', config: cfg };
    }

    const now = new Date();
    const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    // Cloud snapshots NEVER include localSecrets
    const archive = await collectBackupSnapshot({
      sections: IMPORTANT_BACKUP_SECTION_KEYS,
      label: `Tự động sao lưu ${stamp}`,
      note: 'Auto Cloud Backup (dữ liệu quan trọng)',
      includeLocalSecrets: false,
    });

    const res = await fetch('/api/v1/backups', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        label: archive.label,
        note: archive.note,
        appVersion: pkg.version,
        schemaVersion: archive.schemaVersion,
        scopeMode: archive.scopeMode,
        sections: archive.sections,
        counts: archive.counts,
        payload: archive.data,
      }),
    });

    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.ok) {
      const errMsg = json?.error?.message || `HTTP ${res.status}`;
      const nextCfg: AutoCloudBackupConfig = {
        ...cfg,
        lastError: errMsg,
      };
      writeAutoCloudBackupConfig(nextCfg);
      return { status: 'error', message: errMsg, config: nextCfg };
    }

    const nextCfg: AutoCloudBackupConfig = {
      ...cfg,
      lastAutoAt: now.toISOString(),
      lastFingerprint: fingerprint,
      lastError: null,
    };
    writeAutoCloudBackupConfig(nextCfg);
    return { status: 'uploaded', config: nextCfg };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Auto backup failed';
    const nextCfg: AutoCloudBackupConfig = {
      ...cfg,
      lastError: errMsg,
    };
    writeAutoCloudBackupConfig(nextCfg);
    return { status: 'error', message: errMsg, config: nextCfg };
  }
}
