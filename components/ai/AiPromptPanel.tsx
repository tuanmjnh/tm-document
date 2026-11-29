'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Copy,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Square,
  Table2,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import type { UserAiProvider } from '@/shared/providers/catalog';
import {
  PRESET_MAX_COUNT,
  mergePresets,
  parsePresetFile,
  presetFileName,
  serializePresetFile,
  type AiPresetOutputFormat,
  type AiPresetScope,
  type AiPromptPreset,
} from '@/shared/ai/presets';
import {
  PRODUCT_CSV_COLUMNS,
  buildPdfToCsvPrompt,
  parseAiExtractedJson,
  parseCsvText,
  productsToCsvRows,
  serializeCsvWithBom,
} from '@/shared/ai/product-csv';
import { packageFilesAsZip } from '@/shared/image/image-tools';
import {
  bulkSaveAiPresets,
  deleteAiPreset,
  listAiPresets,
  resetAiPresetsToDefault,
  saveAiPreset,
} from '@/lib/cache/offline-db';
import {
  executeAiPrompt,
  resolveActiveAiProvider,
  type AiImageInput,
  type ExecuteAiPromptResult,
} from '@/lib/ai/execute-ai-prompt';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import {
  ConfirmModal,
  DropdownActions,
  Modal,
  type DropdownActionItem,
} from '@/components/ui/Overlays';
import { AiPresetModal } from './AiPresetModal';

const NONE_PRESET = '__none__';

export interface AiPromptQuickSuggestion {
  label: string;
  prompt: string;
  outputFormat?: AiPresetOutputFormat;
}

export interface AiPromptPayload {
  text?: string;
  images?: AiImageInput[];
  inputSummary?: string;
}

export interface AiPromptBatch extends AiPromptPayload {
  label: string;
  /** Optional lazy producer so large multi-PDF batches render 1 file at a time instead of holding 50 canvases in RAM */
  prepare?: (onStep?: (status: string) => void) => Promise<AiPromptBatch[]>;
}

export interface AiBatchFileResult {
  id: string;
  sourceLabel: string;
  outputFilename: string;
  outputText: string;
  format: AiPresetOutputFormat;
  status: 'done' | 'empty' | 'error';
  detail?: string;
  rowCount?: number;
  colCount?: number;
  modelUsed: string;
  providerName: string;
}

interface AiRunProgressState {
  phase: 'idle' | 'preparing' | 'extracting' | 'completed' | 'stopped' | 'error';
  totalFiles: number;
  completedFiles: number;
  currentLabel: string;
  stageText: string;
  percent: number;
}

const IDLE_PROGRESS: AiRunProgressState = {
  phase: 'idle',
  totalFiles: 0,
  completedFiles: 0,
  currentLabel: '',
  stageText: '',
  percent: 0,
};

export interface AiPromptPanelProps {
  scope: AiPresetScope;
  aiProviders: UserAiProvider[];
  isOnline: boolean;
  defaultProviderId?: string;
  defaultModel?: string;
  title?: string;
  subtitle?: string;
  placeholder?: string;
  runLabel?: string;
  task?: 'custom-prompt' | 'ai-extract';
  quickPrompts?: AiPromptQuickSuggestion[];
  collapsible?: boolean;
  defaultCollapsed?: boolean;
  compact?: boolean;
  /** Called right when user clicks Run to gather live text/images from the host tool */
  getPayload?: () => Promise<AiPromptPayload> | AiPromptPayload;
  /** Optional multi-batch generator (e.g. processing 1..N PDF files/pages sequentially with live progress) */
  getBatches?: (onPrepareProgress?: (statusText: string) => void) => Promise<AiPromptBatch[]>;
  /** Optional callback to push AI result back into host tool */
  onApplyResult?: (result: ExecuteAiPromptResult) => void | Promise<void>;
  applyLabel?: string;
  /** Optional secondary callback to append AI result */
  onAppendResult?: (result: ExecuteAiPromptResult) => void | Promise<void>;
  appendLabel?: string;
  onDataChanged?: () => Promise<void>;
}

function getFileExtensionForFormat(format: AiPresetOutputFormat): { ext: string; mime: string } {
  switch (format) {
    case 'json':
      return { ext: 'json', mime: 'application/json;charset=utf-8' };
    case 'csv':
      return { ext: 'csv', mime: 'text/csv;charset=utf-8' };
    case 'markdown':
      return { ext: 'md', mime: 'text/markdown;charset=utf-8' };
    case 'html':
      return { ext: 'html', mime: 'text/html;charset=utf-8' };
    default:
      return { ext: 'txt', mime: 'text/plain;charset=utf-8' };
  }
}

function looksLikeProductSample(sample?: string): boolean {
  if (!sample) return false;
  return /"sku"\s*:/i.test(sample) && (/"variants"\s*:/i.test(sample) || /"categorySlug"\s*:/i.test(sample));
}

function renumberNoColumn(rows: Record<string, string>[], headers: string[]): Record<string, string>[] {
  if (!headers.includes('no')) return rows;
  return rows.map((row, idx) => ({ ...row, no: String(idx + 1) }));
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 0);
    }
  });
}

function formatElapsed(sec: number): string {
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${String(s).padStart(2, '0')}s`;
}

function sanitizeFilenamePart(name: string): string {
  return name.replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_').replace(/\s+/g, ' ').trim();
}

function buildOutputFilename(
  sourceLabel: string,
  ext: string,
  usedNames: Set<string>
): string {
  const pageMatch = sourceLabel.match(/^(.*?)\s*·\s*(trang|page)\s+(\d+)$/i);
  let base: string;
  if (pageMatch) {
    const rawFile = sanitizeFilenamePart(pageMatch[1]).replace(/\.[^.]+$/, '') || 'document';
    const pageWord = pageMatch[2].toLowerCase() === 'page' ? 'page' : 'trang';
    const pageNum = pageMatch[3].padStart(2, '0');
    base = `${rawFile}-${pageWord}-${pageNum}`;
  } else {
    base = sanitizeFilenamePart(sourceLabel).replace(/\.[^.]+$/, '') || 'ai-result';
  }

  let candidate = `${base}.${ext}`;
  let counter = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    candidate = `${base}-${counter}.${ext}`;
    counter += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function downloadTextAsFile(text: string, filename: string, format: AiPresetOutputFormat): void {
  const { ext, mime } = getFileExtensionForFormat(format);
  const content = ext === 'csv' && !text.startsWith('\uFEFF') ? `\uFEFF${text}` : text;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

export function AiPromptPanel({
  scope,
  aiProviders,
  isOnline,
  defaultProviderId,
  defaultModel,
  title,
  subtitle,
  placeholder,
  runLabel,
  task = 'custom-prompt',
  quickPrompts = [],
  collapsible = false,
  defaultCollapsed = false,
  compact = false,
  getPayload,
  getBatches,
  onApplyResult,
  applyLabel,
  onAppendResult,
  appendLabel,
  onDataChanged,
}: AiPromptPanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const { options: panelOpts, setOption: setPanelOpt } = usePageOptions<{
    collapsed: boolean;
    selectedPresetId: string;
    prompt: string;
    outputFormat: AiPresetOutputFormat;
    providerId: string;
    selectedModel: string;
  }>(
    `ai_panel_${scope}`,
    {
      collapsed: collapsible ? defaultCollapsed : false,
      selectedPresetId: NONE_PRESET,
      prompt: '',
      outputFormat: 'auto',
      providerId: defaultProviderId || '',
      selectedModel: defaultModel || '',
    },
    (raw) => {
      const out: Partial<{
        collapsed: boolean;
        selectedPresetId: string;
        prompt: string;
        outputFormat: AiPresetOutputFormat;
        providerId: string;
        selectedModel: string;
      }> = {};
      if (typeof raw.collapsed === 'boolean' && collapsible) out.collapsed = raw.collapsed;
      if (typeof raw.selectedPresetId === 'string') out.selectedPresetId = raw.selectedPresetId;
      if (typeof raw.prompt === 'string') out.prompt = raw.prompt.slice(0, 4000);
      if (
        raw.outputFormat === 'auto' ||
        raw.outputFormat === 'csv' ||
        raw.outputFormat === 'json' ||
        raw.outputFormat === 'markdown' ||
        raw.outputFormat === 'text' ||
        raw.outputFormat === 'html'
      ) {
        out.outputFormat = raw.outputFormat;
      }
      if (typeof raw.providerId === 'string') out.providerId = raw.providerId;
      if (typeof raw.selectedModel === 'string') out.selectedModel = raw.selectedModel;
      return out;
    }
  );

  const collapsed = collapsible ? panelOpts.collapsed : false;
  const setCollapsed = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(collapsed) : next;
    setPanelOpt('collapsed', val);
  };
  const selectedPresetId = panelOpts.selectedPresetId;
  const setSelectedPresetId = (next: string) => setPanelOpt('selectedPresetId', next);
  const prompt = panelOpts.prompt;
  const setPrompt = (next: string) => setPanelOpt('prompt', next);
  const outputFormat = panelOpts.outputFormat;
  const setOutputFormat = (next: AiPresetOutputFormat) => setPanelOpt('outputFormat', next);
  const providerId = panelOpts.providerId;
  const setProviderId = (next: string) => setPanelOpt('providerId', next);
  const selectedModel = panelOpts.selectedModel;
  const setSelectedModel = (next: string) => setPanelOpt('selectedModel', next);

  const [presets, setPresets] = useState<AiPromptPreset[]>([]);

  const [busy, setBusy] = useState(false);
  const [runProgress, setRunProgress] = useState<AiRunProgressState>(IDLE_PROGRESS);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [batchWarnings, setBatchWarnings] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExecuteAiPromptResult | null>(null);
  const [resultViewMode, setResultViewMode] = useState<'raw' | 'table'>('raw');
  const [fileResults, setFileResults] = useState<AiBatchFileResult[]>([]);
  const [activeModalFileId, setActiveModalFileId] = useState<string | null>(null);
  const [modalViewMode, setModalViewMode] = useState<'table' | 'raw'>('table');
  const [modalCopied, setModalCopied] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [savingModalFile, setSavingModalFile] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showPresetDetails, setShowPresetDetails] = useState(false);

  const [presetModalOpen, setPresetModalOpen] = useState(false);
  const [editingPreset, setEditingPreset] = useState<AiPromptPreset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiPromptPreset | null>(null);

  const bulkImportRef = useRef<HTMLInputElement | null>(null);
  const cancelRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const progressCeilingRef = useRef<number>(92);
  const runStartedAtRef = useRef<number>(0);

  // Keep progress bar visually alive and show live elapsed timer while AI calls are in-flight
  useEffect(() => {
    if (!busy) return;
    runStartedAtRef.current = Date.now();
    setElapsedSec(0);
    const intervalId = window.setInterval(() => {
      const sec = Math.max(0, Math.floor((Date.now() - runStartedAtRef.current) / 1000));
      setElapsedSec(sec);
      setRunProgress((prev) => {
        if (prev.phase !== 'preparing' && prev.phase !== 'extracting') return prev;
        const ceiling = Math.min(96, progressCeilingRef.current);
        if (prev.percent >= ceiling) return prev;
        const step = Math.max(0.35, (ceiling - prev.percent) * 0.08);
        const nextPercent = Math.min(ceiling, Number((prev.percent + step).toFixed(1)));
        return { ...prev, percent: nextPercent };
      });
    }, 500);
    return () => window.clearInterval(intervalId);
  }, [busy]);

  const refreshPresets = useCallback(async () => {
    try {
      const list = await listAiPresets();
      setPresets(list);
    } catch {
      // ignore IndexedDB error during SSR
    }
  }, []);

  useEffect(() => {
    let active = true;
    listAiPresets()
      .then((list) => {
        if (active) setPresets(list);
      })
      .catch(() => {});
    const handler = () => {
      void refreshPresets();
    };
    window.addEventListener('tm-ai-presets-changed', handler);
    return () => {
      active = false;
      window.removeEventListener('tm-ai-presets-changed', handler);
    };
  }, [refreshPresets]);

  const effectiveProvider = useMemo(
    () => resolveActiveAiProvider(aiProviders, providerId || defaultProviderId),
    [aiProviders, providerId, defaultProviderId]
  );

  const effectiveModel = useMemo(() => {
    const providerList = effectiveProvider?.models || [];
    if (selectedModel && (providerList.length === 0 || providerList.includes(selectedModel))) {
      return selectedModel;
    }
    if (defaultModel && (!providerId || providerId === defaultProviderId)) return defaultModel;
    return effectiveProvider?.selectedModel || providerList[0] || 'gemini-4-hydrogen';
  }, [selectedModel, defaultModel, providerId, defaultProviderId, effectiveProvider]);

  const sortedPresets = useMemo(() => {
    const matched = presets.filter((p) => p.scope === scope || p.scope === 'all');
    const others = presets.filter((p) => p.scope !== scope && p.scope !== 'all');
    return [...matched, ...others];
  }, [presets, scope]);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) || null,
    [presets, selectedPresetId]
  );

  const effectivePresetValue = selectedPreset ? selectedPreset.id : NONE_PRESET;

  const effectiveOutputFormat: AiPresetOutputFormat = useMemo(() => {
    if (outputFormat !== 'auto') return outputFormat;
    if (selectedPreset?.outputFormat && selectedPreset.outputFormat !== 'auto') {
      return selectedPreset.outputFormat;
    }
    return 'auto';
  }, [outputFormat, selectedPreset]);

  const parsedCsvPreview = useMemo(() => {
    if (!result?.outputText || result.format !== 'csv') return null;
    const parsed = parseCsvText(result.outputText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return null;
    return parsed;
  }, [result]);

  const activeModalIndex = useMemo(
    () => (activeModalFileId ? fileResults.findIndex((f) => f.id === activeModalFileId) : -1),
    [fileResults, activeModalFileId]
  );

  const activeModalFile = activeModalIndex >= 0 ? fileResults[activeModalIndex] : null;

  const activeModalCsv = useMemo(() => {
    if (!activeModalFile?.outputText || activeModalFile.format !== 'csv') return null;
    const parsed = parseCsvText(activeModalFile.outputText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) return null;
    return parsed;
  }, [activeModalFile]);

  const doneFileResults = useMemo(
    () => fileResults.filter((f) => f.status === 'done' && Boolean(f.outputText)),
    [fileResults]
  );

  const doneCsvFileResults = useMemo(
    () => doneFileResults.filter((f) => f.format === 'csv' && (f.rowCount || 0) > 0),
    [doneFileResults]
  );

  const totalExtractedRows = useMemo(
    () => doneFileResults.reduce((acc, item) => acc + (item.rowCount || 0), 0),
    [doneFileResults]
  );

  const handleSelectPreset = (nextId: string) => {
    setSelectedPresetId(nextId);
    const found = presets.find((p) => p.id === nextId);
    if (found && found.outputFormat) {
      setOutputFormat(found.outputFormat);
    }
  };

  const handleDuplicatePreset = async () => {
    if (!selectedPreset) return;
    try {
      const copy: AiPromptPreset = {
        ...selectedPreset,
        id: `preset-${crypto.randomUUID().slice(0, 8)}`,
        name: `${selectedPreset.name} (${isEn ? 'Copy' : 'Bản sao'})`.slice(0, 80),
        builtIn: false,
        updatedAt: new Date().toISOString(),
      };
      await saveAiPreset(copy);
      setSelectedPresetId(copy.id);
      toast.success(isEn ? 'Duplicated preset.' : 'Đã nhân bản preset.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleExportSelected = () => {
    if (!selectedPreset) return;
    const content = serializePresetFile([selectedPreset]);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = presetFileName(selectedPreset.name);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(isEn ? 'Exported preset.' : 'Đã xuất tệp preset JSON.');
  };

  const handleExportAll = () => {
    if (presets.length === 0) return;
    const content = serializePresetFile(presets);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tm-document-ai-presets.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(
      isEn
        ? `Exported ${presets.length} presets.`
        : `Đã xuất ${presets.length} preset ra tệp JSON.`
    );
  };

  const handleBulkImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parsePresetFile(text);
    if (!parsed.ok) {
      toast.error(
        parsed.error === 'not-json'
          ? isEn
            ? 'Invalid JSON file.'
            : 'Tệp không phải định dạng JSON hợp lệ.'
          : isEn
          ? 'No valid presets found in file.'
          : 'Không tìm thấy preset hợp lệ trong tệp.'
      );
      return;
    }

    const plan = mergePresets(presets, parsed.entries, PRESET_MAX_COUNT);
    if (plan.added.length === 0) {
      // If preset ID already exists, let user know and select the matching preset
      const firstId = parsed.entries[0]?.id;
      const existingMatch = firstId ? presets.find((p) => p.id === firstId) : undefined;
      if (existingMatch) {
        setSelectedPresetId(existingMatch.id);
      }
      toast.warning(
        plan.skipped > 0
          ? isEn
            ? `Skipped ${plan.skipped} duplicate presets.`
            : `Đã bỏ qua ${plan.skipped} preset đã tồn tại.`
          : isEn
          ? `Preset limit (${PRESET_MAX_COUNT}) reached.`
          : `Đã đạt giới hạn tối đa ${PRESET_MAX_COUNT} preset.`
      );
      return;
    }

    const now = new Date().toISOString();
    const additions: AiPromptPreset[] = plan.added.map((entry) => ({
      id: entry.id || `preset-${crypto.randomUUID().slice(0, 8)}`,
      name: entry.name,
      scope: entry.scope || scope,
      outputFormat: entry.outputFormat || 'auto',
      description: entry.description || '',
      sample: entry.sample || '',
      ...(entry.categoryMode ? { categoryMode: entry.categoryMode } : {}),
      ...(entry.categories?.length ? { categories: entry.categories } : {}),
      ...(entry.csvTemplate ? { csvTemplate: entry.csvTemplate } : {}),
      builtIn: false,
      updatedAt: now,
    }));

    const merged = [...additions, ...presets];
    await bulkSaveAiPresets(merged);
    setSelectedPresetId(additions[0].id);
    toast.success(
      isEn
        ? `Imported ${additions.length} preset(s)${plan.skipped ? `, skipped ${plan.skipped}` : ''}.`
        : `Đã nhập ${additions.length} preset${plan.skipped ? ` (bỏ qua ${plan.skipped} trùng lặp)` : ''}.`
    );
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await deleteAiPreset(deleteTarget.id);
    if (selectedPresetId === deleteTarget.id) {
      setSelectedPresetId(NONE_PRESET);
    }
    setDeleteTarget(null);
    toast.success(isEn ? 'Deleted preset.' : 'Đã xóa preset.');
  };

  const handleResetDefaults = async () => {
    const seeded = await resetAiPresetsToDefault();
    setSelectedPresetId(seeded[0]?.id || NONE_PRESET);
    toast.success(isEn ? 'Restored default presets.' : 'Đã khôi phục bộ preset mặc định.');
  };

  const presetMenuItems: DropdownActionItem[] = [
    {
      id: 'new',
      label: isEn ? 'New preset' : 'Tạo preset mới',
      icon: Plus,
      onClick: () => {
        setEditingPreset(null);
        setPresetModalOpen(true);
      },
    },
    {
      id: 'edit',
      label: isEn ? 'Edit selected preset' : 'Chỉnh sửa preset đang chọn',
      icon: Pencil,
      disabled: !selectedPreset,
      onClick: () => {
        if (!selectedPreset) return;
        setEditingPreset(selectedPreset);
        setPresetModalOpen(true);
      },
    },
    {
      id: 'duplicate',
      label: isEn ? 'Duplicate preset' : 'Nhân bản preset',
      icon: FilePlus2,
      disabled: !selectedPreset,
      onClick: () => void handleDuplicatePreset(),
    },
    {
      id: 'import',
      label: isEn ? 'Import JSON presets' : 'Nhập tệp presets.json',
      icon: Upload,
      onClick: () => bulkImportRef.current?.click(),
    },
    {
      id: 'export-one',
      label: isEn ? 'Export selected JSON' : 'Xuất preset đang chọn',
      icon: Download,
      disabled: !selectedPreset,
      onClick: handleExportSelected,
    },
    {
      id: 'export-all',
      label: isEn ? 'Export all presets' : 'Xuất toàn bộ preset',
      icon: Download,
      disabled: presets.length === 0,
      onClick: handleExportAll,
    },
    {
      id: 'reset',
      label: isEn ? 'Restore default presets' : 'Khôi phục preset mặc định',
      icon: RotateCcw,
      onClick: () => void handleResetDefaults(),
    },
    {
      id: 'delete',
      label: isEn ? 'Delete preset' : 'Xóa preset đang chọn',
      icon: Trash2,
      danger: true,
      disabled: !selectedPreset,
      onClick: () => {
        if (selectedPreset) setDeleteTarget(selectedPreset);
      },
    },
  ];

  const handleStop = () => {
    cancelRef.current = true;
    abortControllerRef.current?.abort();
  };

  const handleRun = async () => {
    const isBatchMode = Boolean(getBatches);
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setBusy(true);
    setError(null);
    setBatchWarnings([]);
    setResult(null);
    setFileResults([]);
    setActiveModalFileId(null);
    cancelRef.current = false;

    progressCeilingRef.current = 18;
    setRunProgress({
      phase: 'preparing',
      totalFiles: 1,
      completedFiles: 0,
      currentLabel: isEn ? 'Preparing input...' : 'Đang chuẩn bị dữ liệu đầu vào...',
      stageText: isEn ? 'Preparing input' : 'Đang chuẩn bị',
      percent: 4,
    });
    await yieldFrame();

    try {
      const batches: AiPromptBatch[] = getBatches
        ? await getBatches((status) => {
            setRunProgress((prev) => ({
              ...prev,
              phase: 'preparing',
              currentLabel: status,
              stageText: isEn ? 'Preparing files' : 'Đang đọc tệp',
              percent: Math.max(prev.percent, 8),
            }));
          })
        : getPayload
        ? [{ label: 'Input', ...(await getPayload()) }]
        : [{ label: 'Input' }];

      if (batches.length === 0) {
        throw new Error(
          isEn ? 'No input content to process.' : 'Chưa có dữ liệu đầu vào để xử lý.'
        );
      }

      const presetCsvTpl = selectedPreset?.csvTemplate;
      const useStructuredProductCsv =
        effectiveOutputFormat === 'csv' &&
        (presetCsvTpl?.mode === 'product-25' ||
          (!presetCsvTpl && looksLikeProductSample(selectedPreset?.sample)));
      const useStructuredCustomCsv =
        effectiveOutputFormat === 'csv' && presetCsvTpl?.mode === 'custom';
      const useStructuredJsonToCsv = useStructuredProductCsv || useStructuredCustomCsv;

      const usedFilenames = new Set<string>();
      const warnings: string[] = [];

      let lastModelUsed = effectiveModel;
      let lastProviderName = effectiveProvider?.name || 'Google Gemini';
      let producedDoneCount = 0;
      let completedSourceFiles = 0;
      let wasStopped = false;

      const totalFiles = batches.length;
      setRunProgress({
        phase: 'preparing',
        totalFiles,
        completedFiles: 0,
        currentLabel: batches[0]?.label || '',
        stageText: isEn ? 'Starting extraction' : 'Bắt đầu xử lý',
        percent: 6,
      });

      for (let i = 0; i < totalFiles; i++) {
        if (cancelRef.current || controller.signal.aborted) {
          wasStopped = true;
          warnings.push(
            isEn
              ? `Stopped after ${completedSourceFiles}/${totalFiles} file(s).`
              : `Đã dừng sau ${completedSourceFiles}/${totalFiles} tệp.`
          );
          break;
        }

        const sourceBatch = batches[i];
        const fileStartPct = Math.round((i / totalFiles) * 100);
        const fileEndPct = Math.round(((i + 1) / totalFiles) * 100);
        const fileBand = Math.max(2, fileEndPct - fileStartPct);

        let expandedBatches: AiPromptBatch[];
        if (sourceBatch.prepare) {
          const prepStart = Math.max(4, fileStartPct + Math.round(fileBand * 0.06));
          progressCeilingRef.current = Math.min(96, fileStartPct + Math.round(fileBand * 0.25));
          setRunProgress({
            phase: 'preparing',
            totalFiles,
            completedFiles: completedSourceFiles,
            currentLabel: sourceBatch.label,
            stageText: isEn
              ? `Reading file ${i + 1}/${totalFiles}`
              : `Đang đọc tệp ${i + 1}/${totalFiles}`,
            percent: prepStart,
          });
          await yieldFrame();

          try {
            expandedBatches = await sourceBatch.prepare((stepMsg) => {
              setRunProgress((prev) => ({
                ...prev,
                phase: 'preparing',
                currentLabel: stepMsg,
                stageText: isEn
                  ? `Rendering file ${i + 1}/${totalFiles}`
                  : `Đang đọc trang (${i + 1}/${totalFiles})`,
              }));
            });
          } catch (prepErr) {
            const prepMsg = prepErr instanceof Error ? prepErr.message : String(prepErr);
            warnings.push(`${sourceBatch.label}: ${prepMsg}`);
            if (isBatchMode) {
              const targetExt = getFileExtensionForFormat(
                effectiveOutputFormat === 'auto' ? 'text' : effectiveOutputFormat
              ).ext;
              setFileResults((prev) => [
                ...prev,
                {
                  id: `res-${crypto.randomUUID().slice(0, 8)}`,
                  sourceLabel: sourceBatch.label,
                  outputFilename: buildOutputFilename(sourceBatch.label, targetExt, usedFilenames),
                  outputText: '',
                  format: effectiveOutputFormat,
                  status: 'error',
                  detail: prepMsg,
                  modelUsed: lastModelUsed,
                  providerName: lastProviderName,
                },
              ]);
            }
            completedSourceFiles += 1;
            if (totalFiles === 1) throw prepErr;
            continue;
          }
        } else {
          expandedBatches = [sourceBatch];
        }

        const subTotal = Math.max(1, expandedBatches.length);

        for (let subIdx = 0; subIdx < expandedBatches.length; subIdx++) {
          if (cancelRef.current || controller.signal.aborted) {
            wasStopped = true;
            break;
          }

          const batch = expandedBatches[subIdx];
          const subStartPct = Math.max(
            8,
            Math.round(fileStartPct + ((subIdx + 0.12) / subTotal) * fileBand)
          );
          const subCeilingPct = Math.min(
            96,
            Math.round(fileStartPct + ((subIdx + 0.88) / subTotal) * fileBand)
          );
          progressCeilingRef.current = Math.max(subStartPct + 3, subCeilingPct);

          setRunProgress({
            phase: 'extracting',
            totalFiles,
            completedFiles: completedSourceFiles,
            currentLabel: batch.label,
            stageText:
              subTotal > 1
                ? isEn
                  ? `AI extracting file ${i + 1}/${totalFiles} · page ${subIdx + 1}/${subTotal}`
                  : `Đang trích xuất AI tệp ${i + 1}/${totalFiles} · trang ${subIdx + 1}/${subTotal}`
                : isEn
                ? `AI extracting ${i + 1}/${totalFiles}`
                : `Đang trích xuất AI ${i + 1}/${totalFiles}`,
            percent: subStartPct,
          });
          await yieldFrame();

          const effectivePromptForBatch = useStructuredJsonToCsv
            ? buildPdfToCsvPrompt({
                mode: useStructuredProductCsv ? 'product-25' : 'custom',
                customTemplate: presetCsvTpl
                  ? {
                      mode: presetCsvTpl.mode,
                      name: presetCsvTpl.name || 'template.csv',
                      headers: presetCsvTpl.headers,
                      sampleRows: presetCsvTpl.sampleRows || [],
                      detectedExtraTags: presetCsvTpl.extraTags,
                    }
                  : null,
                extraInstruction: prompt,
                pageLabel: batch.label,
              })
            : prompt;

          try {
            const res = await executeAiPrompt({
              aiProviders,
              providerId: effectiveProvider?.id,
              model: effectiveModel,
              task,
              prompt: effectivePromptForBatch,
              text: batch.text,
              images: batch.images,
              preset:
                selectedPreset && useStructuredJsonToCsv
                  ? { ...selectedPreset, outputFormat: 'json' }
                  : selectedPreset,
              outputFormat: useStructuredJsonToCsv ? 'json' : outputFormat,
              isOnline,
              signal: controller.signal,
              jobLabel: `${title || 'AI Prompt'}${selectedPreset ? ` · ${selectedPreset.name}` : ''}`,
              inputSummary:
                batch.inputSummary || batch.label || selectedPreset?.name || prompt.slice(0, 60),
              onDataChanged:
                i === totalFiles - 1 && subIdx === expandedBatches.length - 1
                  ? onDataChanged
                  : undefined,
            });

            lastModelUsed = res.modelUsed;
            lastProviderName = res.providerName;

            // Compute this page/file's OWN isolated output
            let pageOutputText = res.outputText;
            let pageFormat: AiPresetOutputFormat = res.format;
            let pageStatus: 'done' | 'empty' = 'done';
            let pageDetail: string | undefined;
            let pageRowCount: number | undefined;
            let pageColCount: number | undefined;

            if (useStructuredProductCsv) {
              pageFormat = 'csv';
              const { products } = parseAiExtractedJson(res.outputText);
              if (products.length === 0) {
                pageStatus = 'empty';
                const snippet = res.outputText.replace(/\s+/g, ' ').slice(0, 90);
                pageDetail = `${
                  isEn ? 'No products detected' : 'Không tìm thấy sản phẩm nào'
                }${snippet ? ` (AI: ${snippet})` : ''}`;
                warnings.push(`${batch.label}: ${pageDetail}.`);
              } else {
                const extraTags =
                  presetCsvTpl?.extraTags ||
                  (selectedPreset?.name.toLowerCase().includes('hòa phát')
                    ? ['hoa-phat', 'the-one']
                    : []);
                const rows = productsToCsvRows(products, {
                  categories: selectedPreset?.categories || [],
                  extraTags,
                  status: presetCsvTpl?.status || 'published',
                  manageStock: presetCsvTpl?.manageStock || '1',
                  startNo: 1,
                });
                pageOutputText = serializeCsvWithBom(PRODUCT_CSV_COLUMNS, rows);
                pageRowCount = rows.length;
                pageColCount = PRODUCT_CSV_COLUMNS.length;
                producedDoneCount += 1;
              }
            } else if (useStructuredCustomCsv && presetCsvTpl) {
              pageFormat = 'csv';
              const { rows } = parseAiExtractedJson(res.outputText);
              if (rows.length === 0) {
                pageStatus = 'empty';
                const snippet = res.outputText.replace(/\s+/g, ' ').slice(0, 90);
                pageDetail = `${
                  isEn ? 'No rows detected' : 'Không tìm thấy dòng dữ liệu nào'
                }${snippet ? ` (AI: ${snippet})` : ''}`;
                warnings.push(`${batch.label}: ${pageDetail}.`);
              } else {
                const normalized = rows.map((r) => {
                  const mapped: Record<string, string> = {};
                  for (const h of presetCsvTpl.headers) mapped[h] = r[h] ?? '';
                  return mapped;
                });
                const finalRows = renumberNoColumn(normalized, presetCsvTpl.headers);
                pageOutputText = serializeCsvWithBom(presetCsvTpl.headers, finalRows);
                pageRowCount = finalRows.length;
                pageColCount = presetCsvTpl.headers.length;
                producedDoneCount += 1;
              }
            } else if (effectiveOutputFormat === 'csv') {
              pageFormat = 'csv';
              const cleanedCsv = res.outputText
                .trim()
                .replace(/^```(?:csv)?\s*/i, '')
                .replace(/\s*```$/i, '')
                .trim();
              const parsed = parseCsvText(cleanedCsv);
              if (parsed.headers.length > 0 && parsed.rows.length > 0) {
                const finalRows = renumberNoColumn(parsed.rows, parsed.headers);
                pageOutputText = serializeCsvWithBom(parsed.headers, finalRows);
                pageRowCount = finalRows.length;
                pageColCount = parsed.headers.length;
                producedDoneCount += 1;
              } else {
                pageOutputText = cleanedCsv || res.outputText;
                if (pageOutputText) {
                  producedDoneCount += 1;
                } else {
                  pageStatus = 'empty';
                  pageDetail = isEn ? 'Empty CSV response' : 'AI trả về dữ liệu trống';
                }
              }
            } else if (effectiveOutputFormat === 'json') {
              pageFormat = 'json';
              const cleaned = res.outputText
                .trim()
                .replace(/^```(?:json)?\s*/i, '')
                .replace(/\s*```$/i, '')
                .trim();
              try {
                const parsed = JSON.parse(cleaned);
                pageOutputText = JSON.stringify(parsed, null, 2);
                if (Array.isArray(parsed)) {
                  pageRowCount = parsed.length;
                }
              } catch {
                pageOutputText = cleaned || res.outputText;
              }
              if (pageOutputText) {
                producedDoneCount += 1;
              } else {
                pageStatus = 'empty';
                pageDetail = isEn ? 'Empty response' : 'AI trả về dữ liệu trống';
              }
            } else {
              if (pageOutputText) {
                producedDoneCount += 1;
              } else {
                pageStatus = 'empty';
                pageDetail = isEn ? 'Empty response' : 'AI trả về dữ liệu trống';
              }
            }

            if (isBatchMode) {
              const targetExt = getFileExtensionForFormat(pageFormat).ext;
              const outName = buildOutputFilename(batch.label, targetExt, usedFilenames);
              const item: AiBatchFileResult = {
                id: `res-${crypto.randomUUID().slice(0, 8)}`,
                sourceLabel: batch.label,
                outputFilename: outName,
                outputText: pageOutputText,
                format: pageFormat,
                status: pageStatus,
                detail: pageDetail,
                rowCount: pageRowCount,
                colCount: pageColCount,
                modelUsed: lastModelUsed,
                providerName: lastProviderName,
              };
              setFileResults((prev) => [...prev, item]);
            } else {
              const singleFormat: AiPresetOutputFormat =
                pageStatus === 'empty' && useStructuredJsonToCsv ? 'json' : pageFormat;
              setResult({
                outputText: pageOutputText,
                modelUsed: lastModelUsed,
                providerName: lastProviderName,
                format: singleFormat,
              });
              setResultViewMode(
                singleFormat === 'csv' && (pageRowCount || 0) > 0 ? 'table' : 'raw'
              );
            }

            const subDonePct = Math.min(
              99,
              Math.round(fileStartPct + ((subIdx + 1) / subTotal) * fileBand)
            );
            setRunProgress((prev) => ({
              ...prev,
              percent: Math.max(prev.percent, subDonePct),
            }));
          } catch (batchErr) {
            if (cancelRef.current || controller.signal.aborted) {
              wasStopped = true;
              break;
            }
            const msg = batchErr instanceof Error ? batchErr.message : String(batchErr);
            warnings.push(`${batch.label}: ${msg}`);

            if (isBatchMode) {
              const targetExt = getFileExtensionForFormat(
                effectiveOutputFormat === 'auto' ? 'text' : effectiveOutputFormat
              ).ext;
              setFileResults((prev) => [
                ...prev,
                {
                  id: `res-${crypto.randomUUID().slice(0, 8)}`,
                  sourceLabel: batch.label,
                  outputFilename: buildOutputFilename(batch.label, targetExt, usedFilenames),
                  outputText: '',
                  format: effectiveOutputFormat,
                  status: 'error',
                  detail: msg,
                  modelUsed: lastModelUsed,
                  providerName: lastProviderName,
                },
              ]);
            }

            if (!isBatchMode || (totalFiles === 1 && expandedBatches.length === 1)) {
              if (!isBatchMode) throw batchErr;
            }
            if (/401|403|429|AUTH|QUOTA|hạn mức|khóa/i.test(msg)) {
              throw batchErr;
            }
          }
        }

        if (wasStopped) {
          warnings.push(
            isEn
              ? `Stopped after ${completedSourceFiles}/${totalFiles} file(s).`
              : `Đã dừng sau ${completedSourceFiles}/${totalFiles} tệp.`
          );
          break;
        }

        completedSourceFiles += 1;
        setRunProgress({
          phase: 'extracting',
          totalFiles,
          completedFiles: completedSourceFiles,
          currentLabel: sourceBatch.label,
          stageText: isEn
            ? `Completed ${completedSourceFiles}/${totalFiles} file(s)`
            : `Đã xong ${completedSourceFiles}/${totalFiles} tệp`,
          percent: Math.min(99, Math.round((completedSourceFiles / totalFiles) * 100)),
        });
      }

      setBatchWarnings(warnings);
      setRunProgress({
        phase: wasStopped ? 'stopped' : 'completed',
        totalFiles,
        completedFiles: completedSourceFiles,
        currentLabel: '',
        stageText: wasStopped
          ? isEn
            ? `Stopped (${completedSourceFiles}/${totalFiles})`
            : `Đã dừng (${completedSourceFiles}/${totalFiles})`
          : isEn
          ? `Completed ${completedSourceFiles}/${totalFiles} file(s)`
          : `Hoàn tất ${completedSourceFiles}/${totalFiles} tệp`,
        percent: wasStopped
          ? Math.round((completedSourceFiles / Math.max(1, totalFiles)) * 100)
          : 100,
      });

      if (onDataChanged) await onDataChanged();

      if (wasStopped) {
        toast.info(
          isEn
            ? `Stopped after ${completedSourceFiles}/${totalFiles} file(s).`
            : `Đã dừng sau ${completedSourceFiles}/${totalFiles} tệp.`
        );
      } else if (producedDoneCount === 0 && warnings.length > 0) {
        toast.warning(
          isEn
            ? 'No structured rows were extracted. Click any file to inspect details or try another model.'
            : 'Chưa trích xuất được dữ liệu chuẩn. Nhấn vào từng tệp để xem chi tiết hoặc thử model khác.'
        );
      } else {
        toast.success(
          isBatchMode
            ? isEn
              ? `Processed ${completedSourceFiles} file(s) with ${lastModelUsed}`
              : `Đã xử lý ${completedSourceFiles} tệp với ${lastModelUsed}`
            : isEn
            ? `Processed with ${lastModelUsed}`
            : `Đã xử lý thành công với ${lastModelUsed}`
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : isEn
          ? 'AI request failed.'
          : 'Không thể xử lý yêu cầu AI.';
      setError(msg);
      setRunProgress((prev) => ({
        ...prev,
        phase: 'error',
        stageText: isEn ? 'Error occurred' : 'Gặp lỗi khi xử lý',
      }));
    } finally {
      abortControllerRef.current = null;
      setBusy(false);
    }
  };

  const openFileModal = (item: AiBatchFileResult) => {
    setActiveModalFileId(item.id);
    setModalCopied(false);
    setModalViewMode(item.format === 'csv' && (item.rowCount || 0) > 0 ? 'table' : 'raw');
  };

  const handleDownloadFileResult = (item: AiBatchFileResult) => {
    if (!item.outputText) return;
    downloadTextAsFile(item.outputText, item.outputFilename, item.format);
  };

  const handleDownloadAllZip = async () => {
    if (doneFileResults.length === 0) return;
    try {
      const zipFiles = doneFileResults.map((item) => {
        const { ext, mime } = getFileExtensionForFormat(item.format);
        const content =
          ext === 'csv' && !item.outputText.startsWith('\uFEFF')
            ? `\uFEFF${item.outputText}`
            : item.outputText;
        return {
          filename: item.outputFilename,
          blob: new Blob([content], { type: mime }),
        };
      });
      const zipBlob = await packageFilesAsZip(zipFiles);
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tm-ai-extract-${zipFiles.length}-files.zip`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);
      toast.success(
        isEn
          ? `Downloaded ZIP (${zipFiles.length} files).`
          : `Đã tải tệp ZIP gồm ${zipFiles.length} tệp kết quả.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'ZIP export failed');
    }
  };

  const handleDownloadMergedCsv = () => {
    if (doneCsvFileResults.length === 0) return;
    let headers: string[] = [];
    const mergedRows: Record<string, string>[] = [];
    for (const item of doneCsvFileResults) {
      const parsed = parseCsvText(item.outputText);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) continue;
      if (headers.length === 0) headers = parsed.headers;
      mergedRows.push(...parsed.rows);
    }
    if (headers.length === 0 || mergedRows.length === 0) return;
    const finalCsv = serializeCsvWithBom(headers, renumberNoColumn(mergedRows, headers));
    downloadTextAsFile(finalCsv, `tm-ai-merged-${doneCsvFileResults.length}-files.csv`, 'csv');
  };

  const handleSaveAllToLibrary = async () => {
    if (!onApplyResult || doneFileResults.length === 0) return;
    setSavingAll(true);
    try {
      for (const item of doneFileResults) {
        await onApplyResult({
          outputText: item.outputText,
          modelUsed: item.modelUsed,
          providerName: item.providerName,
          format: item.format,
          suggestedFilename: item.outputFilename,
        });
      }
      toast.success(
        isEn
          ? `Saved ${doneFileResults.length} file(s) to Library.`
          : `Đã lưu ${doneFileResults.length} tệp vào Thư viện.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingAll(false);
    }
  };

  const handleCopyModalFile = async () => {
    if (!activeModalFile?.outputText) return;
    try {
      await navigator.clipboard.writeText(activeModalFile.outputText.replace(/^\uFEFF/, ''));
      setModalCopied(true);
      toast.success(isEn ? 'Copied file content.' : `Đã sao chép ${activeModalFile.outputFilename}.`);
      window.setTimeout(() => setModalCopied(false), 1800);
    } catch {
      toast.error(isEn ? 'Copy failed.' : 'Không thể sao chép.');
    }
  };

  const handleSaveModalFile = async () => {
    if (!onApplyResult || !activeModalFile?.outputText) return;
    setSavingModalFile(true);
    try {
      await onApplyResult({
        outputText: activeModalFile.outputText,
        modelUsed: activeModalFile.modelUsed,
        providerName: activeModalFile.providerName,
        format: activeModalFile.format,
        suggestedFilename: activeModalFile.outputFilename,
      });
      toast.success(
        isEn
          ? `Saved ${activeModalFile.outputFilename} to Library.`
          : `Đã lưu ${activeModalFile.outputFilename} vào Thư viện.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Save failed');
    } finally {
      setSavingModalFile(false);
    }
  };

  const handleCopyResult = async () => {
    if (!result?.outputText) return;
    try {
      await navigator.clipboard.writeText(result.outputText.replace(/^\uFEFF/, ''));
      setCopied(true);
      toast.success(isEn ? 'Copied result.' : 'Đã sao chép kết quả AI.');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(isEn ? 'Copy failed.' : 'Không thể sao chép.');
    }
  };

  const handleDownloadResult = () => {
    if (!result?.outputText) return;
    const { ext } = getFileExtensionForFormat(result.format);
    downloadTextAsFile(
      result.outputText,
      result.suggestedFilename || `tm-ai-result-${Date.now()}.${ext}`,
      result.format
    );
  };

  const providerModels = effectiveProvider?.models?.length
    ? effectiveProvider.models
    : [effectiveModel];

  return (
    <div className="glass-surface rounded-xl overflow-hidden min-w-0">
      {/* Header */}
      <div
        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
          !collapsed ? 'border-b border-slate-200/80 dark:border-white/[0.06]' : ''
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-blue-600/12 dark:bg-blue-500/18 text-blue-600 dark:text-blue-400">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {title || (isEn ? 'AI Prompt & Presets' : 'Xử lý AI với Prompt & Presets')}
            </h3>
            {subtitle && !collapsed && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {selectedPreset && (
            <span className="hidden sm:inline-flex items-center gap-1 rounded-md border border-blue-500/20 bg-blue-500/8 px-2 py-0.5 text-[10px] text-blue-700 dark:text-blue-300 max-w-[160px] truncate">
              {selectedPreset.name}
            </span>
          )}
          {collapsible && (
            <CompactButton
              variant="ghost"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand AI panel' : 'Collapse AI panel'}
            >
              {collapsed ? (
                <>
                  <ChevronDown className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Open AI' : 'Mở AI'}</span>
                </>
              ) : (
                <>
                  <ChevronUp className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Hide' : 'Thu gọn'}</span>
                </>
              )}
            </CompactButton>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className={compact ? 'p-3 space-y-3' : 'p-4 space-y-3.5'}>
          {/* Row 1: Preset selector (wider) + Output format */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-8 min-w-0 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {isEn ? 'Preset configuration' : 'Cấu hình Preset'}
                </label>
                <span className="text-[10px] text-slate-400 font-mono-tabular">
                  {presets.length}/{PRESET_MAX_COUNT}
                </span>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="min-w-0 flex-1">
                  <AppSelect
                    value={effectivePresetValue}
                    onValueChange={handleSelectPreset}
                    aria-label={isEn ? 'Select AI Preset' : 'Chọn Preset AI'}
                  >
                    <option value={NONE_PRESET}>
                      {isEn ? 'Default (no preset)' : 'Mặc định (không dùng preset)'}
                    </option>
                    {sortedPresets.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </AppSelect>
                </div>
                <CompactButton
                  variant="secondary"
                  onClick={() => {
                    setEditingPreset(null);
                    setPresetModalOpen(true);
                  }}
                  title={isEn ? 'New preset' : 'Tạo preset mới'}
                >
                  <Plus className="h-3.5 w-3.5" />
                </CompactButton>
                <DropdownActions
                  items={presetMenuItems}
                  label={isEn ? 'Preset actions' : 'Thao tác preset'}
                />
                <input
                  ref={bulkImportRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleBulkImport}
                />
              </div>
            </div>

            <div className="sm:col-span-4 min-w-0 space-y-1">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                {isEn ? 'Output format' : 'Định dạng đầu ra'}
              </label>
              <AppSelect
                value={outputFormat}
                onValueChange={(v) => setOutputFormat(v as AiPresetOutputFormat)}
                aria-label={isEn ? 'Output format' : 'Định dạng đầu ra'}
              >
                <option value="auto">{isEn ? 'Auto' : 'Tự động'}</option>
                <option value="csv">{isEn ? 'CSV (Excel Table)' : 'CSV (Bảng Excel)'}</option>
                <option value="json">JSON</option>
                <option value="markdown">Markdown</option>
                <option value="text">{isEn ? 'Plain Text' : 'Văn bản thuần'}</option>
                <option value="html">HTML</option>
              </AppSelect>
            </div>
          </div>

          {/* Row 2: AI Provider + Model (spacious 2-column row so names never clip) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                {isEn ? 'AI Provider' : 'Nhà cung cấp AI'}
              </label>
              <AppSelect
                value={effectiveProvider?.id || ''}
                onValueChange={(nextProvId) => {
                  setProviderId(nextProvId);
                  const found = aiProviders.find((p) => p.id === nextProvId);
                  setSelectedModel(found?.selectedModel || found?.models?.[0] || '');
                }}
                aria-label="AI Provider"
              >
                {aiProviders.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </AppSelect>
            </div>

            <div className="min-w-0 space-y-1">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                Model
              </label>
              <AppSelect
                value={effectiveModel}
                onValueChange={setSelectedModel}
                aria-label="AI Model"
              >
                {providerModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          {/* Active preset compact summary bar */}
          {selectedPreset && (
            <div className="rounded-md border border-blue-500/20 bg-blue-500/[0.04] dark:bg-blue-500/[0.07] px-3 py-2 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5 min-w-0 text-[11px]">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="font-medium text-slate-800 dark:text-slate-100 truncate max-w-[200px] sm:max-w-[260px]">
                    {selectedPreset.name}
                  </span>
                  <span className="rounded border border-slate-200/80 dark:border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600 dark:text-slate-300">
                    {effectiveOutputFormat}
                  </span>
                  {selectedPreset.categories && selectedPreset.categories.length > 0 && (
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                      <FolderTree className="h-3 w-3" />
                      {selectedPreset.categories.length}
                    </span>
                  )}
                  {selectedPreset.csvTemplate && (
                    <span className="inline-flex items-center gap-1 rounded border border-blue-500/20 bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                      <FileSpreadsheet className="h-3 w-3" />
                      {selectedPreset.csvTemplate.headers.length} {isEn ? 'cols' : 'cột CSV'}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <CompactButton
                    variant="ghost"
                    onClick={() => setShowPresetDetails((v) => !v)}
                  >
                    <span>
                      {showPresetDetails
                        ? isEn
                          ? 'Hide'
                          : 'Ẩn'
                        : isEn
                        ? 'Rules'
                        : 'Quy tắc'}
                    </span>
                  </CompactButton>
                  <CompactButton
                    variant="ghost"
                    onClick={() => {
                      setEditingPreset(selectedPreset);
                      setPresetModalOpen(true);
                    }}
                  >
                    <Pencil className="h-3 w-3" />
                    <span>{isEn ? 'Edit' : 'Sửa'}</span>
                  </CompactButton>
                </div>
              </div>
              {showPresetDetails && (
                <div className="space-y-1.5 pt-1 border-t border-blue-500/15 text-[11px] text-slate-600 dark:text-slate-300">
                  {selectedPreset.description && (
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {selectedPreset.description}
                    </p>
                  )}
                  {selectedPreset.csvTemplate && (
                    <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 break-all">
                      CSV ({selectedPreset.csvTemplate.headers.length}):{' '}
                      {selectedPreset.csvTemplate.headers.join(', ')}
                    </p>
                  )}
                  {selectedPreset.sample && (
                    <pre className="max-h-32 overflow-auto rounded-md border border-slate-200/70 dark:border-white/[0.08] bg-white/75 dark:bg-slate-950/75 p-2 font-mono text-[10px] text-slate-700 dark:text-slate-300">
                      {selectedPreset.sample}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Quick Prompt Suggestions */}
          {quickPrompts.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              {quickPrompts.map((item, idx) => (
                <CompactButton
                  key={`${item.label}-${idx}`}
                  variant="secondary"
                  onClick={() => {
                    setPrompt(item.prompt);
                    if (item.outputFormat) setOutputFormat(item.outputFormat);
                  }}
                >
                  <Sparkles className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                  <span>{item.label}</span>
                </CompactButton>
              ))}
            </div>
          )}

          {/* Custom Prompt Input Form */}
          <TextArea
            label={isEn ? 'Prompt instruction' : 'Nhập yêu cầu (Prompt)'}
            placeholder={
              placeholder ||
              (isEn
                ? 'Type what you want AI to do (optional if a preset with rules is selected)...'
                : 'Nhập yêu cầu xử lý cho AI (có thể để trống nếu đã chọn Preset có sẵn hướng dẫn)...')
            }
            rows={compact ? 2 : 3}
            maxLength={4000}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
          />

          {/* Run Action Bar (responsive mobile-first stacking) */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {effectiveProvider
                ? `${effectiveProvider.name} · ${effectiveModel}`
                : 'Google Gemini'}
            </span>
            <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
              {prompt && !busy && (
                <CompactButton variant="ghost" onClick={() => setPrompt('')}>
                  {isEn ? 'Clear prompt' : 'Xóa prompt'}
                </CompactButton>
              )}
              {busy && (
                <CompactButton variant="danger" onClick={handleStop}>
                  <Square className="h-3 w-3" />
                  <span>{isEn ? 'Stop' : 'Dừng'}</span>
                </CompactButton>
              )}
              <CompactButton
                variant="primary"
                size="md"
                onClick={handleRun}
                disabled={busy || (!prompt.trim() && !selectedPreset?.description?.trim())}
                className="w-full sm:w-auto"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>
                  {busy
                    ? isEn
                      ? 'Processing with AI...'
                      : 'Đang xử lý với AI...'
                    : runLabel || (isEn ? 'Run with AI' : 'Chạy xử lý AI')}
                </span>
              </CompactButton>
            </div>
          </div>

          {/* Live Animated Progress Panel */}
          {runProgress.phase !== 'idle' && (
            <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/75 dark:bg-slate-900/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 dark:text-blue-400 shrink-0" />
                  ) : runProgress.phase === 'error' ? (
                    <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                  ) : runProgress.phase === 'stopped' || batchWarnings.length > 0 ? (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <p className="font-medium text-slate-800 dark:text-slate-100 truncate">
                      {runProgress.stageText}
                    </p>
                    {runProgress.currentLabel && (
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {runProgress.currentLabel}
                      </p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono-tabular">
                  {busy && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {formatElapsed(elapsedSec)}
                    </span>
                  )}
                  {runProgress.totalFiles > 1 && (
                    <span className="text-[10px] text-slate-500 dark:text-slate-400">
                      {runProgress.completedFiles}/{runProgress.totalFiles}
                    </span>
                  )}
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      runProgress.phase === 'error'
                        ? 'bg-red-500/12 text-red-700 dark:text-red-300'
                        : runProgress.phase === 'completed'
                        ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                        : runProgress.phase === 'stopped'
                        ? 'bg-amber-500/12 text-amber-700 dark:text-amber-300'
                        : 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {Math.round(Math.min(100, Math.max(0, runProgress.percent)))}%
                  </span>
                </div>
              </div>

              <div className="relative h-2 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                <motion.div
                  className={`relative h-full rounded-full ${
                    runProgress.phase === 'error'
                      ? 'bg-red-500'
                      : runProgress.phase === 'completed'
                      ? batchWarnings.length > 0
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                      : runProgress.phase === 'stopped'
                      ? 'bg-amber-500'
                      : 'bg-blue-600 dark:bg-blue-500'
                  }`}
                  initial={{ width: '0%' }}
                  animate={{
                    width: `${Math.min(100, Math.max(2, runProgress.percent))}%`,
                  }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                >
                  {busy && (
                    <motion.div
                      className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent"
                      initial={{ x: '-100%' }}
                      animate={{ x: '200%' }}
                      transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
                    />
                  )}
                </motion.div>
              </div>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-300/80 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 p-2.5 text-xs text-red-700 dark:text-red-300">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span className="leading-relaxed break-words">{error}</span>
            </div>
          )}

          {/* Batch Warnings (only show standalone warnings when not already shown per file in batch list) */}
          {batchWarnings.length > 0 && fileResults.length === 0 && (
            <div className="rounded-md border border-amber-300/80 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/25 p-2.5 text-[11px] text-amber-800 dark:text-amber-200 space-y-0.5 max-h-28 overflow-y-auto">
              {batchWarnings.map((w, idx) => (
                <p key={idx} className="break-words">
                  • {w}
                </p>
              ))}
            </div>
          )}

          {/* Per-File Result List (Batch / File Mode — detail data opens inside Modal) */}
          {getBatches && fileResults.length > 0 && (
            <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/75 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.06] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/55">
                <div className="flex flex-wrap items-center gap-2 min-w-0 text-[11px]">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {isEn ? 'Results by file' : 'Kết quả theo tệp'}
                  </span>
                  <span className="rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 font-mono-tabular text-[10px] text-emerald-700 dark:text-emerald-300">
                    {doneFileResults.length}/{fileResults.length}
                  </span>
                  {totalExtractedRows > 0 && (
                    <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                      {totalExtractedRows} {isEn ? 'rows' : 'dòng'}
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {doneFileResults.length > 1 && (
                    <CompactButton variant="primary" onClick={handleDownloadAllZip}>
                      <Archive className="h-3.5 w-3.5" />
                      <span>
                        {isEn
                          ? `ZIP (${doneFileResults.length})`
                          : `Tải ZIP (${doneFileResults.length})`}
                      </span>
                    </CompactButton>
                  )}
                  {doneCsvFileResults.length > 1 && (
                    <CompactButton variant="secondary" onClick={handleDownloadMergedCsv}>
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Merged CSV' : 'Gộp 1 CSV'}</span>
                    </CompactButton>
                  )}
                  {onApplyResult && doneFileResults.length > 0 && (
                    <CompactButton
                      variant="secondary"
                      onClick={handleSaveAllToLibrary}
                      disabled={savingAll}
                    >
                      {savingAll ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {doneFileResults.length > 1
                          ? isEn
                            ? 'Save all'
                            : 'Lưu tất cả'
                          : applyLabel || (isEn ? 'Save to Library' : 'Lưu vào Thư viện')}
                      </span>
                    </CompactButton>
                  )}
                </div>
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70">
                {fileResults.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-slate-50/90 dark:hover:bg-slate-900/50 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openFileModal(item)}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left focus:outline-none"
                    >
                      {item.status === 'done' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      ) : item.status === 'empty' ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          <span className="font-mono-tabular text-slate-400 mr-1.5">
                            {idx + 1}.
                          </span>
                          {item.outputFilename}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          <span>{item.sourceLabel}</span>
                          {item.status === 'done' && item.rowCount !== undefined && item.colCount !== undefined ? (
                            <span className="font-mono-tabular ml-1.5 text-emerald-700 dark:text-emerald-400">
                              · {item.rowCount} {isEn ? 'rows' : 'dòng'} × {item.colCount}{' '}
                              {isEn ? 'cols' : 'cột'}
                            </span>
                          ) : item.status === 'done' && item.rowCount !== undefined ? (
                            <span className="font-mono-tabular ml-1.5 text-emerald-700 dark:text-emerald-400">
                              · {item.rowCount} {isEn ? 'items' : 'mục'}
                            </span>
                          ) : item.status === 'done' ? (
                            <span className="font-mono-tabular ml-1.5 text-slate-400">
                              · {item.outputText.length.toLocaleString()} {isEn ? 'chars' : 'ký tự'}
                            </span>
                          ) : item.detail ? (
                            <span
                              className={`ml-1.5 ${
                                item.status === 'error'
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-amber-700 dark:text-amber-300'
                              }`}
                            >
                              · {item.detail}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <CompactButton
                        variant="ghost"
                        onClick={() => openFileModal(item)}
                        title={isEn ? 'View details' : 'Xem chi tiết'}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">{isEn ? 'View' : 'Xem'}</span>
                      </CompactButton>
                      {item.status === 'done' && item.outputText && (
                        <CompactButton
                          variant="secondary"
                          onClick={() => handleDownloadFileResult(item)}
                          title={`${isEn ? 'Download' : 'Tải'} ${item.outputFilename}`}
                        >
                          <Download className="h-3.5 w-3.5" />
                        </CompactButton>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Inline Result Output Panel (Single-Payload Tools Only) */}
          {!getBatches && result && (
            <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/75 overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.06] px-3 py-2 bg-slate-50/70 dark:bg-slate-900/50">
                <div className="flex flex-wrap items-center gap-2 min-w-0 text-[11px]">
                  <span className="font-medium text-emerald-700 dark:text-emerald-400">
                    {isEn ? 'AI Result' : 'Kết quả AI'}
                  </span>
                  {parsedCsvPreview && (
                    <span className="font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                      {parsedCsvPreview.rows.length} {isEn ? 'rows' : 'dòng'} ×{' '}
                      {parsedCsvPreview.headers.length} {isEn ? 'cols' : 'cột'}
                    </span>
                  )}
                  <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                    {result.modelUsed}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {parsedCsvPreview && (
                    <CompactButton
                      variant="ghost"
                      onClick={() =>
                        setResultViewMode((m) => (m === 'table' ? 'raw' : 'table'))
                      }
                    >
                      {resultViewMode === 'table' ? (
                        <>
                          <Code2 className="h-3.5 w-3.5" />
                          <span>CSV</span>
                        </>
                      ) : (
                        <>
                          <Table2 className="h-3.5 w-3.5" />
                          <span>{isEn ? 'Table' : 'Bảng'}</span>
                        </>
                      )}
                    </CompactButton>
                  )}
                  <CompactButton variant="secondary" onClick={handleCopyResult}>
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{isEn ? 'Copy' : 'Sao chép'}</span>
                  </CompactButton>
                  <CompactButton variant="secondary" onClick={handleDownloadResult}>
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {result.format === 'csv'
                        ? isEn
                          ? 'Download CSV'
                          : 'Tải CSV'
                        : isEn
                        ? 'Download'
                        : 'Tải xuống'}
                    </span>
                  </CompactButton>
                  {onAppendResult && (
                    <CompactButton variant="secondary" onClick={() => onAppendResult(result)}>
                      <Plus className="h-3.5 w-3.5" />
                      <span>{appendLabel || (isEn ? 'Append' : 'Chèn thêm')}</span>
                    </CompactButton>
                  )}
                  {onApplyResult && (
                    <CompactButton variant="primary" onClick={() => onApplyResult(result)}>
                      <Check className="h-3.5 w-3.5" />
                      <span>{applyLabel || (isEn ? 'Apply' : 'Áp dụng')}</span>
                    </CompactButton>
                  )}
                </div>
              </div>

              {resultViewMode === 'table' && parsedCsvPreview ? (
                <div className="overflow-auto max-h-80">
                  <table className="w-full border-collapse text-left text-[11px]">
                    <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        {parsedCsvPreview.headers.map((h) => (
                          <th
                            key={h}
                            className="px-2.5 py-1.5 font-mono-tabular font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap border-r border-slate-200/60 dark:border-slate-800 last:border-r-0"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                      {parsedCsvPreview.rows.slice(0, 200).map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                        >
                          {parsedCsvPreview.headers.map((h) => (
                            <td
                              key={h}
                              className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200 max-w-[240px] truncate border-r border-slate-200/40 dark:border-slate-800/60 last:border-r-0"
                              title={row[h]}
                            >
                              {row[h]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <pre className="max-h-80 overflow-auto p-3 text-xs leading-relaxed whitespace-pre-wrap break-words font-mono text-slate-800 dark:text-slate-200">
                  {result.outputText.replace(/^\uFEFF/, '')}
                </pre>
              )}
            </div>
          )}
        </div>
      )}

      {/* Per-File Result Detail Modal (Radix Portal) */}
      <Modal
        open={Boolean(activeModalFile)}
        onClose={() => setActiveModalFileId(null)}
        maxWidthClass="max-w-5xl"
        title={activeModalFile?.outputFilename || ''}
        subtitle={
          activeModalFile
            ? `${activeModalFile.sourceLabel} · ${activeModalFile.modelUsed}${
                activeModalCsv
                  ? ` · ${activeModalCsv.rows.length} ${isEn ? 'rows' : 'dòng'} × ${activeModalCsv.headers.length} ${isEn ? 'cols' : 'cột'}`
                  : ''
              }`
            : undefined
        }
        footer={
          activeModalFile && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {fileResults.length > 1 && (
                  <>
                    <CompactButton
                      variant="secondary"
                      disabled={activeModalIndex <= 0}
                      onClick={() => {
                        const prevItem = fileResults[activeModalIndex - 1];
                        if (prevItem) openFileModal(prevItem);
                      }}
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{isEn ? 'Prev' : 'Trước'}</span>
                    </CompactButton>
                    <span className="font-mono-tabular text-[11px] text-slate-500 dark:text-slate-400 px-1">
                      {activeModalIndex + 1}/{fileResults.length}
                    </span>
                    <CompactButton
                      variant="secondary"
                      disabled={activeModalIndex >= fileResults.length - 1}
                      onClick={() => {
                        const nextItem = fileResults[activeModalIndex + 1];
                        if (nextItem) openFileModal(nextItem);
                      }}
                    >
                      <span className="hidden sm:inline">{isEn ? 'Next' : 'Tiếp'}</span>
                      <ChevronRight className="h-3.5 w-3.5" />
                    </CompactButton>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {activeModalFile.outputText && (
                  <CompactButton variant="secondary" onClick={handleCopyModalFile}>
                    {modalCopied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{isEn ? 'Copy' : 'Sao chép'}</span>
                  </CompactButton>
                )}
                {onApplyResult && activeModalFile.status === 'done' && activeModalFile.outputText && (
                  <CompactButton
                    variant="secondary"
                    onClick={handleSaveModalFile}
                    disabled={savingModalFile}
                  >
                    {savingModalFile ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>{applyLabel || (isEn ? 'Save to Library' : 'Lưu vào Thư viện')}</span>
                  </CompactButton>
                )}
                {activeModalFile.outputText && (
                  <CompactButton
                    variant="primary"
                    onClick={() => handleDownloadFileResult(activeModalFile)}
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {isEn ? 'Download' : 'Tải'} {activeModalFile.outputFilename}
                    </span>
                  </CompactButton>
                )}
              </div>
            </div>
          )
        }
      >
        {activeModalFile && (
          <div className="space-y-3">
            {/* Status / View Toggle bar inside Modal */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 min-w-0">
                <FileText className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate">{activeModalFile.sourceLabel}</span>
                <span className="rounded border border-slate-200/80 dark:border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] uppercase">
                  {activeModalFile.format}
                </span>
              </div>
              {activeModalCsv && (
                <div className="flex items-center gap-1">
                  <CompactButton
                    variant={modalViewMode === 'table' ? 'primary' : 'secondary'}
                    onClick={() => setModalViewMode('table')}
                  >
                    <Table2 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Table' : 'Bảng'}</span>
                  </CompactButton>
                  <CompactButton
                    variant={modalViewMode === 'raw' ? 'primary' : 'secondary'}
                    onClick={() => setModalViewMode('raw')}
                  >
                    <Code2 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Raw CSV' : 'Dữ liệu thô'}</span>
                  </CompactButton>
                </div>
              )}
            </div>

            {activeModalFile.status !== 'done' && activeModalFile.detail && (
              <div
                className={`flex items-start gap-2 rounded-md border p-2.5 text-xs ${
                  activeModalFile.status === 'error'
                    ? 'border-red-300/80 dark:border-red-900/60 bg-red-50/80 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                    : 'border-amber-300/80 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/25 text-amber-800 dark:text-amber-200'
                }`}
              >
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span className="break-words">{activeModalFile.detail}</span>
              </div>
            )}

            {activeModalCsv && modalViewMode === 'table' ? (
              <div className="overflow-auto max-h-[56dvh] rounded-md border border-slate-200/80 dark:border-white/[0.08]">
                <table className="w-full border-collapse text-left text-[11px]">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      {activeModalCsv.headers.map((h) => (
                        <th
                          key={h}
                          className="px-2.5 py-2 font-mono-tabular font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap border-r border-slate-200/60 dark:border-slate-800 last:border-r-0"
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-slate-800/70">
                    {activeModalCsv.rows.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                      >
                        {activeModalCsv.headers.map((h) => (
                          <td
                            key={h}
                            className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200 max-w-[260px] truncate border-r border-slate-200/40 dark:border-slate-800/60 last:border-r-0"
                            title={row[h]}
                          >
                            {row[h]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : activeModalFile.outputText ? (
              <pre className="max-h-[56dvh] overflow-auto rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-slate-950/75 p-3 text-xs leading-relaxed whitespace-pre-wrap break-words font-mono text-slate-800 dark:text-slate-200">
                {activeModalFile.outputText.replace(/^\uFEFF/, '')}
              </pre>
            ) : (
              <div className="rounded-md border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'No output text was returned for this file.'
                  : 'Không có nội dung đầu ra cho tệp này.'}
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Create / Edit Preset Modal */}
      <AiPresetModal
        open={presetModalOpen}
        onClose={() => setPresetModalOpen(false)}
        preset={editingPreset}
        defaultScope={scope}
        onSaved={(saved) => {
          setSelectedPresetId(saved.id);
          if (saved.outputFormat) setOutputFormat(saved.outputFormat);
          void refreshPresets();
        }}
      />

      {/* Delete Preset Confirm Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title={isEn ? 'Delete AI Preset' : 'Xóa Preset AI'}
        subtitle={deleteTarget?.name}
        description={
          isEn
            ? `Are you sure you want to delete preset "${deleteTarget?.name || ''}"? This cannot be undone.`
            : `Bạn có chắc muốn xóa cấu hình preset "${deleteTarget?.name || ''}"? Hành động này không thể hoàn tác.`
        }
        confirmLabel={isEn ? 'Delete preset' : 'Xóa preset'}
      />
    </div>
  );
}
