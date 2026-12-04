'use client';

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  KeyRound,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import {
  AI_TRANSFER_FORMATS,
  detectAiTransferFormat,
  downloadFile,
  parseAiTransfer,
  serializeAiTransfer,
  type AiTransferFormat,
  type AiTransferRow,
} from '@tuanmjnh/tm-core';
import {
  AI_PROVIDER_DEFINITIONS,
  TM_AI_PROVIDERS,
  getAiDefinition,
  isLoopbackUrl,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import { saveAiProvider } from '@/lib/cache/offline-db';
import {
  getSessionSecret,
  hasSessionSecret,
  setSessionSecret,
} from '@/lib/providers/session-vault';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { Modal } from '@/components/ui/Overlays';

interface AiTransferModalProps {
  open: boolean;
  onClose: () => void;
  aiProviders: UserAiProvider[];
  onImported: (summaryMessage: string) => Promise<void>;
}

const FORMAT_LABELS: Record<AiTransferFormat, string> = {
  json: 'JSON',
  env: '.ENV',
  csv: 'CSV',
};

export function AiTransferModal({
  open,
  onClose,
  aiProviders,
  onImported,
}: AiTransferModalProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [tab, setTab] = useState<'import' | 'export'>('import');
  const [importText, setImportText] = useState('');
  const [importFileName, setImportFileName] = useState('');
  const [importing, setImporting] = useState(false);

  const [exportFormat, setExportFormat] = useState<AiTransferFormat>('json');
  const [includeSecrets, setIncludeSecrets] = useState(false);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const knownProviderKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const def of AI_PROVIDER_DEFINITIONS) keys.add(def.key);
    for (const info of TM_AI_PROVIDERS) keys.add(info.key);
    keys.add('custom_openai');
    return Array.from(keys);
  }, []);

  const parsedImport = useMemo(() => {
    const trimmed = importText.trim();
    if (!trimmed) return null;
    const detected = detectAiTransferFormat(trimmed, importFileName);
    return parseAiTransfer(trimmed, {
      format: detected,
      fileName: importFileName,
      knownProviders: knownProviderKeys,
      customProviderKey: 'custom_openai',
    });
  }, [importText, importFileName, knownProviderKeys]);

  const exportRows = useMemo<AiTransferRow[]>(() => {
    return aiProviders.map((p) => {
      const secret =
        includeSecrets &&
        p.adapterType !== 'google_gemini_server' &&
        p.adapterType !== 'chrome_local'
          ? getSessionSecret(p.id) || ''
          : '';
      return {
        provider: p.definitionKey,
        name: p.name,
        model: p.selectedModel || p.models[0] || '',
        baseUrl: p.baseUrl,
        apiKey: secret,
        enabled: p.isActive,
      };
    });
  }, [aiProviders, includeSecrets]);

  const serializedExport = useMemo(() => {
    return serializeAiTransfer(exportRows, exportFormat, {
      appName: 'TM Document',
      appId: 'tm-document',
      includeSecrets,
    });
  }, [exportRows, exportFormat, includeSecrets]);

  const handlePickImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setImportFileName(file.name);
      setImportText(text.slice(0, 120_000));
    } finally {
      e.target.value = '';
    }
  };

  const handleApplyImport = async () => {
    if (!parsedImport || parsedImport.rows.length === 0) return;
    setImporting(true);
    try {
      let created = 0;
      let updated = 0;
      let keysLoaded = 0;
      const now = new Date().toISOString();

      for (const row of parsedImport.rows) {
        const def = getAiDefinition(row.provider || 'custom_openai');
        const resolvedBase =
          def.adapterType === 'google_gemini_server'
            ? '/api/v1/ai/tasks'
            : def.adapterType === 'chrome_local'
            ? 'chrome://ai'
            : row.baseUrl.trim() || def.baseUrlDefault;
        const resolvedName = row.name.trim() || def.name;
        const existing = aiProviders.find(
          (p) =>
            p.definitionKey === def.key &&
            (p.name.trim().toLowerCase() === resolvedName.toLowerCase() ||
              (resolvedBase && p.baseUrl.trim().toLowerCase() === resolvedBase.toLowerCase()))
        );

        const id = existing?.id || `ai-${def.key}-${crypto.randomUUID().slice(0, 8)}`;
        if (
          def.adapterType !== 'google_gemini_server' &&
          def.adapterType !== 'chrome_local' &&
          row.apiKey.trim()
        ) {
          setSessionSecret(id, row.apiKey.trim());
          keysLoaded += 1;
        }

        const baseModels = existing?.models?.length
          ? [...existing.models]
          : def.sampleModels.length > 0
          ? [...def.sampleModels]
          : ['default'];
        const nextModel = row.model.trim();
        const mergedModels = Array.from(
          new Set([nextModel, ...baseModels].map((m) => m.trim()).filter(Boolean))
        );
        const selectedModel = nextModel || existing?.selectedModel || mergedModels[0] || 'default';

        const record: UserAiProvider = {
          id,
          definitionKey: def.key,
          name: resolvedName,
          adapterType: def.adapterType,
          baseUrl: resolvedBase,
          mode: def.isLocalOnly || isLoopbackUrl(resolvedBase) ? 'browser_local' : 'server',
          isActive: row.enabled,
          isDefault: existing?.isDefault ?? false,
          hasKeyConfigured:
            def.adapterType === 'google_gemini_server' || def.adapterType === 'chrome_local'
              ? true
              : !def.requiresKey || hasSessionSecret(id) || Boolean(row.apiKey.trim()),
          models: mergedModels,
          selectedModel,
          capabilities: def.capabilitiesSupported,
          health: existing?.health || { status: 'idle' },
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        };

        await saveAiProvider(record);
        if (existing) updated += 1;
        else created += 1;
      }

      const summary = isEn
        ? `Imported ${created + updated} AI connections (${created} new, ${updated} updated${
            keysLoaded > 0 ? `, ${keysLoaded} local keys loaded` : ''
          }).`
        : `Đã nhập ${created + updated} kết nối AI (${created} mới, ${updated} cập nhật${
            keysLoaded > 0 ? `, ${keysLoaded} khóa phiên cục bộ` : ''
          }).`;

      setImportText('');
      setImportFileName('');
      await onImported(summary);
      onClose();
    } finally {
      setImporting(false);
    }
  };

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(serializedExport.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadExport = () => {
    const blob = new Blob([serializedExport.content], { type: serializedExport.mime });
    const url = URL.createObjectURL(blob);
    void downloadFile(url, serializedExport.fileName).finally(() => {
      URL.revokeObjectURL(url);
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEn ? 'Import / Export AI Connections' : 'Nhập / Xuất cấu hình kết nối AI'}
      subtitle={
        isEn
          ? 'Transfer provider settings via JSON, .env, or CSV (compatible with TM-Hub & FreeLLMAPI).'
          : 'Nhập hoặc xuất danh sách nhà cung cấp AI theo chuẩn JSON, .env hoặc CSV (tương thích TM-Hub & FreeLLMAPI).'
      }
      maxWidthClass="max-w-2xl"
      footer={
        tab === 'import' ? (
          <>
            <CompactButton type="button" variant="secondary" size="md" onClick={onClose}>
              {isEn ? 'Close' : 'Đóng'}
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              disabled={importing || !parsedImport || parsedImport.rows.length === 0}
              onClick={handleApplyImport}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {importing
                  ? isEn
                    ? 'Importing...'
                    : 'Đang nhập...'
                  : isEn
                  ? `Import ${parsedImport?.rows.length || 0} connection(s)`
                  : `Nhập ${parsedImport?.rows.length || 0} kết nối`}
              </span>
            </CompactButton>
          </>
        ) : (
          <>
            <CompactButton type="button" variant="secondary" size="md" onClick={handleCopyExport}>
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? (isEn ? 'Copied' : 'Đã sao chép') : isEn ? 'Copy' : 'Sao chép'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              disabled={exportRows.length === 0}
              onClick={handleDownloadExport}
            >
              <Download className="h-3.5 w-3.5" />
              <span>
                {isEn ? `Download ${FORMAT_LABELS[exportFormat]}` : `Tải tệp ${FORMAT_LABELS[exportFormat]}`}
              </span>
            </CompactButton>
          </>
        )
      }
    >
      <div className="space-y-4">
        {/* Segmented switcher */}
        <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
          <button
            type="button"
            onClick={() => setTab('import')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 h-7 text-xs font-normal transition-colors ${
              tab === 'import'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isEn ? 'Import (JSON / .env / CSV)' : 'Nhập cấu hình'}</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('export')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 h-7 text-xs font-normal transition-colors ${
              tab === 'export'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isEn ? 'Export' : 'Xuất cấu hình'}</span>
          </button>
        </div>

        {tab === 'import' ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Select a file or paste JSON, .env (e.g. OPENAI_API_KEY=...), or CSV below.'
                  : 'Chọn tệp hoặc dán trực tiếp nội dung JSON, .env (VD: OPENAI_API_KEY=...) hoặc CSV.'}
              </p>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,.env,.csv,.txt"
                  className="sr-only"
                  onChange={handlePickImportFile}
                />
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <FileCode2 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Pick file' : 'Chọn tệp'}</span>
                </CompactButton>
              </div>
            </div>

            <TextArea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              rows={7}
              maxLength={120_000}
              placeholder={
                isEn
                  ? 'Paste JSON ({ "connections": [...] }), .env lines, or CSV header + rows...'
                  : 'Dán JSON ({ "connections": [...] } hoặc FreeLLMAPI), nội dung .env, hoặc bảng CSV...'
              }
              className="font-mono text-xs"
            />

            {parsedImport && (
              <div className="space-y-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-950/40 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {isEn ? 'Detected format:' : 'Định dạng nhận diện:'}{' '}
                    <span className="font-mono-tabular uppercase">
                      {parsedImport.format || 'unknown'}
                    </span>
                  </span>
                  <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
                    {parsedImport.rows.length}{' '}
                    {isEn ? 'valid row(s)' : 'kết nối hợp lệ'}
                  </span>
                </div>

                {parsedImport.errors.length > 0 && (
                  <div className="space-y-1 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 p-2 text-[11px] text-amber-800 dark:text-amber-200">
                    {parsedImport.errors.slice(0, 4).map((err, idx) => (
                      <p key={idx} className="flex items-start gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>
                          [{err.source}] {err.message}
                        </span>
                      </p>
                    ))}
                  </div>
                )}

                {parsedImport.rows.length > 0 && (
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/70 rounded-lg border border-slate-200/70 dark:border-slate-800/70 bg-white/80 dark:bg-slate-900/60">
                    {parsedImport.rows.map((row, idx) => (
                      <div
                        key={`${row.provider}-${row.name}-${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-slate-900 dark:text-slate-100">
                            {row.name || row.provider}{' '}
                            <span className="font-mono-tabular text-[11px] text-slate-400">
                              ({row.provider})
                            </span>
                          </p>
                          <p className="truncate font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400">
                            {row.model || 'default'}
                            {row.baseUrl ? ` · ${row.baseUrl}` : ''}
                          </p>
                        </div>
                        {row.apiKey ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300 shrink-0">
                            <KeyRound className="h-2.5 w-2.5" />
                            <span>{isEn ? 'Key' : 'Có khóa'}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400 shrink-0">
                            {isEn ? 'No key' : 'Không khóa'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Imported API keys are stored strictly in your browser session vault and never uploaded to the server.'
                    : 'Mọi khóa API nhập vào chỉ lưu trong phiên cục bộ trên trình duyệt của bạn, không gửi lên máy chủ.'}
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="inline-flex items-center gap-1">
                {AI_TRANSFER_FORMATS.map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`rounded-md px-2.5 h-7 text-xs font-normal border transition-colors ${
                      exportFormat === fmt
                        ? 'border-blue-500/60 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                        : 'border-slate-200/80 dark:border-slate-800/80 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {FORMAT_LABELS[fmt]}
                  </button>
                ))}
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includeSecrets}
                  onChange={(e) => setIncludeSecrets(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>
                  {isEn ? 'Include local session API keys' : 'Bao gồm khóa API phiên cục bộ'}
                </span>
              </label>
            </div>

            {includeSecrets && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-200">
                <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                <span>
                  {isEn
                    ? 'Exported text includes raw API keys from this browser. Store the file securely and do not share it publicly.'
                    : 'Nội dung xuất ra có chứa khóa API gốc từ trình duyệt này. Hãy lưu giữ tệp cẩn thận và không chia sẻ công khai.'}
                </span>
              </div>
            )}

            <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-950/95 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                <span className="font-mono-tabular">{serializedExport.fileName}</span>
                <span className="font-mono-tabular">
                  {exportRows.length} {isEn ? 'connections' : 'kết nối'}
                </span>
              </div>
              <pre className="max-h-64 overflow-auto font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap break-all">
                {serializedExport.content}
              </pre>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
