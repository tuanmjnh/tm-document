'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  CloudUpload,
  Database,
  Download,
  FileJson,
  HardDrive,
  History,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import pkg from '@/package.json';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { getFirebaseConfigDiagnostics } from '@/lib/firebase/client';
import {
  ALL_BACKUP_SECTION_KEYS,
  BACKUP_SECTIONS,
  IMPORTANT_BACKUP_SECTION_KEYS,
  collectBackupSnapshot,
  exportBackupToFile,
  getLiveBackupCounts,
  parseAndValidateBackupJson,
  restoreBackupSnapshot,
  type BackupCounts,
  type BackupPayloadData,
  type BackupSectionKey,
  type TmBackupArchive,
} from '@/lib/backup/backup-engine';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import {
  DEFAULT_AUTO_CLOUD_BACKUP_CONFIG,
  readAutoCloudBackupConfig,
  runAutoCloudBackupIfNeeded,
  writeAutoCloudBackupConfig,
  type AutoBackupIntervalMinutes,
  type AutoCloudBackupConfig,
} from '@/lib/backup/auto-cloud-backup';

interface CloudBackupSummary {
  id: string;
  label: string;
  note: string;
  appVersion: string;
  schemaVersion: number;
  scopeMode: 'full' | 'selective';
  sections: BackupSectionKey[];
  counts: BackupCounts;
  sizeBytes: number;
  checksumSha256: string;
  createdAt: string;
}

interface BackupAccountViewProps {
  isOnline: boolean;
  onDataChanged: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDateTime(iso: string, isEn: boolean): string {
  try {
    return new Date(iso).toLocaleString(isEn ? 'en-US' : 'vi-VN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function defaultBackupLabel(isEn: boolean): string {
  const now = new Date();
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  return isEn ? `TM Document Backup ${stamp}` : `Sao lưu TM Document ${stamp}`;
}

export function BackupAccountView({
  isOnline,
  onDataChanged,
  onStatusMessage,
}: BackupAccountViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';
  const {
    user,
    account,
    mongoStatus,
    loading: authLoading,
    signingIn,
    authError,
    signInWithGoogle,
    signOut,
    refreshAccount,
    getIdToken,
    clearAuthError,
  } = useFirebaseAuth();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [counts, setCounts] = useState<BackupCounts>({
    docs: 0,
    templates: 0,
    profiles: 0,
    aiPresets: 0,
    aiProviders: 0,
    storageProviders: 0,
    pageOptions: 0,
    notifications: 0,
    jobs: 0,
    biddingProjects: 0,
  });
  const [selectedSections, setSelectedSections] = useState<BackupSectionKey[]>(
    ALL_BACKUP_SECTION_KEYS
  );
  const [backupLabel, setBackupLabel] = useState(() => defaultBackupLabel(false));
  const [backupNote, setBackupNote] = useState('');
  const [includeLocalSecrets, setIncludeLocalSecrets] = useState(false);

  const [exportingLocal, setExportingLocal] = useState(false);
  const [uploadingCloud, setUploadingCloud] = useState(false);

  const [cloudSnapshots, setCloudSnapshots] = useState<CloudBackupSummary[]>([]);
  const [loadingCloud, setLoadingCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [busySnapshotId, setBusySnapshotId] = useState<string | null>(null);

  // Restore modal state (shared by both Local .json and Cloud MongoDB snapshots)
  const [restoreArchive, setRestoreArchive] = useState<TmBackupArchive | null>(null);
  const [restoreSourceLabel, setRestoreSourceLabel] = useState('');
  const [restoreSections, setRestoreSections] = useState<BackupSectionKey[]>([]);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreSecrets, setRestoreSecrets] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<CloudBackupSummary | null>(null);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const [autoBackupCfg, setAutoBackupCfg] = useState<AutoCloudBackupConfig>(
    DEFAULT_AUTO_CLOUD_BACKUP_CONFIG
  );
  const [runningAutoNow, setRunningAutoNow] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      setAutoBackupCfg(readAutoCloudBackupConfig());
    });
    const onCfgChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<AutoCloudBackupConfig>).detail;
      if (detail) setAutoBackupCfg(detail);
    };
    window.addEventListener('tm-auto-backup-config-changed', onCfgChanged);
    return () => {
      active = false;
      window.removeEventListener('tm-auto-backup-config-changed', onCfgChanged);
    };
  }, []);

  const updateAutoBackupCfg = (patch: Partial<AutoCloudBackupConfig>) => {
    const next: AutoCloudBackupConfig = { ...autoBackupCfg, ...patch };
    setAutoBackupCfg(next);
    writeAutoCloudBackupConfig(next);
  };

  const handleRunAutoBackupNow = async () => {
    if (!user || !mongoStatus.mongoConnected || !isOnline) return;
    setRunningAutoNow(true);
    try {
      const res = await runAutoCloudBackupIfNeeded({ getIdToken, force: true });
      setAutoBackupCfg(res.config);
      if (res.status === 'uploaded') {
        toast.success(
          isEn ? 'Auto cloud backup completed.' : 'Đã chạy tự động sao lưu lên đám mây.'
        );
        await fetchCloudSnapshots();
        await refreshAccount();
      } else if (res.status === 'error') {
        toast.error(res.message || 'Tự động sao lưu thất bại.');
      }
    } finally {
      setRunningAutoNow(false);
    }
  };

  const refreshLiveCounts = useCallback(async () => {
    const next = await getLiveBackupCounts();
    setCounts(next);
  }, []);

  const fetchCloudSnapshots = useCallback(async () => {
    if (!user || !mongoStatus.mongoConnected || !isOnline) {
      setCloudSnapshots([]);
      setCloudError(null);
      return;
    }
    setLoadingCloud(true);
    setCloudError(null);
    try {
      let token = await getIdToken(false);
      if (!token) return;
      let res = await fetch('/api/v1/backups', {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (res.status === 401) {
        token = await getIdToken(true);
        if (token) {
          res = await fetch('/api/v1/backups', {
            headers: { Authorization: `Bearer ${token}` },
            cache: 'no-store',
          });
        }
      }
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        setCloudError(
          json?.error?.message ||
            (isEn ? 'Failed to load cloud backups.' : 'Không thể tải danh sách bản sao lưu đám mây.')
        );
        return;
      }
      setCloudSnapshots(Array.isArray(json.data) ? json.data : []);
    } catch {
      setCloudError(
        isEn
          ? 'Could not reach the backup API.'
          : 'Không thể kết nối máy chủ để tải danh sách sao lưu.'
      );
    } finally {
      setLoadingCloud(false);
    }
  }, [getIdToken, isEn, isOnline, mongoStatus.mongoConnected, user]);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => (active ? refreshLiveCounts() : undefined))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [refreshLiveCounts]);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(() => (active ? fetchCloudSnapshots() : undefined))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [fetchCloudSnapshots]);

  const activePresetMode = useMemo<'full' | 'important' | 'custom'>(() => {
    if (selectedSections.length === ALL_BACKUP_SECTION_KEYS.length) return 'full';
    if (
      selectedSections.length === IMPORTANT_BACKUP_SECTION_KEYS.length &&
      IMPORTANT_BACKUP_SECTION_KEYS.every((k) => selectedSections.includes(k))
    ) {
      return 'important';
    }
    return 'custom';
  }, [selectedSections]);

  const toggleSection = (key: BackupSectionKey) => {
    setSelectedSections((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleExportLocalFile = async () => {
    if (selectedSections.length === 0) {
      toast.error(
        isEn ? 'Select at least one data section.' : 'Hãy chọn ít nhất 1 phân mục dữ liệu để sao lưu.'
      );
      return;
    }
    setExportingLocal(true);
    try {
      const archive = await collectBackupSnapshot({
        sections: selectedSections,
        label: backupLabel.trim() || defaultBackupLabel(isEn),
        note: backupNote.trim(),
        includeLocalSecrets,
      });
      archive.appVersion = pkg.version;
      const filename = exportBackupToFile(archive);
      const msg = isEn
        ? `Exported local backup file: ${filename}`
        : `Đã xuất tệp sao lưu cục bộ: ${filename}`;
      toast.success(msg);
      onStatusMessage(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xuất tệp sao lưu.');
    } finally {
      setExportingLocal(false);
    }
  };

  const handleBackupToMongo = async () => {
    if (!user) {
      toast.error(
        isEn
          ? 'Sign in with Google first to save cloud backups.'
          : 'Vui lòng đăng nhập Google trước khi sao lưu lên đám mây.'
      );
      return;
    }
    if (!mongoStatus.mongoConnected) {
      toast.error(
        isEn
          ? 'Cloud sync service is not connected right now.'
          : 'Dịch vụ đồng bộ đám mây hiện chưa sẵn sàng.'
      );
      return;
    }
    if (selectedSections.length === 0) {
      toast.error(
        isEn ? 'Select at least one data section.' : 'Hãy chọn ít nhất 1 phân mục dữ liệu để sao lưu.'
      );
      return;
    }

    setUploadingCloud(true);
    try {
      // Cloud snapshots NEVER include localSecrets for security
      const archive = await collectBackupSnapshot({
        sections: selectedSections,
        label: backupLabel.trim() || defaultBackupLabel(isEn),
        note: backupNote.trim(),
        includeLocalSecrets: false,
      });

      const token = await getIdToken();
      if (!token) throw new Error('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.');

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
        throw new Error(
          json?.error?.message ||
            (isEn ? 'Failed to upload cloud backup.' : 'Không thể lưu bản sao lưu lên đám mây.')
        );
      }

      const msg = isEn
        ? `Saved cloud backup "${archive.label}".`
        : `Đã lưu bản sao lưu "${archive.label}" lên đám mây.`;
      toast.success(msg);
      onStatusMessage(msg);
      setBackupLabel(defaultBackupLabel(isEn));
      setBackupNote('');
      await Promise.all([fetchCloudSnapshots(), refreshAccount()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Sao lưu đám mây thất bại.');
    } finally {
      setUploadingCloud(false);
    }
  };

  const handleSelectLocalJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const raw = await file.text();
      const archive = parseAndValidateBackupJson(raw);
      setRestoreArchive(archive);
      setRestoreSourceLabel(file.name);
      setRestoreSections(archive.sections);
      setRestoreMode('merge');
      setRestoreSecrets(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc tệp sao lưu JSON.');
    }
  };

  const handleOpenCloudRestore = async (snap: CloudBackupSummary, downloadOnly = false) => {
    setBusySnapshotId(snap.id);
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Cần đăng nhập Google hợp lệ.');
      const res = await fetch(`/api/v1/backups/${snap.id}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok || !json.data) {
        throw new Error(
          json?.error?.message ||
            (isEn ? 'Failed to load backup snapshot.' : 'Không thể tải dữ liệu bản sao lưu.')
        );
      }

      const d = json.data;
      const archive: TmBackupArchive = {
        app: 'tm-document',
        schemaVersion: d.schemaVersion || 2,
        appVersion: d.appVersion || pkg.version,
        label: d.label || snap.label,
        note: d.note || '',
        scopeMode: d.scopeMode || snap.scopeMode,
        sections: Array.isArray(d.sections) ? d.sections : snap.sections,
        counts: d.counts || snap.counts,
        createdAt: d.createdAt || snap.createdAt,
        data: (d.payload || {}) as BackupPayloadData,
      };

      if (downloadOnly) {
        const filename = exportBackupToFile(archive);
        toast.success(
          isEn ? `Downloaded ${filename}` : `Đã tải bản sao lưu đám mây: ${filename}`
        );
      } else {
        setRestoreArchive(archive);
        setRestoreSourceLabel(`${isEn ? 'Cloud' : 'Đám mây'} · ${snap.label}`);
        setRestoreSections(archive.sections);
        setRestoreMode('merge');
        setRestoreSecrets(false);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tải bản sao lưu đám mây.');
    } finally {
      setBusySnapshotId(null);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restoreArchive || restoreSections.length === 0) return;
    setRestoring(true);
    try {
      const res = await restoreBackupSnapshot(
        restoreArchive,
        restoreSections,
        restoreMode,
        restoreSecrets
      );
      await onDataChanged();
      await refreshLiveCounts();
      const msg = isEn
        ? `Restored ${res.itemCount} items across ${res.restoredSections.length} sections.`
        : `Đã khôi phục ${res.itemCount} mục dữ liệu từ ${res.restoredSections.length} phân mục.`;
      toast.success(msg);
      onStatusMessage(msg);
      setRestoreArchive(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Khôi phục dữ liệu thất bại.');
    } finally {
      setRestoring(false);
    }
  };

  const handleConfirmDeleteCloudSnapshot = async () => {
    if (!deleteTarget) return;
    try {
      const token = await getIdToken();
      if (!token) throw new Error('Cần đăng nhập Google hợp lệ.');
      const res = await fetch(`/api/v1/backups/${deleteTarget.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.ok) {
        throw new Error(json?.error?.message || 'Không thể xóa bản sao lưu.');
      }
      toast.success(
        isEn
          ? `Deleted snapshot "${deleteTarget.label}".`
          : `Đã xóa bản sao lưu "${deleteTarget.label}".`
      );
      setDeleteTarget(null);
      await Promise.all([fetchCloudSnapshots(), refreshAccount()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Xóa bản sao lưu thất bại.');
    }
  };

  const totalLocalItems = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const canCloudBackup = Boolean(user && mongoStatus.mongoConnected && isOnline);

  return (
    <div className="space-y-4">
      {/* 1. GOOGLE ACCOUNT (FIREBASE AUTH) & MONGODB STATUS */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Google Account Card */}
        <div className="glass-surface rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                    {isEn ? 'Google Account' : 'Tài khoản Google'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Optional sign-in for cloud sync and backup across devices. App still runs 100% locally without login.'
                      : 'Đăng nhập tùy chọn để đồng bộ và sao lưu đám mây giữa các thiết bị. Không đăng nhập vẫn dùng đầy đủ cục bộ.'}
                  </p>
                </div>
              </div>
              <span
                className={`rounded-md border px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 ${
                  user
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'border-slate-300/70 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400'
                }`}
              >
                {authLoading
                  ? isEn
                    ? 'Checking...'
                    : 'Đang kiểm tra...'
                  : user
                  ? isEn
                    ? 'Signed in'
                    : 'Đã đăng nhập'
                  : isEn
                  ? 'Guest (Local)'
                  : 'Khách (Cục bộ)'}
              </span>
            </div>

            {!getFirebaseConfigDiagnostics().configured && !user && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] leading-relaxed text-amber-800 dark:text-amber-200">
                {isEn
                  ? `Google Sign-In requires Firebase client env vars (${getFirebaseConfigDiagnostics().missingVars.join(', ')}). Configure them in .env / hosting settings and add your domain to Firebase Authorized Domains.`
                  : `Đăng nhập Google đang thiếu cấu hình Firebase (${getFirebaseConfigDiagnostics().missingVars.join(', ')}). Hãy khai báo trong .env / biến môi trường deploy và thêm tên miền vào Firebase Authorized Domains.`}
              </div>
            )}

            {authError && (
              <div className="flex items-start justify-between gap-2 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                <span className="flex items-start gap-1.5">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  <span>{authError}</span>
                </span>
                <button
                  type="button"
                  onClick={clearAuthError}
                  className="text-[11px] underline shrink-0"
                >
                  {isEn ? 'Dismiss' : 'Ẩn'}
                </button>
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-3 rounded-lg bg-slate-100/80 dark:bg-slate-900/60 p-3">
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || user.email || 'Google user'}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-md object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="flex h-10 w-10 items-center justify-center rounded-md bg-blue-600/15 text-blue-700 dark:text-blue-300 text-sm font-medium shrink-0">
                    {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {user.displayName || account?.displayName || 'Google User'}
                    </p>
                    {account?.role && (
                      <span className="rounded border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-mono-tabular text-blue-700 dark:text-blue-300">
                        {account.role}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
                    {user.email}
                  </p>
                  <p className="text-[10px] font-mono-tabular text-slate-400 dark:text-slate-500 truncate">
                    Project: {mongoStatus.firebaseProjectId} · Tag: tm-document
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-lg bg-slate-100/70 dark:bg-slate-900/50 px-3 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 space-y-2">
                <p className="font-medium text-slate-800 dark:text-slate-200">
                  {t.auth.benefitsTitle}
                </p>
                <ul className="space-y-1.5">
                  {[
                    t.auth.benefitCloudBackup,
                    t.auth.benefitMultiDevice,
                    t.auth.benefitSelectiveRestore,
                    t.auth.benefitLocalSecrets,
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-start gap-1.5 leading-relaxed">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                      <span>{benefit}</span>
                    </li>
                  ))}
                </ul>
                {mongoStatus.firebaseProjectId && (
                  <p className="font-mono-tabular text-[10px] text-slate-400 dark:text-slate-500 truncate pt-1 border-t border-slate-200/70 dark:border-white/[0.06]">
                    Firebase Project: {mongoStatus.firebaseProjectId}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/70 dark:border-white/[0.06] pt-3">
            {user ? (
              <>
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    refreshAccount();
                    fetchCloudSnapshots();
                  }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Sync Profile' : 'Đồng bộ tài khoản'}</span>
                </CompactButton>
                <CompactButton
                  type="button"
                  variant="danger"
                  size="sm"
                  onClick={() => setSignOutConfirmOpen(true)}
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Sign Out' : 'Đăng xuất'}</span>
                </CompactButton>
              </>
            ) : (
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={signingIn || !isOnline}
                onClick={async () => {
                  const ok = await signInWithGoogle();
                  if (ok) {
                    toast.success(
                      isEn ? 'Signed in with Google.' : 'Đăng nhập Google thành công.'
                    );
                  }
                }}
              >
                {signingIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Sign in with Google' : 'Đăng nhập bằng Google'}</span>
              </CompactButton>
            )}
          </div>
        </div>

        {/* MongoDB (@tuanmjnh/tm-mongo + mongoose) Status Card */}
        <div className="glass-surface rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div className="flex h-8 w-8 items-center justify-center rounded-md border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <Database className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                    {isEn ? 'Cloud Sync & Backup' : 'Đồng bộ & Sao lưu đám mây'}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Stores versioned cloud snapshots tied to your Google account so you can restore anytime.'
                      : 'Lưu trữ các mốc sao lưu đám mây theo tài khoản Google để dễ dàng khôi phục trên nhiều thiết bị.'}
                  </p>
                </div>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] whitespace-nowrap shrink-0 ${
                  mongoStatus.mongoConnected
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : mongoStatus.mongoConfigured
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-slate-300/70 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400'
                }`}
              >
                {mongoStatus.mongoConnected ? (
                  <>
                    <Cloud className="h-3 w-3" />
                    <span>{isEn ? 'Connected' : 'Đã kết nối'}</span>
                  </>
                ) : mongoStatus.mongoConfigured ? (
                  <>
                    <CloudOff className="h-3 w-3" />
                    <span>{isEn ? 'Unreachable' : 'Mất kết nối'}</span>
                  </>
                ) : (
                  <>
                    <CloudOff className="h-3 w-3" />
                    <span>{isEn ? 'Local only' : 'Chế độ cục bộ'}</span>
                  </>
                )}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 rounded-lg bg-slate-100/70 dark:bg-slate-900/50 p-3 text-xs">
              <div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Sync Mode' : 'Chế độ lưu'}
                </p>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100 truncate">
                  {mongoStatus.mongoConnected
                    ? isEn
                      ? 'Cloud + Local'
                      : 'Đám mây + Máy'
                    : isEn
                    ? 'Local device'
                    : 'Trên thiết bị'}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Cloud Snapshots' : 'Bản sao lưu đám mây'}
                </p>
                <p className="mt-0.5 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {mongoStatus.backupCount}
                </p>
              </div>
              <div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Local Items' : 'Mục cục bộ'}
                </p>
                <p className="mt-0.5 font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {totalLocalItems}
                </p>
              </div>
            </div>

            {!mongoStatus.mongoConfigured && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                <p>
                  {isEn
                    ? 'Cloud sync storage is not enabled on this server yet.'
                    : 'Dịch vụ lưu trữ đám mây chưa được kích hoạt trên máy chủ này.'}
                </p>
                <p className="text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Local .json backup & restore below always works offline on your device.'
                    : 'Tính năng sao lưu / khôi phục bằng tệp .json cục bộ bên dưới luôn hoạt động ngoại tuyến trên thiết bị.'}
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-white/[0.06] pt-3">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>
                {isEn
                  ? 'API keys are never uploaded to the cloud'
                  : 'API key & khóa lưu trữ không bao giờ tải lên đám mây'}
              </span>
            </span>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                refreshAccount();
                refreshLiveCounts();
                fetchCloudSnapshots();
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isEn ? 'Refresh' : 'Kiểm tra lại'}</span>
            </CompactButton>
          </div>
        </div>
      </div>

      {/* 1.5 SMART AUTO CLOUD BACKUP */}
      <div className="glass-surface rounded-xl p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
            <Clock className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn
                ? 'Smart Auto Cloud Backup'
                : 'Tự động sao lưu đám mây thông minh'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Silently saves important workspace data (Docs, Templates, Profiles, Presets) when online & signed in — only when changes are detected.'
                : 'Tự động sao lưu ngầm các mục quan trọng (Văn bản, Mẫu Word/Excel, Quy chuẩn, Presets) khi trực tuyến & đã đăng nhập — chỉ tải lên khi có thay đổi mới.'}
            </p>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
              <span>
                {isEn ? 'Last auto backup:' : 'Lần tự sao lưu gần nhất:'}{' '}
                {autoBackupCfg.lastAutoAt
                  ? formatDateTime(autoBackupCfg.lastAutoAt, isEn)
                  : isEn
                  ? 'Never'
                  : 'Chưa chạy'}
              </span>
              {autoBackupCfg.lastError && (
                <span className="text-rose-600 dark:text-rose-400">
                  {autoBackupCfg.lastError}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={autoBackupCfg.enabled}
              disabled={!user || !mongoStatus.mongoConnected}
              onChange={(e) => updateAutoBackupCfg({ enabled: e.target.checked, lastError: null })}
              className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
            />
            <span>{autoBackupCfg.enabled ? (isEn ? 'Enabled' : 'Đang bật') : isEn ? 'Off' : 'Đang tắt'}</span>
          </label>

          <div className="w-28">
            <AppSelect
              value={String(autoBackupCfg.intervalMinutes)}
              onValueChange={(val) =>
                updateAutoBackupCfg({
                  intervalMinutes: Number(val) as AutoBackupIntervalMinutes,
                })
              }
              aria-label={isEn ? 'Auto backup interval' : 'Chu kỳ tự sao lưu'}
            >
              <option value="15">{isEn ? 'Every 15m' : 'Mỗi 15 phút'}</option>
              <option value="30">{isEn ? 'Every 30m' : 'Mỗi 30 phút'}</option>
              <option value="60">{isEn ? 'Every 60m' : 'Mỗi 60 phút'}</option>
            </AppSelect>
          </div>

          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            disabled={!user || !mongoStatus.mongoConnected || !isOnline || runningAutoNow}
            onClick={() => void handleRunAutoBackupNow()}
          >
            {runningAutoNow ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <CloudUpload className="h-3.5 w-3.5" />
            )}
            <span>{isEn ? 'Run now' : 'Chạy ngay'}</span>
          </CompactButton>
        </div>
      </div>

      {/* 2. CREATE BACKUP (FULL OR SELECTIVE) */}
      <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200/70 dark:border-white/[0.06] pb-3.5">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-8 w-8 items-center justify-center rounded-md border border-blue-500/25 bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
              <Archive className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                {isEn
                  ? 'Backup Workspace Data (Full or Selective)'
                  : 'Sao lưu dữ liệu ứng dụng (Toàn bộ hoặc Tùy chọn từng phần)'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Choose all modules or pick specific sections to export as a portable .json file or save as a cloud backup.'
                  : 'Chọn sao lưu toàn bộ hoặc tick riêng các phân mục quan trọng để tải tệp .json về máy hoặc lưu lên đám mây.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setSelectedSections(ALL_BACKUP_SECTION_KEYS)}
              className={`${
                activePresetMode === 'full' ? 'btn-glass-primary' : 'btn-glass'
              } h-7 px-2.5 text-xs`}
            >
              {isEn
                ? `Full (${ALL_BACKUP_SECTION_KEYS.length})`
                : `Toàn bộ (${ALL_BACKUP_SECTION_KEYS.length})`}
            </button>
            <button
              type="button"
              onClick={() => setSelectedSections(IMPORTANT_BACKUP_SECTION_KEYS)}
              className={`${
                activePresetMode === 'important' ? 'btn-glass-primary' : 'btn-glass'
              } h-7 px-2.5 text-xs`}
            >
              {isEn
                ? `Important (${IMPORTANT_BACKUP_SECTION_KEYS.length})`
                : `Quan trọng (${IMPORTANT_BACKUP_SECTION_KEYS.length})`}
            </button>
            <button
              type="button"
              onClick={() => setSelectedSections([])}
              className="btn-glass-ghost h-7 px-2.5 text-xs"
            >
              {isEn ? 'Clear' : 'Bỏ chọn'}
            </button>
          </div>
        </div>

        {/* 8 Selectable Backup Sections */}
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
          {BACKUP_SECTIONS.map((sec) => {
            const checked = selectedSections.includes(sec.key);
            const itemCount = counts[sec.key] ?? 0;
            return (
              <label
                key={sec.key}
                className={`flex items-start gap-2.5 rounded-lg border p-3 cursor-pointer transition-colors ${
                  checked
                    ? 'border-blue-500/40 bg-blue-500/5 dark:bg-blue-500/10'
                    : 'border-slate-200/80 dark:border-white/[0.06] bg-white/40 dark:bg-slate-900/30 hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleSection(sec.key)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {isEn ? sec.labelEn : sec.label}
                    </span>
                    <span className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 font-mono-tabular text-[10px] text-slate-700 dark:text-slate-300 shrink-0">
                      {itemCount}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                    {isEn ? sec.descriptionEn : sec.description}
                  </p>
                  {sec.important && (
                    <span className="inline-block rounded border border-emerald-500/25 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                      {isEn ? 'Important' : 'Quan trọng'}
                    </span>
                  )}
                </div>
              </label>
            );
          })}
        </div>

        {/* Backup Metadata & Local-only Secrets toggle */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <TextInput
            label={isEn ? 'Backup Name' : 'Tên bản sao lưu'}
            value={backupLabel}
            maxLength={120}
            onChange={(e) => setBackupLabel(e.target.value)}
            placeholder={defaultBackupLabel(isEn)}
          />
          <TextInput
            label={isEn ? 'Note (optional)' : 'Ghi chú (tùy chọn)'}
            value={backupNote}
            maxLength={240}
            onChange={(e) => setBackupNote(e.target.value)}
            placeholder={
              isEn
                ? 'e.g. Before upgrading templates or moving device'
                : 'VD: Trước khi đổi máy hoặc cập nhật bộ quy chuẩn'
            }
          />
        </div>

        <label className="flex items-start gap-2.5 rounded-lg border border-slate-200/80 dark:border-white/[0.06] bg-slate-100/60 dark:bg-slate-900/40 px-3 py-2.5 text-xs cursor-pointer">
          <input
            type="checkbox"
            checked={includeLocalSecrets}
            onChange={(e) => setIncludeLocalSecrets(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600 shrink-0"
          />
          <div className="space-y-0.5">
            <span className="flex items-center gap-1.5 text-slate-800 dark:text-slate-200 font-medium">
              <KeyRound className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                {isEn
                  ? 'Include local AI API keys & storage credentials (Local .json file ONLY)'
                  : 'Kèm khóa AI API key & khóa kho lưu trữ cục bộ (CHỈ áp dụng khi tải tệp .json về máy)'}
              </span>
            </span>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Keep the downloaded .json file private if enabled. Secrets are automatically stripped when uploading to the cloud.'
                : 'Nếu bật, hãy bảo mật tệp .json tải về. Khi sao lưu lên đám mây, hệ thống luôn tự động loại bỏ các khóa bí mật này.'}
            </p>
          </div>
        </label>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5">
          <span className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular">
            {isEn
              ? `Selected: ${selectedSections.length}/${ALL_BACKUP_SECTION_KEYS.length} sections`
              : `Đang chọn: ${selectedSections.length}/${ALL_BACKUP_SECTION_KEYS.length} phân mục`}
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={exportingLocal || selectedSections.length === 0}
              onClick={handleExportLocalFile}
            >
              {exportingLocal ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Download .json Backup' : 'Tải tệp sao lưu (.json)'}</span>
            </CompactButton>

            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={!canCloudBackup || uploadingCloud || selectedSections.length === 0}
              onClick={handleBackupToMongo}
              title={
                !user
                  ? isEn
                    ? 'Sign in with Google first'
                    : 'Đăng nhập Google trước'
                  : !mongoStatus.mongoConnected
                  ? isEn
                    ? 'Cloud sync is not available yet'
                    : 'Dịch vụ đồng bộ đám mây hiện chưa sẵn sàng'
                  : undefined
              }
            >
              {uploadingCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CloudUpload className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Save Cloud Backup' : 'Sao lưu lên đám mây'}</span>
            </CompactButton>
          </div>
        </div>
      </div>

      {/* 3. RESTORE FROM LOCAL .JSON FILE */}
      <div className="glass-surface rounded-xl p-4 sm:p-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300/70 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 shrink-0">
            <FileJson className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn ? 'Restore from Local Backup File (.json)' : 'Khôi phục từ tệp sao lưu cục bộ (.json)'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Inspect archive contents first, choose specific sections to restore, and select Merge or Replace.'
                : 'Xem trước dữ liệu bên trong tệp, chọn khôi phục từng phân mục và chọn chế độ Gộp thêm hoặc Thay thế.'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleSelectLocalJsonFile}
            className="hidden"
          />
          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isEn ? 'Choose .json File' : 'Chọn tệp .json để khôi phục'}</span>
          </CompactButton>
        </div>
      </div>

      {/* 4. MONGODB CLOUD SNAPSHOTS HISTORY */}
      <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.06] pb-3">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn ? 'Cloud Backup History' : 'Danh sách bản sao lưu đám mây'}
            </h2>
            <span className="rounded bg-slate-200/70 dark:bg-slate-800 px-1.5 py-0.5 font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300">
              {cloudSnapshots.length}
            </span>
          </div>

          {user && mongoStatus.mongoConnected && (
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={loadingCloud}
              onClick={fetchCloudSnapshots}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
              <span>{isEn ? 'Reload' : 'Tải lại'}</span>
            </CompactButton>
          )}
        </div>

        {!user ? (
          <div className="rounded-lg border border-dashed border-slate-300/80 dark:border-slate-700 p-6 text-center space-y-2">
            <HardDrive className="h-5 w-5 mx-auto text-slate-400" />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isEn
                ? 'Sign in with Google above to view and restore your cloud backups across devices.'
                : 'Đăng nhập Google ở khung phía trên để xem, đồng bộ và khôi phục các bản sao lưu đám mây giữa nhiều thiết bị.'}
            </p>
          </div>
        ) : !mongoStatus.mongoConnected ? (
          <div className="rounded-lg border border-dashed border-amber-500/30 p-6 text-center space-y-1.5">
            <CloudOff className="h-5 w-5 mx-auto text-amber-500" />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isEn
                ? 'Cloud sync storage is not active on this server yet.'
                : 'Dịch vụ đồng bộ đám mây hiện chưa được kích hoạt trên máy chủ này.'}
            </p>
          </div>
        ) : cloudError ? (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-700 dark:text-red-300">
            {cloudError}
          </div>
        ) : loadingCloud ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>{isEn ? 'Loading snapshots...' : 'Đang tải danh sách sao lưu...'}</span>
          </div>
        ) : cloudSnapshots.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300/80 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'No cloud backups yet. Click "Save Cloud Backup" above to create your first snapshot.'
              : 'Chưa có bản sao lưu đám mây nào. Nhấn "Sao lưu lên đám mây" phía trên để tạo bản đầu tiên.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06]">
            {cloudSnapshots.map((snap) => {
              const isBusy = busySnapshotId === snap.id;
              const snapTotal = Object.values(snap.counts || {}).reduce((s, n) => s + (n || 0), 0);
              return (
                <div
                  key={snap.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {snap.label}
                      </h3>
                      <span className="rounded border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                        {snap.scopeMode === 'full'
                          ? isEn
                            ? 'Full'
                            : 'Toàn bộ'
                          : isEn
                          ? `Selective (${snap.sections.length})`
                          : `Tùy chọn (${snap.sections.length})`}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                        {formatBytes(snap.sizeBytes)} · {snapTotal}{' '}
                        {isEn ? 'items' : 'mục'}
                      </span>
                    </div>

                    {snap.note && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                        {snap.note}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono-tabular">
                        {formatDateTime(snap.createdAt, isEn)}
                      </span>
                      <span className="font-mono-tabular">
                        SHA-256: {snap.checksumSha256.slice(0, 10)}
                      </span>
                      <span className="truncate">
                        {snap.sections
                          .map((k) => {
                            const desc = BACKUP_SECTIONS.find((b) => b.key === k);
                            return desc ? (isEn ? desc.labelEn : desc.label) : k;
                          })
                          .join(', ')}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenCloudRestore(snap, false)}
                      className="btn-glass-primary h-7 px-2.5 text-xs disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      <span>{isEn ? 'Restore' : 'Khôi phục'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleOpenCloudRestore(snap, true)}
                      className="btn-glass h-7 px-2.5 text-xs disabled:opacity-50"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>.json</span>
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setDeleteTarget(snap)}
                      className="btn-glass-danger h-7 px-2.5 text-xs disabled:opacity-50"
                      aria-label={isEn ? 'Delete snapshot' : 'Xóa bản sao lưu'}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* MODAL: RESTORE PREVIEW & SELECTIVE IMPORT */}
      <Modal
        open={Boolean(restoreArchive)}
        onClose={() => !restoring && setRestoreArchive(null)}
        title={isEn ? 'Restore Backup Snapshot' : 'Khôi phục bản sao lưu'}
        subtitle={restoreSourceLabel}
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex items-center justify-end gap-2">
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={restoring}
              onClick={() => setRestoreArchive(null)}
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={restoring || restoreSections.length === 0}
              onClick={handleConfirmRestore}
            >
              {restoring ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              <span>
                {restoring
                  ? isEn
                    ? 'Restoring...'
                    : 'Đang khôi phục...'
                  : isEn
                  ? 'Confirm Restore'
                  : 'Xác nhận khôi phục'}
              </span>
            </CompactButton>
          </div>
        }
      >
        {restoreArchive && (
          <div className="space-y-4 text-xs">
            <div className="rounded-lg bg-slate-100/80 dark:bg-slate-900/60 p-3 space-y-1">
              <p className="font-medium text-slate-900 dark:text-slate-100">
                {restoreArchive.label}
              </p>
              {restoreArchive.note && (
                <p className="text-slate-600 dark:text-slate-300">{restoreArchive.note}</p>
              )}
              <p className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                {formatDateTime(restoreArchive.createdAt, isEn)} · Schema v
                {restoreArchive.schemaVersion}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {isEn ? 'Sections to restore' : 'Chọn phân mục cần khôi phục'}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setRestoreSections(
                      restoreSections.length === restoreArchive.sections.length
                        ? []
                        : restoreArchive.sections
                    )
                  }
                  className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline"
                >
                  {restoreSections.length === restoreArchive.sections.length
                    ? isEn
                      ? 'Unselect all'
                      : 'Bỏ chọn tất cả'
                    : isEn
                    ? 'Select all'
                    : 'Chọn tất cả'}
                </button>
              </div>

              <div className="space-y-1.5">
                {restoreArchive.sections.map((key) => {
                  const sec = BACKUP_SECTIONS.find((s) => s.key === key);
                  const checked = restoreSections.includes(key);
                  return (
                    <label
                      key={key}
                      className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.06] px-3 py-2 cursor-pointer hover:bg-slate-100/50 dark:hover:bg-slate-800/40"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setRestoreSections((prev) =>
                              prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                            )
                          }
                          className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 shrink-0"
                        />
                        <span className="text-slate-800 dark:text-slate-200 truncate">
                          {sec ? (isEn ? sec.labelEn : sec.label) : key}
                        </span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                        {restoreArchive.counts[key] ?? 0} {isEn ? 'items' : 'mục'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block font-medium text-slate-800 dark:text-slate-200">
                {isEn ? 'Restore Strategy' : 'Chế độ khôi phục'}
              </label>
              <AppSelect
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
              >
                <option value="merge">
                  {isEn
                    ? 'Merge — Keep existing data, add/update items from backup'
                    : 'Gộp thêm (Merge) — Giữ dữ liệu hiện có, bổ sung/cập nhật từ bản sao lưu'}
                </option>
                <option value="replace">
                  {isEn
                    ? 'Replace — Overwrite selected sections completely'
                    : 'Thay thế (Replace) — Ghi đè toàn bộ dữ liệu trong các phân mục đã chọn'}
                </option>
              </AppSelect>
            </div>

            {restoreArchive.data.localSecrets && (
              <label className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreSecrets}
                  onChange={(e) => setRestoreSecrets(e.target.checked)}
                  className="mt-0.5 h-3.5 w-3.5 rounded border-amber-400 text-amber-600 shrink-0"
                />
                <span className="text-[11px] text-amber-800 dark:text-amber-200">
                  {isEn
                    ? 'Also restore local AI API keys & storage credentials included in this .json file.'
                    : 'Khôi phục kèm các khóa AI API key & khóa kho lưu trữ có trong tệp .json này.'}
                </span>
              </label>
            )}
          </div>
        )}
      </Modal>

      {/* CONFIRM: DELETE CLOUD SNAPSHOT */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        title={isEn ? 'Delete Cloud Backup' : 'Xóa bản sao lưu đám mây'}
        subtitle={deleteTarget?.label}
        description={
          isEn
            ? 'This permanently removes the backup from the cloud. Your local data on this device will not be affected.'
            : 'Bản sao lưu này sẽ bị xóa vĩnh viễn khỏi đám mây. Dữ liệu hiện tại trên thiết bị của bạn không bị ảnh hưởng.'
        }
        confirmLabel={isEn ? 'Delete Snapshot' : 'Xóa bản sao lưu'}
        onConfirm={handleConfirmDeleteCloudSnapshot}
      />

      {/* CONFIRM: SIGN OUT GOOGLE */}
      <ConfirmModal
        open={signOutConfirmOpen}
        onClose={() => setSignOutConfirmOpen(false)}
        variant="warning"
        title={isEn ? 'Sign Out Google Account' : 'Đăng xuất tài khoản Google'}
        subtitle={user?.email || undefined}
        description={
          isEn
            ? 'You will return to local-only mode. All data saved locally on this device stays intact.'
            : 'Ứng dụng sẽ quay về chế độ cục bộ. Toàn bộ tài liệu và cấu hình lưu cục bộ trên thiết bị này vẫn được giữ nguyên.'
        }
        confirmLabel={isEn ? 'Sign Out' : 'Đăng xuất'}
        onConfirm={async () => {
          await signOut();
          setSignOutConfirmOpen(false);
          toast.success(isEn ? 'Signed out.' : 'Đã đăng xuất tài khoản Google.');
        }}
      />
    </div>
  );
}
