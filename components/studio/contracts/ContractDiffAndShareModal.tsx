'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  CheckCircle2,
  FileDiff,
  KeyRound,
  Lock,
  ShieldCheck,
  Unlock,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { Modal } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { getKvValue, setKvValue } from '@/lib/cache/offline-db';
import { computeLineDiff } from '@/lib/doc/line-diff';
import {
  decryptSecureEnvelopeToContractCase,
  encryptContractCaseToSecureBlob,
  inspectSecureEnvelopeHeader,
} from '@/lib/contracts/secure-package';
import type { ContractCase, ContractPack } from '@/shared/contracts/schema';
import { buildContractDocumentPreviewHtml } from '@/shared/contracts/docx-bundle-engine';

interface ContractSnapshotRecord {
  savedAt: string;
  label: string;
  contractNumber: string;
  plainText: string;
}

interface ContractDiffAndShareModalProps {
  open: boolean;
  onClose: () => void;
  activeCase: ContractCase;
  activePack: ContractPack;
  activeDocCode: string;
  onImportDecryptedCase: (imported: ContractCase) => Promise<void>;
  isEn?: boolean;
}

function htmlToComparableLines(html: string): string {
  if (typeof window === 'undefined') return html.replace(/<[^>]+>/g, '\n');
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const blocks: string[] = [];
  const walker = doc.body.querySelectorAll('h1, h2, h3, h4, p, li, tr');
  if (walker.length === 0) {
    return (doc.body.textContent || '').trim();
  }
  walker.forEach((el) => {
    const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (txt) blocks.push(txt);
  });
  return blocks.join('\n');
}

export function ContractDiffAndShareModal({
  open,
  onClose,
  activeCase,
  activePack,
  activeDocCode,
  onImportDecryptedCase,
  isEn = false,
}: ContractDiffAndShareModalProps) {
  const [tab, setTab] = useState<'diff' | 'secure'>('diff');

  // Snapshot / Diff state
  const [snapshot, setSnapshot] = useState<ContractSnapshotRecord | null>(null);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);

  // Secure Export state
  const [exportPass, setExportPass] = useState('');
  const [exportPassConfirm, setExportPassConfirm] = useState('');
  const [exportHint, setExportHint] = useState('');
  const [exportBusy, setExportBusy] = useState(false);

  // Secure Import state
  const [importRawText, setImportRawText] = useState<string | null>(null);
  const [importFilename, setImportFilename] = useState<string>('');
  const [importHint, setImportHint] = useState<string | undefined>(undefined);
  const [importPass, setImportPass] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const secureFileRef = useRef<HTMLInputElement | null>(null);

  const snapshotKey = `tm_contract_snapshot_${activeCase.id}_${activeDocCode}`;
  const loadingSnap = open && loadedKey !== snapshotKey;

  const activeDoc = useMemo(
    () => activePack.documents.find((d) => d.code === activeDocCode) || activePack.documents[0],
    [activePack, activeDocCode]
  );

  const currentComparableText = useMemo(() => {
    if (!open || !activeDoc) return '';
    const html = buildContractDocumentPreviewHtml(activeDoc, activeCase);
    return htmlToComparableLines(html);
  }, [open, activeDoc, activeCase]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    getKvValue<ContractSnapshotRecord | null>(snapshotKey, null)
      .then((rec) => {
        if (active) {
          setSnapshot(rec);
          setLoadedKey(snapshotKey);
        }
      })
      .catch(() => {
        if (active) {
          setSnapshot(null);
          setLoadedKey(snapshotKey);
        }
      });
    return () => {
      active = false;
    };
  }, [open, snapshotKey]);

  const diffResult = useMemo(() => {
    if (!snapshot) return null;
    return computeLineDiff(snapshot.plainText, currentComparableText);
  }, [snapshot, currentComparableText]);

  const handleSaveSnapshot = async () => {
    const rec: ContractSnapshotRecord = {
      savedAt: new Date().toISOString(),
      label: activeDoc?.shortLabel || activeDocCode,
      contractNumber: activeCase.meta.contractNumber,
      plainText: currentComparableText,
    };
    await setKvValue(snapshotKey, rec);
    setSnapshot(rec);
    toast.success(
      isEn ? 'Saved baseline snapshot for comparison.' : 'Đã lưu mốc phiên bản chuẩn để so sánh thay đổi.'
    );
  };

  const handleExportSecure = async () => {
    if (exportPass.trim().length < 6) {
      toast.error(isEn ? 'Password must be at least 6 characters.' : 'Mật khẩu cần tối thiểu 6 ký tự.');
      return;
    }
    if (exportPass !== exportPassConfirm) {
      toast.error(isEn ? 'Passwords do not match.' : 'Mật khẩu xác nhận không khớp.');
      return;
    }
    setExportBusy(true);
    try {
      const { blob, filename } = await encryptContractCaseToSecureBlob(
        activeCase,
        exportPass,
        exportHint
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2500);
      setExportPass('');
      setExportPassConfirm('');
      setExportHint('');
      toast.success(
        isEn
          ? `Exported encrypted package ${filename}`
          : `Đã mã hóa & tải xuống gói bảo mật ${filename}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi mã hóa tệp .tm-secure.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleSelectSecureFile = async (file: File | null) => {
    if (!file) return;
    try {
      const raw = await file.text();
      const header = inspectSecureEnvelopeHeader(raw);
      setImportRawText(raw);
      setImportFilename(file.name);
      setImportHint(header.hint);
      setImportPass('');
      toast.success(
        isEn
          ? `Loaded ${file.name}. Enter password to decrypt.`
          : `Đã nạp ${file.name}. Nhập mật khẩu để giải mã hồ sơ.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Tệp .tm-secure không hợp lệ.');
    }
  };

  const handleDecryptAndImport = async () => {
    if (!importRawText) return;
    setImportBusy(true);
    try {
      const decrypted = await decryptSecureEnvelopeToContractCase(importRawText, importPass);
      await onImportDecryptedCase(decrypted);
      setImportRawText(null);
      setImportFilename('');
      setImportPass('');
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không giải mã được hồ sơ.');
    } finally {
      setImportBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'Version Diff & AES-GCM Secure Package' : 'So sánh Phiên bản & Chia sẻ Bảo mật (.tm-secure)'}
      subtitle={
        isEn
          ? 'Compare edits against saved baselines or exchange sensitive contract dossiers with client-side AES-256-GCM encryption.'
          : 'Đối chiếu từng dòng chỉnh sửa so với bản lưu mốc, hoặc mã hóa AES-256-GCM đầu-cuối để gửi hồ sơ mật cho đối tác.'
      }
      maxWidthClass="max-w-3xl"
      footer={
        <div className="flex items-center justify-end gap-2 w-full">
          <CompactButton type="button" variant="secondary" size="sm" onClick={onClose}>
            {isEn ? 'Close' : 'Đóng'}
          </CompactButton>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Mode Switch */}
        <div className="flex items-center gap-1.5 border-b border-slate-200/70 dark:border-white/[0.08] pb-2">
          <CompactButton
            type="button"
            variant={tab === 'diff' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('diff')}
          >
            <FileDiff className="h-3.5 w-3.5" />
            <span>{isEn ? 'Version Diff' : 'So sánh phiên bản (Diff)'}</span>
          </CompactButton>
          <CompactButton
            type="button"
            variant={tab === 'secure' ? 'primary' : 'secondary'}
            size="sm"
            onClick={() => setTab('secure')}
          >
            <Lock className="h-3.5 w-3.5" />
            <span>{isEn ? 'Encrypted .tm-secure (AES-256)' : 'Gói mã hóa .tm-secure (AES-256)'}</span>
          </CompactButton>
        </div>

        {/* TAB 1: VERSION SNAPSHOT & DIFF */}
        {tab === 'diff' && (
          <div className="space-y-3">
            <div className="glass-surface rounded-lg p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {activeDoc?.title || activeDocCode}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {snapshot
                    ? `Bản mốc đã lưu lúc ${new Date(snapshot.savedAt).toLocaleString('vi-VN')}`
                    : 'Chưa có bản mốc (snapshot) cho văn bản này. Hãy lưu bản mốc trước khi thương thảo/sửa đổi.'}
                </p>
              </div>
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={handleSaveSnapshot}
              >
                <BookmarkCheck className="h-3.5 w-3.5" />
                <span>{snapshot ? 'Cập nhật mốc chuẩn' : 'Lưu mốc chuẩn hiện tại'}</span>
              </CompactButton>
            </div>

            {loadingSnap ? (
              <p className="text-xs text-slate-500 py-6 text-center">Đang tải bản mốc...</p>
            ) : !snapshot ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-white/15 p-6 text-center space-y-1.5">
                <FileDiff className="h-5 w-5 text-slate-400 mx-auto" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Bấm <strong>Lưu mốc chuẩn hiện tại</strong> để chốt phiên bản v1, sau đó mọi chỉnh sửa về giá, điều khoản hoặc thời hạn sẽ được tô đỏ/xanh rõ ràng tại đây.
                </p>
              </div>
            ) : diffResult ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono-tabular">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    +{diffResult.addedCount} dòng thêm mới
                  </span>
                  <span className="text-red-700 dark:text-red-400">
                    -{diffResult.removedCount} dòng đã xóa/sửa
                  </span>
                  <span className="text-slate-500">
                    {diffResult.unchangedCount} dòng giữ nguyên
                  </span>
                </div>

                {diffResult.addedCount === 0 && diffResult.removedCount === 0 ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-3 py-4 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>Văn bản hiện tại trùng khớp 100% với bản mốc đã lưu.</span>
                  </div>
                ) : (
                  <div className="max-h-[46vh] overflow-y-auto rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/60 divide-y divide-slate-200/40 dark:divide-white/[0.04] font-mono-tabular text-[11px]">
                    {diffResult.items.map((item, idx) => (
                      <div
                        key={idx}
                        className={`px-2.5 py-1 flex items-start gap-2 ${
                          item.type === 'add'
                            ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                            : item.type === 'remove'
                            ? 'bg-red-500/10 text-red-900 dark:text-red-200 line-through'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <span className="w-4 shrink-0 select-none text-center">
                          {item.type === 'add' ? '+' : item.type === 'remove' ? '-' : ' '}
                        </span>
                        <span className="flex-1 break-words font-sans">{item.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : null}
          </div>
        )}

        {/* TAB 2: AES-256-GCM SECURE PACKAGE */}
        {tab === 'secure' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Export Encrypted */}
            <div className="glass-surface rounded-lg p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Xuất gói bảo mật (.tm-secure)
                </h3>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Mã hóa toàn bộ hồ sơ hợp đồng hiện tại bằng thuật toán <strong>AES-256-GCM</strong> (PBKDF2 150.000 vòng) ngay trên trình duyệt. An toàn khi gửi qua Zalo/Email.
              </p>

              <TextInput
                label="Mật khẩu mã hóa (tối thiểu 6 ký tự)"
                type="password"
                value={exportPass}
                onChange={(e) => setExportPass(e.target.value)}
                maxLength={120}
                placeholder="Nhập mật khẩu mạnh..."
              />
              <TextInput
                label="Nhập lại mật khẩu"
                type="password"
                value={exportPassConfirm}
                onChange={(e) => setExportPassConfirm(e.target.value)}
                maxLength={120}
                placeholder="Xác nhận mật khẩu..."
              />
              <TextInput
                label="Gợi ý mật khẩu (tùy chọn — hiển thị công khai)"
                value={exportHint}
                onChange={(e) => setExportHint(e.target.value)}
                maxLength={120}
                placeholder="VD: 4 số cuối MST Bên A..."
              />

              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={exportBusy || exportPass.trim().length < 6}
                onClick={handleExportSecure}
                className="w-full justify-center"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>{exportBusy ? 'Đang mã hóa...' : 'Mã hóa & Tải .tm-secure'}</span>
              </CompactButton>
            </div>

            {/* Import & Decrypt */}
            <div className="glass-surface rounded-lg p-3.5 space-y-3">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Mở gói bảo mật (.tm-secure)
                </h3>
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Chọn tệp <code>.tm-secure</code> nhận từ đồng nghiệp/đối tác và nhập mật khẩu để giải mã trực tiếp vào Contract Studio.
              </p>

              <input
                ref={secureFileRef}
                type="file"
                accept=".tm-secure,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  handleSelectSecureFile(f);
                  e.target.value = '';
                }}
              />

              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => secureFileRef.current?.click()}
                className="w-full justify-center"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{importFilename ? `Đã chọn: ${importFilename}` : 'Chọn tệp .tm-secure từ máy'}</span>
              </CompactButton>

              {importRawText && (
                <div className="space-y-2.5 pt-1 border-t border-slate-200/70 dark:border-white/[0.08]">
                  {importHint && (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">
                      Gợi ý từ người gửi: <strong>{importHint}</strong>
                    </p>
                  )}
                  <TextInput
                    label="Mật khẩu giải mã"
                    type="password"
                    value={importPass}
                    onChange={(e) => setImportPass(e.target.value)}
                    maxLength={120}
                    placeholder="Nhập mật khẩu để mở khóa..."
                  />
                  <CompactButton
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={importBusy || !importPass.trim()}
                    onClick={handleDecryptAndImport}
                    className="w-full justify-center"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    <span>{importBusy ? 'Đang giải mã...' : 'Giải mã & Nạp vào Studio'}</span>
                  </CompactButton>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
