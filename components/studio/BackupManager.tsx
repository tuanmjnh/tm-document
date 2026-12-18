'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  FileJson,
  HardDrive,
  KeyRound,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  ALL_BACKUP_SECTION_KEYS,
  BACKUP_SECTIONS,
  IMPORTANT_BACKUP_SECTION_KEYS,
  collectBackupSnapshot,
  decryptBackupArchive,
  encryptBackupArchive,
  exportBackupToFile,
  getLiveBackupCounts,
  isEncryptedBackupJson,
  parseAndValidateBackupJson,
  restoreBackupSnapshot,
  verifyArchiveIntegrity,
  type BackupCounts,
  type BackupSectionKey,
  type TmBackupArchive,
} from '@/lib/backup/backup-engine';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface BackupManagerProps {
  onDataChanged: () => Promise<void>;
  onStatusMessage?: (msg: string) => void;
}

const EMPTY_COUNTS: BackupCounts = {
  docs: 0,
  templates: 0,
  vnJsonTemplates: 0,
  autoSaveDrafts: 0,
  profiles: 0,
  aiPresets: 0,
  aiProviders: 0,
  storageProviders: 0,
  pageOptions: 0,
  notifications: 0,
  jobs: 0,
  biddingProjects: 0,
};

export function BackupManager({ onDataChanged, onStatusMessage }: BackupManagerProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [counts, setCounts] = useState<BackupCounts>(EMPTY_COUNTS);
  const [loadingCounts, setLoadingCounts] = useState(false);

  // Export configuration
  const [selectedSections, setSelectedSections] = useState<BackupSectionKey[]>(
    ALL_BACKUP_SECTION_KEYS
  );
  const [exportLabel, setExportLabel] = useState('');
  const [encryptEnabled, setEncryptEnabled] = useState(false);
  const [exportPassphrase, setExportPassphrase] = useState('');
  const [includeLocalSecrets, setIncludeLocalSecrets] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Import & Decrypt state
  const [pendingEncryptedRaw, setPendingEncryptedRaw] = useState<string | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const [decryptPassphrase, setDecryptPassphrase] = useState('');
  const [decryptError, setDecryptError] = useState<string | null>(null);
  const [decrypting, setDecrypting] = useState(false);

  // Restore confirmation state
  const [restoreArchive, setRestoreArchive] = useState<TmBackupArchive | null>(null);
  const [integrityStatus, setIntegrityStatus] = useState<'verified' | 'mismatch' | 'unsigned'>(
    'unsigned'
  );
  const [restoreSections, setRestoreSections] = useState<BackupSectionKey[]>([]);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [restoreSecrets, setRestoreSecrets] = useState(false);
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [dragOver, setDragOver] = useState(false);

  const refreshCounts = useCallback(async () => {
    setLoadingCounts(true);
    try {
      const live = await getLiveBackupCounts();
      setCounts(live);
    } finally {
      setLoadingCounts(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void refreshCounts();
    });
    return () => {
      active = false;
    };
  }, [refreshCounts]);

  const toggleSection = (key: BackupSectionKey) => {
    setSelectedSections((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleExportSecureJson = async () => {
    if (selectedSections.length === 0) {
      toast.error(
        isEn ? 'Select at least one data section to export.' : 'Vui lòng chọn ít nhất một phân mục dữ liệu.'
      );
      return;
    }
    if (encryptEnabled && exportPassphrase.trim().length < 6) {
      toast.error(
        isEn
          ? 'Encryption passphrase must be at least 6 characters.'
          : 'Mật khẩu mã hóa AES-256 phải dài tối thiểu 6 ký tự.'
      );
      return;
    }
    setExporting(true);
    try {
      const archive = await collectBackupSnapshot({
        sections: selectedSections,
        label: exportLabel.trim() || (isEn ? 'Offline Secure Backup' : 'Sao lưu ngoại tuyến bảo mật'),
        includeLocalSecrets,
      });

      const filename = encryptEnabled
        ? exportBackupToFile(await encryptBackupArchive(archive, exportPassphrase))
        : exportBackupToFile(archive);

      setExportPassphrase('');
      const msg = encryptEnabled
        ? isEn
          ? `Exported AES-256 encrypted backup "${filename}".`
          : `Đã xuất tệp sao lưu mã hóa AES-256: "${filename}".`
        : isEn
        ? `Exported SHA-256 verified backup "${filename}".`
        : `Đã xuất tệp sao lưu JSON có kiểm định SHA-256: "${filename}".`;
      toast.success(msg);
      onStatusMessage?.(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể xuất tệp sao lưu.');
    } finally {
      setExporting(false);
    }
  };

  const prepareRestoreModal = async (archive: TmBackupArchive, fileName: string) => {
    const status = await verifyArchiveIntegrity(archive);
    setIntegrityStatus(status);
    setPendingFileName(fileName);
    setRestoreArchive(archive);
    setRestoreSections(archive.sections);
    setRestoreMode('merge');
    setRestoreSecrets(Boolean(archive.data.localSecrets));
  };

  const handleFilePicked = async (file: File) => {
    try {
      const text = await file.text();
      if (isEncryptedBackupJson(text)) {
        setPendingEncryptedRaw(text);
        setPendingFileName(file.name);
        setDecryptPassphrase('');
        setDecryptError(null);
        return;
      }
      const archive = parseAndValidateBackupJson(text);
      await prepareRestoreModal(archive, file.name);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tệp sao lưu JSON không hợp lệ.');
    }
  };

  const handleUnlockEncryptedFile = async () => {
    if (!pendingEncryptedRaw) return;
    if (!decryptPassphrase.trim()) {
      setDecryptError(isEn ? 'Please enter the decryption passphrase.' : 'Vui lòng nhập mật khẩu giải mã.');
      return;
    }
    setDecrypting(true);
    setDecryptError(null);
    try {
      const archive = await decryptBackupArchive(pendingEncryptedRaw, decryptPassphrase);
      setPendingEncryptedRaw(null);
      setDecryptPassphrase('');
      await prepareRestoreModal(archive, pendingFileName);
    } catch (err) {
      setDecryptError(
        err instanceof Error ? err.message : 'Giải mã thất bại. Vui lòng kiểm tra lại mật khẩu.'
      );
    } finally {
      setDecrypting(false);
    }
  };

  const executeRestore = async () => {
    if (!restoreArchive || restoreSections.length === 0) return;
    setRestoring(true);
    try {
      const result = await restoreBackupSnapshot(
        restoreArchive,
        restoreSections,
        restoreMode,
        restoreSecrets
      );
      setConfirmReplaceOpen(false);
      setRestoreArchive(null);
      await onDataChanged();
      await refreshCounts();
      const msg = isEn
        ? `Restored ${result.itemCount} items across ${result.restoredSections.length} sections offline.`
        : `Đã khôi phục ngoại tuyến ${result.itemCount} mục dữ liệu thuộc ${result.restoredSections.length} phân mục.`;
      toast.success(msg);
      onStatusMessage?.(msg);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Khôi phục dữ liệu thất bại.');
    } finally {
      setRestoring(false);
    }
  };

  const totalIndexedItems =
    counts.docs +
    (counts.templates || 0) +
    (counts.vnJsonTemplates || 0) +
    (counts.autoSaveDrafts || 0) +
    counts.profiles +
    counts.aiPresets +
    counts.aiProviders +
    counts.storageProviders +
    counts.pageOptions +
    counts.notifications +
    counts.jobs;

  return (
    <div className="space-y-4">
      <BentoCard
        title={isEn ? 'Offline Secure JSON Backup Manager' : 'Trình quản lý sao lưu JSON ngoại tuyến'}
        subtitle={
          isEn
            ? 'Export IndexedDB data (Editor documents, Word/Excel & Decree 30 templates, 30s drafts, settings) to a SHA-256 verified or AES-256 encrypted JSON file and restore 100% offline.'
            : 'Xuất toàn bộ dữ liệu IndexedDB (Văn bản Editor, Mẫu Word/Excel & NĐ 30/2020, bản nháp 30s, cài đặt) ra tệp JSON bảo mật và khôi phục hoàn toàn ngoại tuyến.'
        }
        actions={
          <CompactButton
            variant="ghost"
            size="xs"
            disabled={loadingCounts}
            onClick={() => void refreshCounts()}
          >
            <RefreshCw className={`h-3 w-3 ${loadingCounts ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh' : 'Làm mới'}</span>
          </CompactButton>
        }
        bodyClassName="space-y-4"
      >
        {/* Live IndexedDB Inventory Strip */}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-5">
          {[
            { label: isEn ? 'Editor Docs' : 'Văn bản Editor', value: counts.docs },
            { label: isEn ? 'Word/Excel Tpl' : 'Mẫu Word/Excel', value: counts.templates || 0 },
            { label: isEn ? 'Decree 30 JSON' : 'Mẫu JSON NĐ 30', value: counts.vnJsonTemplates || 0 },
            { label: isEn ? '30s Drafts' : 'Bản nháp 30s', value: counts.autoSaveDrafts || 0 },
            { label: isEn ? 'Total Records' : 'Tổng bản ghi', value: totalIndexedItems },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-950/45 px-3 py-2"
            >
              <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{stat.label}</p>
              <p className="mt-0.5 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
                {stat.value}
              </p>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT: Export Secure JSON */}
          <div className="lg:col-span-7 space-y-3 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/55 dark:bg-slate-950/35 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{isEn ? 'Export IndexedDB to JSON' : 'Xuất dữ liệu IndexedDB ra JSON'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <CompactButton
                  variant="ghost"
                  size="xs"
                  onClick={() => setSelectedSections(ALL_BACKUP_SECTION_KEYS)}
                >
                  {isEn ? 'All' : 'Chọn tất cả'}
                </CompactButton>
                <CompactButton
                  variant="ghost"
                  size="xs"
                  onClick={() => setSelectedSections(IMPORTANT_BACKUP_SECTION_KEYS)}
                >
                  {isEn ? 'Core only' : 'Dữ liệu chính'}
                </CompactButton>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 max-h-48 overflow-y-auto pr-1">
              {BACKUP_SECTIONS.map((sec) => {
                const checked = selectedSections.includes(sec.key);
                const count = counts[sec.key] ?? 0;
                return (
                  <label
                    key={sec.key}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      checked
                        ? 'border-blue-400/60 bg-blue-50/60 dark:border-blue-500/40 dark:bg-blue-950/25 text-slate-900 dark:text-slate-100'
                        : 'border-slate-200/80 dark:border-white/[0.08] bg-white/50 dark:bg-slate-950/40 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSection(sec.key)}
                        className="h-3.5 w-3.5 rounded accent-blue-600 shrink-0"
                      />
                      <span className="truncate">{isEn ? sec.labelEn : sec.label}</span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
                      {count}
                    </span>
                  </label>
                );
              })}
            </div>

            <TextInput
              label={isEn ? 'Backup label (optional)' : 'Nhãn bản sao lưu (tùy chọn)'}
              value={exportLabel}
              onChange={(e) => setExportLabel(e.target.value)}
              placeholder={isEn ? 'e.g. Office Archive Dec 2026' : 'VD: Sao lưu hồ sơ văn phòng tháng 12/2026'}
              maxLength={100}
              showCount={false}
            />

            {/* Encryption & Local Secrets toggles */}
            <div className="space-y-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/45 p-2.5">
              <label className="flex cursor-pointer items-center justify-between gap-2 text-xs text-slate-800 dark:text-slate-200">
                <span className="flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>
                    {isEn
                      ? 'Protect JSON file with AES-256-GCM passphrase'
                      : 'Mã hóa tệp JSON bằng mật khẩu (AES-256-GCM)'}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={encryptEnabled}
                  onChange={(e) => setEncryptEnabled(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-600"
                />
              </label>

              {encryptEnabled && (
                <TextInput
                  type="password"
                  value={exportPassphrase}
                  onChange={(e) => setExportPassphrase(e.target.value)}
                  placeholder={
                    isEn
                      ? 'Enter passphrase (min 6 characters, never stored)...'
                      : 'Nhập mật khẩu mã hóa (tối thiểu 6 ký tự, không lưu trên máy)...'
                  }
                  leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                  showCount={false}
                  maxLength={128}
                />
              )}

              <label className="flex cursor-pointer items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                <span>
                  {isEn
                    ? 'Include local provider API keys (recommended only with AES-256 encryption)'
                    : 'Kèm khóa API nhà cung cấp lưu cục bộ (khuyên dùng kèm mã hóa AES-256)'}
                </span>
                <input
                  type="checkbox"
                  checked={includeLocalSecrets}
                  onChange={(e) => setIncludeLocalSecrets(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-blue-600"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {encryptEnabled
                    ? 'PBKDF2-SHA256 + AES-256-GCM'
                    : isEn
                    ? 'Signed with SHA-256 integrity hash'
                    : 'Tự động gắn mã kiểm toàn vẹn SHA-256'}
                </span>
              </span>
              <CompactButton
                variant="primary"
                size="sm"
                disabled={exporting || selectedSections.length === 0}
                onClick={handleExportSecureJson}
              >
                {exporting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileJson className="h-3.5 w-3.5" />
                )}
                <span>
                  {exporting
                    ? isEn
                      ? 'Exporting...'
                      : 'Đang xuất...'
                    : isEn
                    ? 'Export Secure JSON'
                    : 'Xuất tệp JSON bảo mật'}
                </span>
              </CompactButton>
            </div>
          </div>

          {/* RIGHT: Import & Restore Offline */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-3 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/55 dark:bg-slate-950/35 p-3.5">
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-900 dark:text-slate-100">
                <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>{isEn ? 'Restore Offline from JSON' : 'Nhập & Khôi phục từ JSON'}</span>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Drop any TM Document JSON backup (plain or AES-256 encrypted) to inspect contents, verify SHA-256 integrity, and restore state without internet.'
                  : 'Kéo thả hoặc chọn tệp sao lưu .json (thường hoặc đã mã hóa AES-256) để kiểm tra toàn vẹn SHA-256 và khôi phục ứng dụng không cần mạng.'}
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleFilePicked(file);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const file = e.dataTransfer.files?.[0];
                if (file) void handleFilePicked(file);
              }}
              className={`flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors ${
                dragOver
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35'
                  : 'border-slate-300 dark:border-white/[0.14] bg-slate-50/60 dark:bg-slate-900/40 hover:border-blue-400'
              }`}
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400">
                <Database className="h-4 w-4" />
              </div>
              <div className="space-y-0.5">
                <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                  {isEn ? 'Choose or drop .json backup file' : 'Chọn hoặc kéo thả tệp sao lưu .json'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? '100% browser-local · Works offline' : 'Xử lý 100% trên trình duyệt · Hoạt động ngoại tuyến'}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <HardDrive className="h-3.5 w-3.5 shrink-0" />
              <span>
                {isEn
                  ? 'Supports both Merge (safe) and Replace (clean reset) restore modes.'
                  : 'Hỗ trợ cả chế độ Gộp dữ liệu an toàn và Thay thế toàn bộ.'}
              </span>
            </div>
          </div>
        </div>
      </BentoCard>

      {/* Passphrase Modal for Encrypted Backup */}
      <Modal
        open={pendingEncryptedRaw !== null}
        onClose={() => {
          setPendingEncryptedRaw(null);
          setDecryptPassphrase('');
          setDecryptError(null);
        }}
        title={isEn ? 'Unlock Encrypted JSON Backup' : 'Giải mã tệp sao lưu bảo mật'}
        subtitle={pendingFileName}
        maxWidthClass="max-w-md"
        footer={
          <>
            <CompactButton
              variant="secondary"
              size="sm"
              onClick={() => {
                setPendingEncryptedRaw(null);
                setDecryptPassphrase('');
                setDecryptError(null);
              }}
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </CompactButton>
            <CompactButton
              variant="primary"
              size="sm"
              disabled={decrypting || !decryptPassphrase.trim()}
              onClick={handleUnlockEncryptedFile}
            >
              {decrypting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Unlock className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Decrypt & Inspect' : 'Giải mã & Kiểm tra'}</span>
            </CompactButton>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            {isEn
              ? 'This JSON backup is encrypted with AES-256-GCM. Enter the passphrase used when exporting to verify and inspect its contents locally.'
              : 'Tệp sao lưu này được mã hóa AES-256-GCM. Nhập mật khẩu đã đặt lúc xuất tệp để giải mã ngay trên trình duyệt.'}
          </p>
          <TextInput
            type="password"
            label={isEn ? 'Decryption passphrase' : 'Mật khẩu giải mã'}
            value={decryptPassphrase}
            onChange={(e) => {
              setDecryptPassphrase(e.target.value);
              if (decryptError) setDecryptError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleUnlockEncryptedFile();
            }}
            placeholder="••••••••"
            leftIcon={<KeyRound className="h-3.5 w-3.5" />}
            error={decryptError || undefined}
            showCount={false}
            maxLength={128}
          />
        </div>
      </Modal>

      {/* Restore Preview & Selection Modal */}
      <Modal
        open={restoreArchive !== null}
        onClose={() => {
          if (!restoring) setRestoreArchive(null);
        }}
        title={isEn ? 'Inspect & Restore Offline Backup' : 'Kiểm tra & Khôi phục bản sao lưu'}
        subtitle={
          restoreArchive
            ? `${restoreArchive.label} · ${pendingFileName}`
            : undefined
        }
        maxWidthClass="max-w-lg"
        footer={
          <>
            <CompactButton
              variant="secondary"
              size="sm"
              disabled={restoring}
              onClick={() => setRestoreArchive(null)}
            >
              {isEn ? 'Cancel' : 'Hủy'}
            </CompactButton>
            <CompactButton
              variant="primary"
              size="sm"
              disabled={restoring || restoreSections.length === 0}
              onClick={() => {
                if (restoreMode === 'replace') {
                  setConfirmReplaceOpen(true);
                } else {
                  void executeRestore();
                }
              }}
            >
              {restoring ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              <span>
                {restoring
                  ? isEn
                    ? 'Restoring...'
                    : 'Đang khôi phục...'
                  : isEn
                  ? 'Restore Selected'
                  : 'Khôi phục dữ liệu'}
              </span>
            </CompactButton>
          </>
        }
      >
        {restoreArchive && (
          <div className="space-y-3.5">
            {/* Integrity Status Banner */}
            <div
              className={`flex items-start gap-2 rounded-md border px-3 py-2 text-xs ${
                integrityStatus === 'verified'
                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                  : integrityStatus === 'mismatch'
                  ? 'border-red-200 dark:border-red-800/60 bg-red-50/75 dark:bg-red-950/30 text-red-800 dark:text-red-300'
                  : 'border-amber-200 dark:border-amber-800/60 bg-amber-50/75 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300'
              }`}
            >
              {integrityStatus === 'verified' ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              )}
              <span>
                {integrityStatus === 'verified'
                  ? isEn
                    ? 'SHA-256 integrity verified: backup file has not been altered.'
                    : 'Đã xác thực toàn vẹn SHA-256: tệp sao lưu nguyên vẹn, không bị sửa đổi.'
                  : integrityStatus === 'mismatch'
                  ? isEn
                    ? 'Warning: SHA-256 checksum mismatch. The file may have been modified externally.'
                    : 'Cảnh báo: Mã kiểm SHA-256 không khớp. Tệp có thể đã bị chỉnh sửa bên ngoài.'
                  : isEn
                  ? 'Legacy backup format (no SHA-256 signature). Structure validated cleanly.'
                  : 'Định dạng sao lưu phiên bản cũ (chưa có mã SHA-256). Cấu trúc JSON hợp lệ.'}
              </span>
            </div>

            {/* Restore Mode */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRestoreMode('merge')}
                className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                  restoreMode === 'merge'
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                }`}
              >
                <p className="font-medium">{isEn ? 'Merge (Recommended)' : 'Gộp dữ liệu (Khuyên dùng)'}</p>
                <p className="mt-0.5 text-[10px] opacity-80">
                  {isEn ? 'Keep existing items and add/update from backup.' : 'Giữ nguyên dữ liệu hiện có và bổ sung từ tệp.'}
                </p>
              </button>
              <button
                type="button"
                onClick={() => setRestoreMode('replace')}
                className={`rounded-md border px-3 py-2 text-left text-xs transition-colors ${
                  restoreMode === 'replace'
                    ? 'border-red-500 bg-red-50/70 dark:bg-red-950/35 text-slate-900 dark:text-slate-100'
                    : 'border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                }`}
              >
                <p className="font-medium">{isEn ? 'Replace All' : 'Thay thế toàn bộ'}</p>
                <p className="mt-0.5 text-[10px] opacity-80">
                  {isEn ? 'Overwrite selected IndexedDB stores cleanly.' : 'Xóa dữ liệu cũ của mục đã chọn và nạp lại.'}
                </p>
              </button>
            </div>

            {/* Sections present in archive */}
            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
              {BACKUP_SECTIONS.filter((sec) => restoreArchive.sections.includes(sec.key)).map((sec) => {
                const checked = restoreSections.includes(sec.key);
                const count = restoreArchive.counts[sec.key] ?? 0;
                return (
                  <label
                    key={sec.key}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] px-2.5 py-1.5 text-xs"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setRestoreSections((prev) =>
                            prev.includes(sec.key)
                              ? prev.filter((k) => k !== sec.key)
                              : [...prev, sec.key]
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-blue-600 shrink-0"
                      />
                      <span className="truncate text-slate-800 dark:text-slate-100">
                        {isEn ? sec.labelEn : sec.label}
                      </span>
                    </span>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                      {count}
                    </span>
                  </label>
                );
              })}
            </div>

            {restoreArchive.data.localSecrets && (
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-md border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/50 dark:bg-amber-950/25 px-3 py-2 text-xs text-amber-900 dark:text-amber-200">
                <span>
                  {isEn
                    ? 'Also restore saved local provider API keys from this archive'
                    : 'Khôi phục kèm khóa API nhà cung cấp cục bộ trong tệp sao lưu này'}
                </span>
                <input
                  type="checkbox"
                  checked={restoreSecrets}
                  onChange={(e) => setRestoreSecrets(e.target.checked)}
                  className="h-3.5 w-3.5 rounded accent-amber-600"
                />
              </label>
            )}
          </div>
        )}
      </Modal>

      {/* Replace Confirmation */}
      <ConfirmModal
        open={confirmReplaceOpen}
        onClose={() => setConfirmReplaceOpen(false)}
        variant="danger"
        title={isEn ? 'Replace existing IndexedDB data?' : 'Ghi đè toàn bộ dữ liệu hiện tại?'}
        description={
          isEn
            ? 'All current items in the selected sections will be replaced by the imported JSON backup.'
            : 'Toàn bộ dữ liệu hiện có trong các phân mục đã chọn sẽ bị thay thế bằng bản sao lưu JSON này.'
        }
        confirmLabel={isEn ? 'Replace & Restore' : 'Xác nhận thay thế'}
        loading={restoring}
        onConfirm={executeRestore}
      />
    </div>
  );
}
