'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MAX_TEMPLATE_FILE_BYTES,
  TEMPLATE_CATEGORIES,
  base64ToUint8Array,
  buildDocxFromHtmlTemplate,
  buildDocxFromTextTemplate,
  buildXlsxFromSheets,
  extractPlaceholderKeysFromText,
  fillDocxTemplate,
  fillXlsxTemplate,
  generateBatchTemplateZip,
  htmlToPlainTemplateText,
  inspectDocxTemplate,
  inspectXlsxTemplate,
  mergeVariablesWithDetected,
  parseDelimitedBatchText,
  sanitizeFileNamePart,
  uint8ArrayToBase64,
  wordSourceTextToHtml,
  type DocumentTemplateRecord,
  type SpreadsheetTemplateSheet,
  type TemplateCategory,
  type TemplateKind,
  type TemplateVariable,
} from '@/shared/templates/template-engine';
import {
  deleteDocumentTemplate,
  getKvValue,
  incrementTemplateUsage,
  listDocumentTemplates,
  resetStarterDocumentTemplates,
  saveDocumentTemplate,
  saveJob,
  saveLibraryFile,
  setKvValue,
} from '@/lib/cache/offline-db';
import {
  AUTOSAVE_INTERVAL_MS,
  clearTemplateAutoDraft,
  getTemplateAutoDraft,
  saveTemplateAutoDraft,
  type TemplateAutoSaveDraft,
} from '@/lib/storage/autosave-drafts';
import {
  DEFAULT_ORG_AUTOFILL_PROFILE,
  ORG_PROFILE_KV_KEY,
  findWordsCompanionVariable,
  hasOrgProfileData,
  isMoneyVariableKey,
  mapOrgProfileToVariables,
  vietnameseCurrencyToWords,
  type OrgAutofillProfile,
} from '@/shared/templates/vn-number-words';
import { executeAiPrompt } from '@/lib/ai/execute-ai-prompt';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BasePage, BentoCard, CompactButton, PageHeader } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import dynamic from 'next/dynamic';
import { ConfirmModal, DropdownActions, Modal } from '@/components/ui/Overlays';

const TemplateWordTiptapEditor = dynamic(
  () =>
    import('@/components/studio/templates/TemplateWordTiptapEditor').then(
      (m) => m.TemplateWordTiptapEditor
    ),
  {
    ssr: false,
    loading: () => (
      <div className="rounded-lg border border-slate-200 dark:border-slate-700/60 bg-white/60 dark:bg-slate-900/40 p-6 text-xs text-slate-500">
        Đang tải trình soạn mẫu Word trực quan...
      </div>
    ),
  }
);

interface TemplatesViewProps {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onDataChanged: () => Promise<void>;
}

type WorkbenchTab = 'fill' | 'batch' | 'edit';
type CreateMode = 'upload' | 'word' | 'excel';

function createCustomTemplateId(): string {
  return `tpl-custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function sheetsToTsvText(sheets: SpreadsheetTemplateSheet[] | undefined): string {
  const rows = sheets?.[0]?.rows || [];
  return rows.map((r) => r.join('\t')).join('\n');
}

function tsvOrCsvToRows(raw: string): string[][] {
  const clean = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = clean.split('\n');
  const firstLine = lines.find((l) => l.trim().length > 0) || '';
  const delim = firstLine.includes('\t') ? '\t' : firstLine.includes(';') ? ';' : ',';
  return lines.map((line) => line.split(delim).map((cell) => cell.trim()));
}

function substituteTextPreview(raw: string, values: Record<string, string>): string {
  return raw.replace(/\{\{\s*([a-zA-Z0-9_.\-\u00C0-\u024F\u1E00-\u1EFF]+)\s*\}\}/g, (full, key: string) => {
    const k = key.trim();
    const val = values[k];
    return val !== undefined && val !== '' ? val : full;
  });
}

function highlightDocxPreviewHtml(rawHtml: string, values: Record<string, string>): string {
  const replaced = rawHtml.replace(
    /\{\{\s*([a-zA-Z0-9_.\-\u00C0-\u024F\u1E00-\u1EFF]+)\s*\}\}/g,
    (full, key: string) => {
      const k = key.trim();
      const val = values[k];
      if (val && val.trim().length > 0) {
        const escaped = val
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
        return `<mark class="rounded bg-emerald-100/90 dark:bg-emerald-900/60 px-1 text-emerald-900 dark:text-emerald-200">${escaped}</mark>`;
      }
      return `<mark class="rounded bg-blue-100/90 dark:bg-blue-900/60 px-1 font-mono text-[11px] text-blue-800 dark:text-blue-200">${full}</mark>`;
    }
  );
  return DOMPurify.sanitize(replaced, {
    ALLOWED_TAGS: [
      'p',
      'br',
      'strong',
      'b',
      'em',
      'i',
      'u',
      'h1',
      'h2',
      'h3',
      'h4',
      'ul',
      'ol',
      'li',
      'table',
      'thead',
      'tbody',
      'tr',
      'th',
      'td',
      'mark',
      'span',
      'div',
    ],
    ALLOWED_ATTR: ['class', 'colspan', 'rowspan'],
  });
}

const DEFAULT_NEW_WORD_TEXT = `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
> Độc lập - Tự do - Hạnh phúc
# THÔNG BÁO / CÔNG VĂN MẪU
> Ngày {{ngay_lap}}

Kính gửi: {{ten_khach_hang}}
Người thực hiện: {{ho_ten}} — {{phong_ban}}
Nội dung chính: {{noi_dung}}

| Hạng mục | Ghi chú |
| {{noi_dung}} | {{ghi_chu}} |`;

const DEFAULT_NEW_EXCEL_TSV = `BẢNG KÊ CHI TIẾT\t\t\t\t
Khách hàng:\t{{ten_khach_hang}}\tNgày lập:\t{{ngay_lap}}\t
STT\tNội dung\tSố lượng\tĐơn giá\tThành tiền
1\t{{noi_dung}}\t1\t5000000\t=C4*D4
\tTỔNG CỘNG\t\t\t=SUM(E4:E4)`;

export function TemplatesView({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onDataChanged,
}: TemplatesViewProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [templates, setTemplates] = useState<DocumentTemplateRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('fill');

  // Filter states
  const [searchQuery, setSearchQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | TemplateKind>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | TemplateCategory>('all');

  // Preview state for selected template
  const [previewLoading, setPreviewLoading] = useState(false);
  const [docxPreviewHtml, setDocxPreviewHtml] = useState('');
  const [xlsxPreviewSheets, setXlsxPreviewSheets] = useState<SpreadsheetTemplateSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);

  // Fill form states
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [outputFileName, setOutputFileName] = useState('');
  const [exportingSingle, setExportingSingle] = useState(false);

  // Batch states
  const [batchRawText, setBatchRawText] = useState('');
  const [batchFilePattern, setBatchFilePattern] = useState('');
  const [exportingBatch, setExportingBatch] = useState(false);

  // Edit template states
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<TemplateCategory>('hanh-chinh');
  const [editDescription, setEditDescription] = useState('');
  const [editVariables, setEditVariables] = useState<TemplateVariable[]>([]);
  const [editWordSource, setEditWordSource] = useState('');
  const [editWordHtml, setEditWordHtml] = useState('');
  const [editWordEditorMode, setEditWordEditorMode] = useState<'tiptap' | 'text'>('tiptap');
  const [editWordResetKey, setEditWordResetKey] = useState(0);
  const [editExcelSheetName, setEditExcelSheetName] = useState('Sheet1');
  const [editExcelTsv, setEditExcelTsv] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const replaceFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create/Upload modal states
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<CreateMode>('upload');
  const [newName, setNewName] = useState('');
  const [newCategory, setNewCategory] = useState<TemplateCategory>('hanh-chinh');
  const [newDescription, setNewDescription] = useState('');
  const [uploadFileMeta, setUploadFileMeta] = useState<{
    kind: TemplateKind;
    fileName: string;
    sizeBytes: number;
    contentBase64: string;
    variables: TemplateVariable[];
  } | null>(null);
  const [uploadParsing, setUploadParsing] = useState(false);
  const [newWordText, setNewWordText] = useState(DEFAULT_NEW_WORD_TEXT);
  const [newWordHtml, setNewWordHtml] = useState(() => wordSourceTextToHtml(DEFAULT_NEW_WORD_TEXT));
  const [newWordEditorMode, setNewWordEditorMode] = useState<'tiptap' | 'text'>('tiptap');
  const [newWordResetKey, setNewWordResetKey] = useState(0);
  const [newExcelSheetName, setNewExcelSheetName] = useState('Bang_Mau');
  const [newExcelTsv, setNewExcelTsv] = useState(DEFAULT_NEW_EXCEL_TSV);
  const [creatingTemplate, setCreatingTemplate] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Banners & modals
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<DocumentTemplateRecord | null>(null);
  const [resettingStarters, setResettingStarters] = useState(false);

  // Organization Auto-fill Profile
  const [orgProfile, setOrgProfile] = useState<OrgAutofillProfile>(DEFAULT_ORG_AUTOFILL_PROFILE);
  const [orgProfileDraft, setOrgProfileDraft] = useState<OrgAutofillProfile>(
    DEFAULT_ORG_AUTOFILL_PROFILE
  );
  const [orgProfileOpen, setOrgProfileOpen] = useState(false);
  const [savingOrgProfile, setSavingOrgProfile] = useState(false);

  // AI Auto-fill from raw text (Zalo / Email / Contract)
  const [aiExtractOpen, setAiExtractOpen] = useState(false);
  const [aiRawText, setAiRawText] = useState('');
  const [aiExtracting, setAiExtracting] = useState(false);

  // 30-second IndexedDB Auto-Save state & recovery banner
  const [autoDraftSavedAt, setAutoDraftSavedAt] = useState<string | null>(null);
  const [recoverableDraft, setRecoverableDraft] = useState<TemplateAutoSaveDraft | null>(null);
  const templateDraftSnapshotRef = useRef<Omit<TemplateAutoSaveDraft, 'savedAt'> | null>(null);

  useEffect(() => {
    let active = true;
    Promise.resolve()
      .then(async () => {
        const [list, savedOrg] = await Promise.all([
          listDocumentTemplates(),
          getKvValue<OrgAutofillProfile>(ORG_PROFILE_KV_KEY, DEFAULT_ORG_AUTOFILL_PROFILE),
        ]);
        if (!active) return;
        setTemplates(list);
        setOrgProfile({ ...DEFAULT_ORG_AUTOFILL_PROFILE, ...(savedOrg || {}) });
        setSelectedId((prev) => (prev && list.some((t) => t.id === prev) ? prev : list[0]?.id || ''));
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (kindFilter !== 'all' && tpl.kind !== kindFilter) return false;
      if (categoryFilter !== 'all' && tpl.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        tpl.fileName.toLowerCase().includes(q) ||
        tpl.variables.some(
          (v) => v.key.toLowerCase().includes(q) || v.label.toLowerCase().includes(q)
        )
      );
    });
  }, [templates, searchQuery, kindFilter, categoryFilter]);

  const selectedTemplate = useMemo(
    () => templates.find((tpl) => tpl.id === selectedId) || filteredTemplates[0] || null,
    [templates, selectedId, filteredTemplates]
  );

  // Sync form state & inspect binary preview whenever selected template changes
  useEffect(() => {
    let cancelled = false;
    if (!selectedTemplate) {
      Promise.resolve().then(() => {
        if (cancelled) return;
        setDocxPreviewHtml('');
        setXlsxPreviewSheets([]);
      });
      return () => {
        cancelled = true;
      };
    }

    const initialVals: Record<string, string> = {};
    for (const v of selectedTemplate.variables) {
      initialVals[v.key] = v.defaultValue || '';
    }

    Promise.resolve().then(async () => {
      if (cancelled) return;
      setFieldValues(initialVals);
      setOutputFileName(sanitizeFileNamePart(selectedTemplate.name) || 'tai-lieu-mau');
      setBatchRawText('');
      setBatchFilePattern(
        selectedTemplate.variables[0]
          ? `${sanitizeFileNamePart(selectedTemplate.name)}-{{${selectedTemplate.variables[0].key}}}`
          : ''
      );
      setEditName(selectedTemplate.name);
      setEditCategory(selectedTemplate.category);
      setEditDescription(selectedTemplate.description);
      setEditVariables(selectedTemplate.variables.map((v) => ({ ...v })));
      setEditWordSource(selectedTemplate.sourceText || '');
      setEditWordHtml(
        selectedTemplate.sourceHtml ||
          (selectedTemplate.sourceText ? wordSourceTextToHtml(selectedTemplate.sourceText) : '')
      );
      setEditWordEditorMode('tiptap');
      setEditWordResetKey((k) => k + 1);
      setEditExcelSheetName(selectedTemplate.sourceSheets?.[0]?.name || 'Sheet1');
      setEditExcelTsv(sheetsToTsvText(selectedTemplate.sourceSheets));
      setActiveSheetIdx(0);
      setPreviewLoading(true);

      // Check if an IndexedDB 30-second auto-saved draft exists for this template
      try {
        const existingDraft = await getTemplateAutoDraft();
        if (
          !cancelled &&
          existingDraft &&
          existingDraft.templateId === selectedTemplate.id
        ) {
          setRecoverableDraft(existingDraft);
        } else if (!cancelled) {
          setRecoverableDraft(null);
        }
      } catch {
        if (!cancelled) setRecoverableDraft(null);
      }

      try {
        const bytes = base64ToUint8Array(selectedTemplate.contentBase64);
        if (selectedTemplate.kind === 'docx') {
          const info = await inspectDocxTemplate(bytes);
          if (!cancelled) {
            setDocxPreviewHtml(info.previewHtml);
            setXlsxPreviewSheets([]);
          }
        } else {
          const info = await inspectXlsxTemplate(bytes);
          if (!cancelled) {
            setXlsxPreviewSheets(info.sheets);
            setDocxPreviewHtml('');
          }
        }
      } catch {
        if (!cancelled) {
          setDocxPreviewHtml('');
          setXlsxPreviewSheets([]);
        }
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [selectedTemplate]);

  const parsedBatch = useMemo(() => parseDelimitedBatchText(batchRawText), [batchRawText]);

  const renderedDocxHtml = useMemo(
    () => (docxPreviewHtml ? highlightDocxPreviewHtml(docxPreviewHtml, fieldValues) : ''),
    [docxPreviewHtml, fieldValues]
  );

  const wordCount = useMemo(() => templates.filter((t) => t.kind === 'docx').length, [templates]);
  const excelCount = useMemo(() => templates.filter((t) => t.kind === 'xlsx').length, [templates]);

  const getCategoryLabel = (cat: TemplateCategory) => {
    const found = TEMPLATE_CATEGORIES.find((c) => c.id === cat);
    return found ? (isEn ? found.labelEn : found.labelVi) : cat;
  };

  // --- Handlers: Fill & Export Single ---
  const handleFillSampleData = () => {
    if (!selectedTemplate) return;
    const next: Record<string, string> = {};
    for (const v of selectedTemplate.variables) {
      next[v.key] = v.sampleValue || v.defaultValue || `[${v.label}]`;
    }
    setFieldValues(next);
  };

  const handleClearFormValues = () => {
    if (!selectedTemplate) return;
    const next: Record<string, string> = {};
    for (const v of selectedTemplate.variables) {
      next[v.key] = '';
    }
    setFieldValues(next);
  };

  const handleDownloadOriginal = (tpl: DocumentTemplateRecord) => {
    const bytes = base64ToUint8Array(tpl.contentBase64);
    const mime =
      tpl.kind === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
    triggerBlobDownload(blob, tpl.fileName);
  };

  const handleExportSingle = async () => {
    if (!selectedTemplate || exportingSingle) return;
    setExportingSingle(true);
    setStatusBanner(null);
    const startedAt = new Date().toISOString();
    try {
      const baseBytes = base64ToUint8Array(selectedTemplate.contentBase64);
      const filledBytes =
        selectedTemplate.kind === 'xlsx'
          ? await fillXlsxTemplate(baseBytes, fieldValues)
          : await fillDocxTemplate(baseBytes, fieldValues);

      const ext = selectedTemplate.kind === 'xlsx' ? 'xlsx' : 'docx';
      const mime =
        selectedTemplate.kind === 'xlsx'
          ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
          : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const finalName = `${sanitizeFileNamePart(outputFileName || selectedTemplate.name) || 'document'}.${ext}`;
      const blob = new Blob([filledBytes.buffer as ArrayBuffer], { type: mime });

      triggerBlobDownload(blob, finalName);

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Templates',
        name: finalName,
        mime,
        size: blob.size,
        format: ext,
        blob,
      });

      await saveJob({
        id: `job-tpl-${Date.now()}`,
        opId: `template.export.${ext}`,
        label: isEn ? `Export template: ${selectedTemplate.name}` : `Xuất mẫu: ${selectedTemplate.name}`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${selectedTemplate.fileName} (${selectedTemplate.variables.length} biến)`,
        outputSummary: finalName,
        artifactFileId: savedFile.id,
        createdAt: startedAt,
        finishedAt: new Date().toISOString(),
      });

      const updated = await incrementTemplateUsage(selectedTemplate.id);
      setTemplates(updated);
      await onDataChanged();
      await dispatchSmartNotification({
        title: isEn ? 'Template exported' : 'Đã xuất tệp từ mẫu',
        body: isEn
          ? `${finalName} was generated and saved to Library.`
          : `Đã tạo ${finalName} và lưu bản sao vào Thư viện cục bộ.`,
        category: 'job',
        targetView: 'library',
      });
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Exported ${finalName} (${formatBytes(filledBytes.byteLength)}) and saved to Library.`
          : `Đã xuất tệp ${finalName} (${formatBytes(filledBytes.byteLength)}) và lưu bản sao vào Thư viện.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể xuất tệp từ mẫu.',
      });
    } finally {
      setExportingSingle(false);
    }
  };

  // --- Handlers: Batch Mail-Merge ---
  const handleLoadBatchSample = () => {
    if (!selectedTemplate) return;
    const keys = selectedTemplate.variables.map((v) => v.key);
    if (keys.length === 0) return;
    const header = keys.join('\t');
    const sampleRow1 = selectedTemplate.variables
      .map((v) => v.sampleValue || `${v.label} 1`)
      .join('\t');
    const sampleRow2 = selectedTemplate.variables
      .map((v) => (v.sampleValue ? `${v.sampleValue} (Bản 2)` : `${v.label} 2`))
      .join('\t');
    const sampleRow3 = selectedTemplate.variables
      .map((v) => (v.sampleValue ? `${v.sampleValue} (Bản 3)` : `${v.label} 3`))
      .join('\t');
    setBatchRawText([header, sampleRow1, sampleRow2, sampleRow3].join('\n'));
  };

  const handleDownloadBatchCsvHeader = () => {
    if (!selectedTemplate) return;
    const headers = selectedTemplate.variables.map((v) => v.key);
    const samples = selectedTemplate.variables.map((v) =>
      `"${(v.sampleValue || '').replace(/"/g, '""')}"`
    );
    const csv = `\uFEFF${headers.join(',')}\n${samples.join(',')}\n`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(
      blob,
      `du-lieu-mau-${sanitizeFileNamePart(selectedTemplate.name) || 'template'}.csv`
    );
  };

  const handleExportBatchZip = async () => {
    if (!selectedTemplate || parsedBatch.rows.length === 0 || exportingBatch) return;
    setExportingBatch(true);
    setStatusBanner(null);
    const startedAt = new Date().toISOString();
    try {
      const res = await generateBatchTemplateZip(
        selectedTemplate,
        parsedBatch.rows,
        batchFilePattern
      );
      triggerBlobDownload(res.blob, res.zipFileName);

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Templates',
        name: res.zipFileName,
        mime: 'application/zip',
        size: res.blob.size,
        format: 'zip',
        blob: res.blob,
      });

      await saveJob({
        id: `job-tpl-batch-${Date.now()}`,
        opId: 'template.export.batch',
        label: isEn
          ? `Batch export (${res.count} files): ${selectedTemplate.name}`
          : `Xuất hàng loạt (${res.count} tệp): ${selectedTemplate.name}`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${selectedTemplate.fileName} × ${res.count} dòng`,
        outputSummary: res.zipFileName,
        artifactFileId: savedFile.id,
        createdAt: startedAt,
        finishedAt: new Date().toISOString(),
      });

      const updated = await incrementTemplateUsage(selectedTemplate.id);
      setTemplates(updated);
      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Generated ${res.count} files in ${res.zipFileName} and saved to Library.`
          : `Đã tạo thành công ${res.count} tệp trong ${res.zipFileName} và lưu vào Thư viện.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Lỗi khi xuất hàng loạt.',
      });
    } finally {
      setExportingBatch(false);
    }
  };

  // --- Handlers: Edit & Replace Selected Template ---
  const handleSaveTemplateEdits = async () => {
    if (!selectedTemplate || savingEdit) return;
    if (!editName.trim()) {
      setStatusBanner({ type: 'err', text: isEn ? 'Template name is required.' : 'Vui lòng nhập tên mẫu.' });
      return;
    }
    setSavingEdit(true);
    setStatusBanner(null);
    try {
      let nextBase64 = selectedTemplate.contentBase64;
      let nextSize = selectedTemplate.sizeBytes;
      let nextVariables = editVariables;
      let nextSourceText = selectedTemplate.sourceText;
      let nextSourceHtml = selectedTemplate.sourceHtml;
      let nextSourceSheets = selectedTemplate.sourceSheets;

      // If this template has editable in-app source, rebuild binary cleanly
      if (
        selectedTemplate.kind === 'docx' &&
        (selectedTemplate.sourceHtml !== undefined ||
          selectedTemplate.sourceText !== undefined ||
          editWordHtml.trim() ||
          editWordSource.trim())
      ) {
        if (editWordEditorMode === 'tiptap' && editWordHtml.trim()) {
          const bytes = await buildDocxFromHtmlTemplate(editName.trim(), editWordHtml);
          const plain = htmlToPlainTemplateText(editWordHtml);
          nextBase64 = uint8ArrayToBase64(bytes);
          nextSize = bytes.byteLength;
          nextSourceHtml = editWordHtml;
          nextSourceText = plain;
          const detected = extractPlaceholderKeysFromText(plain);
          nextVariables = mergeVariablesWithDetected(detected, editVariables);
        } else if (editWordSource.trim()) {
          const bytes = await buildDocxFromTextTemplate(editName.trim(), editWordSource);
          nextBase64 = uint8ArrayToBase64(bytes);
          nextSize = bytes.byteLength;
          nextSourceText = editWordSource;
          nextSourceHtml = wordSourceTextToHtml(editWordSource);
          const detected = extractPlaceholderKeysFromText(editWordSource);
          nextVariables = mergeVariablesWithDetected(detected, editVariables);
        }
      } else if (selectedTemplate.kind === 'xlsx' && editExcelTsv.trim()) {
        const rows = tsvOrCsvToRows(editExcelTsv);
        const sheets: SpreadsheetTemplateSheet[] = [
          { name: editExcelSheetName.trim() || 'Sheet1', rows },
        ];
        const bytes = await buildXlsxFromSheets(sheets);
        nextBase64 = uint8ArrayToBase64(bytes);
        nextSize = bytes.byteLength;
        nextSourceSheets = sheets;
        const detected = extractPlaceholderKeysFromText(rows.flat().join('\n'));
        nextVariables = mergeVariablesWithDetected(detected, editVariables);
      }

      const updatedRecord: DocumentTemplateRecord = {
        ...selectedTemplate,
        name: editName.trim(),
        category: editCategory,
        description: editDescription.trim(),
        contentBase64: nextBase64,
        sizeBytes: nextSize,
        sourceText: nextSourceText,
        sourceHtml: nextSourceHtml,
        sourceSheets: nextSourceSheets,
        variables: nextVariables,
      };

      const nextList = await saveDocumentTemplate(updatedRecord);
      setTemplates(nextList);
      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Saved changes to "${updatedRecord.name}".`
          : `Đã lưu thay đổi cho mẫu "${updatedRecord.name}".`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể lưu chỉnh sửa mẫu.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleReplaceTemplateFile = async (file: File) => {
    if (!selectedTemplate) return;
    const lower = file.name.toLowerCase();
    const isDocx = lower.endsWith('.docx');
    const isXlsx = lower.endsWith('.xlsx');
    if (!isDocx && !isXlsx) {
      setStatusBanner({
        type: 'err',
        text: isEn
          ? 'Only .docx (Word) or .xlsx (Excel) files are supported.'
          : 'Chỉ hỗ trợ tệp Word (.docx) hoặc Excel (.xlsx).',
      });
      return;
    }
    if (file.size > MAX_TEMPLATE_FILE_BYTES) {
      setStatusBanner({
        type: 'err',
        text: isEn ? 'File exceeds the 5 MB template limit.' : 'Tệp vượt quá giới hạn tối đa 5 MB.',
      });
      return;
    }
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const kind: TemplateKind = isXlsx ? 'xlsx' : 'docx';
      const detectedKeys =
        kind === 'xlsx'
          ? (await inspectXlsxTemplate(bytes)).variables
          : (await inspectDocxTemplate(bytes)).variables;

      const updated: DocumentTemplateRecord = {
        ...selectedTemplate,
        kind,
        fileName: file.name,
        sizeBytes: bytes.byteLength,
        contentBase64: uint8ArrayToBase64(bytes),
        sourceText: undefined,
        sourceHtml: undefined,
        sourceSheets: undefined,
        variables: mergeVariablesWithDetected(detectedKeys, editVariables),
      };
      const nextList = await saveDocumentTemplate(updated);
      setTemplates(nextList);
      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Replaced template binary with ${file.name} (${detectedKeys.length} placeholders detected).`
          : `Đã cập nhật tệp mẫu ${file.name} (nhận diện ${detectedKeys.length} biến điền nhanh).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể đọc tệp vừa tải lên.',
      });
    }
  };

  // --- Handlers: Duplicate / Delete / Reset Starters ---
  const handleDuplicateTemplate = async (tpl: DocumentTemplateRecord) => {
    const now = new Date().toISOString();
    const copy: DocumentTemplateRecord = {
      ...structuredClone(tpl),
      id: createCustomTemplateId(),
      name: `${tpl.name} (${isEn ? 'Copy' : 'Bản sao'})`,
      isSystem: false,
      usageCount: 0,
      createdAt: now,
      updatedAt: now,
    };
    const nextList = await saveDocumentTemplate(copy);
    setTemplates(nextList);
    setSelectedId(copy.id);
    await onDataChanged();
    setStatusBanner({
      type: 'ok',
      text: isEn ? `Duplicated "${tpl.name}".` : `Đã nhân bản mẫu "${tpl.name}".`,
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const removed = deleteTarget;
    setDeleteTarget(null);
    const nextList = await deleteDocumentTemplate(removed.id);
    setTemplates(nextList);
    if (selectedId === removed.id) {
      setSelectedId(nextList[0]?.id || '');
    }
    await onDataChanged();
    setStatusBanner({
      type: 'ok',
      text: isEn ? `Deleted template "${removed.name}".` : `Đã xóa mẫu "${removed.name}".`,
    });
  };

  const handleResetStarters = async () => {
    if (resettingStarters) return;
    setResettingStarters(true);
    try {
      const nextList = await resetStarterDocumentTemplates();
      setTemplates(nextList);
      if (!selectedId && nextList[0]) setSelectedId(nextList[0].id);
      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? 'Restored built-in Word & Excel starter templates (your custom templates were kept).'
          : 'Đã khôi phục 5 mẫu Word & Excel khởi tạo (các mẫu tùy chỉnh của bạn vẫn được giữ nguyên).',
      });
    } finally {
      setResettingStarters(false);
    }
  };

  // --- Handlers: Create / Upload New Template Modal ---
  const openCreateModal = (mode: CreateMode) => {
    setCreateMode(mode);
    setNewName('');
    setNewCategory('hanh-chinh');
    setNewDescription('');
    setUploadFileMeta(null);
    setNewWordText(DEFAULT_NEW_WORD_TEXT);
    setNewWordHtml(wordSourceTextToHtml(DEFAULT_NEW_WORD_TEXT));
    setNewWordEditorMode('tiptap');
    setNewWordResetKey((k) => k + 1);
    setNewExcelSheetName('Bang_Mau');
    setNewExcelTsv(DEFAULT_NEW_EXCEL_TSV);
    setCreateOpen(true);
  };

  const handleUploadInspectFile = async (file: File) => {
    const lower = file.name.toLowerCase();
    const isDocx = lower.endsWith('.docx');
    const isXlsx = lower.endsWith('.xlsx');
    if (!isDocx && !isXlsx) {
      setStatusBanner({
        type: 'err',
        text: isEn
          ? 'Please select a valid .docx or .xlsx file.'
          : 'Vui lòng chọn tệp Word (.docx) hoặc Excel (.xlsx) hợp lệ.',
      });
      return;
    }
    if (file.size > MAX_TEMPLATE_FILE_BYTES) {
      setStatusBanner({
        type: 'err',
        text: isEn ? 'File exceeds the 5 MB limit.' : 'Tệp vượt quá giới hạn tối đa 5 MB.',
      });
      return;
    }

    setUploadParsing(true);
    try {
      const ab = await file.arrayBuffer();
      const bytes = new Uint8Array(ab);
      const kind: TemplateKind = isXlsx ? 'xlsx' : 'docx';
      const detectedKeys =
        kind === 'xlsx'
          ? (await inspectXlsxTemplate(bytes)).variables
          : (await inspectDocxTemplate(bytes)).variables;

      setUploadFileMeta({
        kind,
        fileName: file.name,
        sizeBytes: bytes.byteLength,
        contentBase64: uint8ArrayToBase64(bytes),
        variables: mergeVariablesWithDetected(detectedKeys),
      });
      if (!newName.trim()) {
        setNewName(file.name.replace(/\.(docx|xlsx)$/i, ''));
      }
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể phân tích cấu trúc tệp mẫu.',
      });
    } finally {
      setUploadParsing(false);
    }
  };

  const handleCreateTemplateSubmit = async () => {
    if (creatingTemplate) return;
    if (!newName.trim()) {
      setStatusBanner({
        type: 'err',
        text: isEn ? 'Please enter a template name.' : 'Vui lòng nhập tên mẫu template.',
      });
      return;
    }

    setCreatingTemplate(true);
    try {
      const now = new Date().toISOString();
      const id = `tpl-custom-${Date.now()}`;
      let record: DocumentTemplateRecord;

      if (createMode === 'upload') {
        if (!uploadFileMeta) {
          setStatusBanner({
            type: 'err',
            text: isEn
              ? 'Please upload a .docx or .xlsx file first.'
              : 'Vui lòng chọn tải lên một tệp .docx hoặc .xlsx trước.',
          });
          setCreatingTemplate(false);
          return;
        }
        record = {
          id,
          name: newName.trim(),
          description:
            newDescription.trim() ||
            (isEn
              ? `Uploaded ${uploadFileMeta.kind.toUpperCase()} template.`
              : `Mẫu ${uploadFileMeta.kind === 'xlsx' ? 'Excel' : 'Word'} tải lên từ máy.`),
          kind: uploadFileMeta.kind,
          category: newCategory,
          fileName: uploadFileMeta.fileName,
          sizeBytes: uploadFileMeta.sizeBytes,
          contentBase64: uploadFileMeta.contentBase64,
          variables: uploadFileMeta.variables,
          isSystem: false,
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        };
      } else if (createMode === 'word') {
        const useTiptap = newWordEditorMode === 'tiptap' && newWordHtml.trim().length > 0;
        const finalHtml = useTiptap ? newWordHtml : wordSourceTextToHtml(newWordText);
        const bytes = useTiptap
          ? await buildDocxFromHtmlTemplate(newName.trim(), finalHtml)
          : await buildDocxFromTextTemplate(newName.trim(), newWordText);
        const finalPlain = useTiptap ? htmlToPlainTemplateText(finalHtml) : newWordText;
        const detected = extractPlaceholderKeysFromText(finalPlain);
        record = {
          id,
          name: newName.trim(),
          description:
            newDescription.trim() ||
            (isEn ? 'Custom Word (.docx) template.' : 'Mẫu văn bản Word (.docx) tạo trực tiếp.'),
          kind: 'docx',
          category: newCategory,
          fileName: `${sanitizeFileNamePart(newName.trim()) || 'mau-word'}.docx`,
          sizeBytes: bytes.byteLength,
          contentBase64: uint8ArrayToBase64(bytes),
          sourceText: finalPlain,
          sourceHtml: finalHtml,
          variables: mergeVariablesWithDetected(detected),
          isSystem: false,
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        };
      } else {
        const rows = tsvOrCsvToRows(newExcelTsv);
        const sheets: SpreadsheetTemplateSheet[] = [
          { name: newExcelSheetName.trim() || 'Sheet1', rows },
        ];
        const bytes = await buildXlsxFromSheets(sheets);
        const detected = extractPlaceholderKeysFromText(rows.flat().join('\n'));
        record = {
          id,
          name: newName.trim(),
          description:
            newDescription.trim() ||
            (isEn ? 'Custom Excel (.xlsx) template.' : 'Mẫu bảng tính Excel (.xlsx) tạo trực tiếp.'),
          kind: 'xlsx',
          category: newCategory,
          fileName: `${sanitizeFileNamePart(newName.trim()) || 'mau-excel'}.xlsx`,
          sizeBytes: bytes.byteLength,
          contentBase64: uint8ArrayToBase64(bytes),
          sourceSheets: sheets,
          variables: mergeVariablesWithDetected(detected),
          isSystem: false,
          usageCount: 0,
          createdAt: now,
          updatedAt: now,
        };
      }

      const nextList = await saveDocumentTemplate(record);
      setTemplates(nextList);
      setSelectedId(record.id);
      setActiveTab('fill');
      setCreateOpen(false);
      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Created template "${record.name}" (${record.variables.length} variables detected).`
          : `Đã lưu mẫu "${record.name}" (nhận diện ${record.variables.length} biến điền nhanh).`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể tạo mẫu mới.',
      });
    } finally {
      setCreatingTemplate(false);
    }
  };

  const quickWordTokens = ['{{ho_ten}}', '{{ten_khach_hang}}', '{{ngay_lap}}', '{{so_tien}}', '{{noi_dung}}', '{{ghi_chu}}'];

  const handleOpenOrgProfile = () => {
    setOrgProfileDraft({ ...orgProfile });
    setOrgProfileOpen(true);
  };

  const handleSaveOrgProfile = async () => {
    setSavingOrgProfile(true);
    try {
      await setKvValue(ORG_PROFILE_KV_KEY, orgProfileDraft);
      setOrgProfile({ ...orgProfileDraft });
      setOrgProfileOpen(false);
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? 'Saved organization auto-fill profile to local device.'
          : 'Đã lưu hồ sơ đơn vị để tự điền nhanh vào mọi mẫu Word & Excel.',
      });
    } finally {
      setSavingOrgProfile(false);
    }
  };

  const handleApplyOrgProfile = () => {
    if (!selectedTemplate) return;
    if (!hasOrgProfileData(orgProfile) && !orgProfile.autoFillTodayDate) {
      handleOpenOrgProfile();
      return;
    }
    const mapped = mapOrgProfileToVariables(orgProfile, selectedTemplate.variables);
    const count = Object.keys(mapped).length;
    if (count === 0) {
      setStatusBanner({
        type: 'err',
        text: isEn
          ? 'No matching variables in this template. Update your Organization Profile first.'
          : 'Mẫu này chưa có biến khớp với Hồ sơ đơn vị đã lưu. Hãy kiểm tra hoặc cập nhật Hồ sơ đơn vị.',
      });
      return;
    }
    setFieldValues((prev) => ({ ...prev, ...mapped }));
    setStatusBanner({
      type: 'ok',
      text: isEn
        ? `Auto-filled ${count} fields from your Organization Profile.`
        : `Đã tự điền ${count} trường dữ liệu từ Hồ sơ đơn vị.`,
    });
  };

  const handleApplyCurrencyWords = (moneyKey: string, wordsText: string) => {
    if (!selectedTemplate || !wordsText) return;
    const allKeys = selectedTemplate.variables.map((item) => item.key);
    const companion = findWordsCompanionVariable(moneyKey, allKeys);
    if (companion) {
      setFieldValues((prev) => ({ ...prev, [companion]: wordsText }));
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Filled {{${companion}}} with "${wordsText}".`
          : `Đã tự điền biến {{${companion}}}: "${wordsText}".`,
      });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(wordsText).catch(() => undefined);
    }
    setStatusBanner({
      type: 'ok',
      text: isEn
        ? `Copied amount in words: "${wordsText}".`
        : `Đã sao chép số tiền bằng chữ: "${wordsText}".`,
    });
  };

  const handleAiAutoFillVariables = async () => {
    if (!selectedTemplate || selectedTemplate.variables.length === 0) return;
    const raw = aiRawText.trim();
    if (!raw) {
      setStatusBanner({
        type: 'err',
        text: isEn
          ? 'Please paste source text (email, Zalo message, or notes) first.'
          : 'Vui lòng dán nội dung tin nhắn Zalo, email hoặc văn bản cần bóc tách trước.',
      });
      return;
    }

    setAiExtracting(true);
    setStatusBanner(null);
    try {
      const schemaList = selectedTemplate.variables
        .map((v) => `- "${v.key}": ${v.label}`)
        .join('\n');

      const prompt = [
        'Hãy trích xuất thông tin từ văn bản đầu vào để điền vào các biến của biểu mẫu sau.',
        'CHỈ trả về một đối tượng JSON hợp lệ duy nhất (không giải thích thêm, không bọc markdown) chứa các khóa phù hợp tìm thấy trong văn bản.',
        'Nếu khóa nào không có thông tin trong văn bản thì bỏ qua hoặc để chuỗi rỗng "".',
        'Danh sách khóa cần trích xuất:',
        schemaList,
      ].join('\n');

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        task: 'ai-extract',
        prompt,
        text: raw,
        outputFormat: 'json',
        isOnline,
        jobLabel: `AI tự điền mẫu: ${selectedTemplate.name}`,
        inputSummary: `${selectedTemplate.variables.length} biến`,
        onDataChanged,
      });

      const cleaned = res.outputText
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();
      const firstBrace = cleaned.indexOf('{');
      const lastBrace = cleaned.lastIndexOf('}');
      if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        throw new Error(
          isEn
            ? 'AI response did not contain a valid JSON object.'
            : 'Phản hồi từ AI không đúng định dạng JSON. Vui lòng thử lại.'
        );
      }

      const parsed = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<
        string,
        unknown
      >;
      const validKeys = new Set(selectedTemplate.variables.map((v) => v.key));
      const updates: Record<string, string> = {};

      for (const [k, val] of Object.entries(parsed)) {
        if (!validKeys.has(k)) continue;
        const str = val === null || val === undefined ? '' : String(val).trim();
        if (str) updates[k] = str;
      }

      // Auto-fill companion Vietnamese currency-in-words if AI extracted a numeric money field
      const allKeys = selectedTemplate.variables.map((v) => v.key);
      for (const [k, strVal] of Object.entries(updates)) {
        if (isMoneyVariableKey(k)) {
          const companion = findWordsCompanionVariable(k, allKeys);
          if (companion && !updates[companion]) {
            const words = vietnameseCurrencyToWords(strVal);
            if (words) updates[companion] = words;
          }
        }
      }

      const filledCount = Object.keys(updates).length;
      if (filledCount === 0) {
        setStatusBanner({
          type: 'err',
          text: isEn
            ? 'AI could not match any fields from the provided text.'
            : 'AI không tìm thấy thông tin nào khớp với các biến của mẫu này.',
        });
      } else {
        setFieldValues((prev) => ({ ...prev, ...updates }));
        setStatusBanner({
          type: 'ok',
          text: isEn
            ? `AI extracted and filled ${filledCount} fields (${res.modelUsed}).`
            : `AI đã trích xuất và điền tự động ${filledCount} biến mẫu (${res.modelUsed}).`,
        });
      }
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể gọi AI trích xuất biến.',
      });
    } finally {
      setAiExtracting(false);
    }
  };

  // Keep latest template draft snapshot in a ref for the 30-second IndexedDB interval
  useEffect(() => {
    if (!selectedTemplate) {
      templateDraftSnapshotRef.current = null;
      return;
    }
    templateDraftSnapshotRef.current = {
      templateId: selectedTemplate.id,
      templateName: selectedTemplate.name,
      tab: activeTab,
      fieldValues,
      outputFileName,
      batchRawText,
      editState: {
        name: editName,
        category: editCategory,
        description: editDescription,
        wordSource:
          editWordEditorMode === 'tiptap' && editWordHtml
            ? htmlToPlainTemplateText(editWordHtml)
            : editWordSource,
        excelSheetName: editExcelSheetName,
        excelTsv: editExcelTsv,
      },
    };
  }, [
    selectedTemplate,
    activeTab,
    fieldValues,
    outputFileName,
    batchRawText,
    editName,
    editCategory,
    editDescription,
    editWordSource,
    editWordHtml,
    editWordEditorMode,
    editExcelSheetName,
    editExcelTsv,
  ]);

  // 30-second periodic IndexedDB auto-save to prevent data loss
  useEffect(() => {
    let active = true;
    const persistDraft = async () => {
      const snap = templateDraftSnapshotRef.current;
      if (!snap || !active) return;
      try {
        const saved = await saveTemplateAutoDraft(snap);
        if (active) setAutoDraftSavedAt(saved.savedAt);
      } catch {
        // ignore transient storage errors
      }
    };
    const intervalId = window.setInterval(() => {
      void persistDraft();
    }, AUTOSAVE_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  const handleRestoreTemplateAutoDraft = () => {
    if (!recoverableDraft) return;
    setFieldValues(recoverableDraft.fieldValues || {});
    if (recoverableDraft.outputFileName) setOutputFileName(recoverableDraft.outputFileName);
    if (typeof recoverableDraft.batchRawText === 'string') {
      setBatchRawText(recoverableDraft.batchRawText);
    }
    if (recoverableDraft.editState) {
      setEditName(recoverableDraft.editState.name);
      setEditCategory(recoverableDraft.editState.category);
      setEditDescription(recoverableDraft.editState.description);
      setEditWordSource(recoverableDraft.editState.wordSource);
      setEditWordHtml(wordSourceTextToHtml(recoverableDraft.editState.wordSource || ''));
      setEditWordResetKey((k) => k + 1);
      setEditExcelSheetName(recoverableDraft.editState.excelSheetName);
      setEditExcelTsv(recoverableDraft.editState.excelTsv);
    }
    setActiveTab(recoverableDraft.tab || 'fill');
    setRecoverableDraft(null);
    setStatusBanner({
      type: 'ok',
      text: isEn
        ? 'Restored your auto-saved draft from IndexedDB.'
        : 'Đã khôi phục bản nháp tự động lưu từ IndexedDB.',
    });
  };

  const handleDismissTemplateAutoDraft = async () => {
    setRecoverableDraft(null);
    await clearTemplateAutoDraft().catch(() => undefined);
  };

  return (
    <BasePage className="gap-4">
      <PageHeader
        title={isEn ? 'Word & Excel Templates' : 'Kho Mẫu Template Word & Excel'}
        subtitle={
          isEn
            ? `Reusable .docx & .xlsx templates with 30s IndexedDB auto-save${
                autoDraftSavedAt
                  ? ` · Saved ${new Date(autoDraftSavedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                  : ''
              }`
            : `Quản lý biểu mẫu Word (.docx) & Excel (.xlsx), tự động lưu bản nháp 30s vào IndexedDB${
                autoDraftSavedAt
                  ? ` · Lưu lúc ${new Date(autoDraftSavedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`
                  : ''
              }`
        }
        actions={
          <>
            <CompactButton
              type="button"
              variant="secondary"
              size="md"
              onClick={handleOpenOrgProfile}
              className="hidden md:inline-flex"
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'Org Profile' : 'Hồ sơ đơn vị'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => openCreateModal('upload')}
              className="hidden md:inline-flex"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{isEn ? 'Upload .docx / .xlsx' : 'Tải lên .docx / .xlsx'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => openCreateModal('word')}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Create Template' : 'Tạo mẫu mới'}</span>
            </CompactButton>
            <div className="md:hidden">
              <DropdownActions
                label={isEn ? 'More template actions' : 'Thao tác khác'}
                items={[
                  {
                    id: 'upload-tpl',
                    label: isEn ? 'Upload .docx / .xlsx' : 'Tải lên .docx / .xlsx',
                    icon: Upload,
                    onClick: () => openCreateModal('upload'),
                  },
                  {
                    id: 'org-profile',
                    label: isEn ? 'Org Profile' : 'Hồ sơ đơn vị',
                    icon: Building2,
                    onClick: handleOpenOrgProfile,
                  },
                  {
                    id: 'new-excel-tpl',
                    label: isEn ? 'New Excel Template' : 'Tạo mẫu Excel mới',
                    icon: FileSpreadsheet,
                    onClick: () => openCreateModal('excel'),
                  },
                ]}
              />
            </div>
          </>
        }
      />

      {recoverableDraft && (
        <div className="glass-surface flex flex-wrap items-center justify-between gap-2.5 rounded-lg border-blue-300/70 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-2 text-xs text-blue-900 dark:text-blue-200">
          <span className="flex items-center gap-2 min-w-0">
            <RotateCcw className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span className="truncate">
              {isEn
                ? `Found an auto-saved draft for "${recoverableDraft.templateName}" (${new Date(recoverableDraft.savedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}).`
                : `Tìm thấy bản nháp tự động lưu cho mẫu "${recoverableDraft.templateName}" lúc ${new Date(recoverableDraft.savedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.`}
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <CompactButton variant="primary" size="xs" onClick={handleRestoreTemplateAutoDraft}>
              {isEn ? 'Restore draft' : 'Khôi phục bản nháp'}
            </CompactButton>
            <CompactButton variant="ghost" size="xs" onClick={() => void handleDismissTemplateAutoDraft()}>
              {isEn ? 'Discard' : 'Bỏ qua'}
            </CompactButton>
          </div>
        </div>
      )}

      {statusBanner && (
        <div
          className={`glass-surface flex items-center justify-between gap-3 rounded-lg px-3.5 py-2 text-xs ${
            statusBanner.type === 'err'
              ? 'border-red-300/80 dark:border-red-900/70 text-red-700 dark:text-red-300'
              : 'text-slate-700 dark:text-slate-200'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            {statusBanner.type === 'err' ? (
              <AlertTriangle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            )}
            <span className="truncate">{statusBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-[11px] text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
          >
            {isEn ? 'Dismiss' : 'Đóng'}
          </button>
        </div>
      )}

      {/* Main 2-column Studio Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
        {/* LEFT COLUMN: Template Catalog */}
        <div className="lg:col-span-4 space-y-3">
          <BentoCard
            title={isEn ? 'Template Library' : 'Danh sách mẫu'}
            subtitle={
              isEn
                ? `${templates.length} total · ${wordCount} Word · ${excelCount} Excel`
                : `${templates.length} mẫu · ${wordCount} Word (.docx) · ${excelCount} Excel (.xlsx)`
            }
            actions={
              <button
                type="button"
                onClick={handleResetStarters}
                disabled={resettingStarters}
                title={isEn ? 'Restore built-in starter templates' : 'Khôi phục 5 mẫu khởi tạo'}
                className="btn-glass-ghost h-7 px-2 text-[11px]"
              >
                <RotateCcw className={`h-3 w-3 ${resettingStarters ? 'animate-spin' : ''}`} />
                <span>{isEn ? 'Starters' : 'Mẫu gốc'}</span>
              </button>
            }
            bodyClassName="space-y-3"
          >
            {/* Search */}
            <TextInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isEn ? 'Search template name or {{variable}}...' : 'Tìm tên mẫu, tệp hoặc biến {{...}}...'}
              leftIcon={<Search className="h-3.5 w-3.5" />}
              showCount={false}
              maxLength={120}
            />

            {/* Format Segmented Control + Category Filter */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <div className="flex items-center gap-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
                {(
                  [
                    { id: 'all', label: isEn ? 'All' : 'Tất cả' },
                    { id: 'docx', label: 'Word' },
                    { id: 'xlsx', label: 'Excel' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setKindFilter(item.id)}
                    className={`flex-1 rounded px-2 py-1 text-[11px] font-normal transition-colors whitespace-nowrap ${
                      kindFilter === item.id
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <AppSelect
                value={categoryFilter}
                onValueChange={(val) => setCategoryFilter(val as 'all' | TemplateCategory)}
                aria-label={isEn ? 'Filter by category' : 'Lọc theo danh mục'}
              >
                <option value="all">{isEn ? 'All categories' : 'Mọi danh mục'}</option>
                {TEMPLATE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isEn ? c.labelEn : c.labelVi}
                  </option>
                ))}
              </AppSelect>
            </div>

            {/* Template List */}
            {loading ? (
              <div className="space-y-2 py-2">
                {[1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="h-16 rounded-md bg-slate-200/60 dark:bg-slate-800/60 animate-pulse"
                  />
                ))}
              </div>
            ) : filteredTemplates.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-2.5">
                <FolderPlus className="h-6 w-6 mx-auto text-slate-400" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  {templates.length === 0
                    ? isEn
                      ? 'No templates yet. Upload a .docx/.xlsx file or create one right here.'
                      : 'Chưa có mẫu nào. Hãy tải lên tệp .docx/.xlsx hoặc tạo mẫu mới.'
                    : isEn
                    ? 'No templates match your current filter.'
                    : 'Không tìm thấy mẫu nào khớp với bộ lọc hiện tại.'}
                </p>
                <div className="flex justify-center gap-2">
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => openCreateModal('upload')}
                  >
                    <Upload className="h-3 w-3" />
                    <span>{isEn ? 'Upload' : 'Tải lên'}</span>
                  </CompactButton>
                  {templates.length === 0 && (
                    <CompactButton
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleResetStarters}
                    >
                      <RotateCcw className="h-3 w-3" />
                      <span>{isEn ? 'Load Starters' : 'Nạp 5 mẫu gốc'}</span>
                    </CompactButton>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-0.5">
                {filteredTemplates.map((tpl) => {
                  const isActive = selectedTemplate?.id === tpl.id;
                  const isExcel = tpl.kind === 'xlsx';
                  return (
                    <div
                      key={tpl.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => setSelectedId(tpl.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedId(tpl.id);
                        }
                      }}
                      className={`w-full rounded-lg border p-3 text-left transition-colors cursor-pointer ${
                        isActive
                          ? 'border-blue-500/70 bg-blue-50/60 dark:bg-blue-950/35'
                          : 'border-slate-200/80 dark:border-white/[0.06] bg-white/50 dark:bg-slate-900/40 hover:border-slate-300 dark:hover:border-white/[0.14]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <div
                            className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${
                              isExcel
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                : 'bg-blue-500/12 text-blue-700 dark:text-blue-400'
                            }`}
                          >
                            {isExcel ? (
                              <FileSpreadsheet className="h-4 w-4" />
                            ) : (
                              <FileText className="h-4 w-4" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                              {tpl.name}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {isExcel ? 'Excel .xlsx' : 'Word .docx'} · {getCategoryLabel(tpl.category)}
                            </p>
                            <p className="mt-1 font-mono-tabular text-[10px] text-slate-500 dark:text-slate-400">
                              {tpl.variables.length} {isEn ? 'vars' : 'biến'} · {formatBytes(tpl.sizeBytes)} ·{' '}
                              {tpl.usageCount} {isEn ? 'exports' : 'lượt xuất'}
                            </p>
                          </div>
                        </div>

                        <DropdownActions
                          items={[
                            {
                              id: 'download-orig',
                              label: isEn ? 'Download original' : 'Tải file mẫu gốc',
                              icon: Download,
                              onClick: () => handleDownloadOriginal(tpl),
                            },
                            {
                              id: 'duplicate',
                              label: isEn ? 'Duplicate' : 'Nhân bản mẫu',
                              icon: Copy,
                              onClick: () => handleDuplicateTemplate(tpl),
                            },
                            {
                              id: 'edit',
                              label: isEn ? 'Edit schema' : 'Chỉnh sửa mẫu',
                              icon: Edit3,
                              onClick: () => {
                                setSelectedId(tpl.id);
                                setActiveTab('edit');
                              },
                            },
                            {
                              id: 'delete',
                              label: isEn ? 'Delete' : 'Xóa mẫu',
                              icon: Trash2,
                              danger: true,
                              onClick: () => setDeleteTarget(tpl),
                            },
                          ]}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </BentoCard>
        </div>

        {/* RIGHT COLUMN: Template Workbench */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedTemplate ? (
            <BentoCard bodyClassName="py-12 text-center space-y-3">
              <FileSpreadsheet className="h-8 w-8 mx-auto text-slate-400" />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {isEn
                  ? 'Select a Word or Excel template from the left list, or create a new one.'
                  : 'Chọn một mẫu Word hoặc Excel ở danh sách bên trái, hoặc tạo mẫu mới để bắt đầu.'}
              </p>
              <div className="flex justify-center gap-2">
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => openCreateModal('upload')}
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Upload .docx / .xlsx' : 'Tải lên tệp mẫu'}</span>
                </CompactButton>
                <CompactButton
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => openCreateModal('excel')}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>{isEn ? 'New Excel Template' : 'Tạo mẫu Excel'}</span>
                </CompactButton>
              </div>
            </BentoCard>
          ) : (
            <>
              {/* Selected Template Header + Workflow Tabs */}
              <BentoCard
                title={selectedTemplate.name}
                subtitle={`${selectedTemplate.kind === 'xlsx' ? 'Excel (.xlsx)' : 'Word (.docx)'} · ${selectedTemplate.fileName} · ${formatBytes(selectedTemplate.sizeBytes)} · ${selectedTemplate.variables.length} ${isEn ? 'placeholders' : 'biến điền nhanh'}`}
                actions={
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDownloadOriginal(selectedTemplate)}
                    >
                      <Download className="h-3 w-3" />
                      <span>{isEn ? 'Original' : 'Tải file gốc'}</span>
                    </CompactButton>
                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => handleDuplicateTemplate(selectedTemplate)}
                    >
                      <Copy className="h-3 w-3" />
                      <span>{isEn ? 'Duplicate' : 'Nhân bản'}</span>
                    </CompactButton>
                  </div>
                }
                bodyClassName="space-y-4"
              >
                {selectedTemplate.description && (
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {selectedTemplate.description}
                  </p>
                )}

                {/* Workflow Mode Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5 w-fit max-w-full">
                  {(
                    [
                      {
                        id: 'fill',
                        label: isEn ? 'Fill & Export' : 'Điền form & Xuất file',
                        icon: Eye,
                      },
                      {
                        id: 'batch',
                        label: isEn ? 'Batch Mail-Merge (.zip)' : 'Trộn hàng loạt (.zip)',
                        icon: Layers,
                      },
                      {
                        id: 'edit',
                        label: isEn ? 'Edit Template & Vars' : 'Chỉnh sửa mẫu & Biến',
                        icon: Edit3,
                      },
                    ] as const
                  ).map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-normal transition-colors whitespace-nowrap shrink-0 ${
                          activeTab === tab.id
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* ======================================================= */}
                {/* TAB 1: SINGLE FILL & LIVE PREVIEW                       */}
                {/* ======================================================= */}
                {activeTab === 'fill' && (
                  <div className="space-y-4">
                    {/* Variable Form */}
                    <div className="space-y-3 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {isEn
                            ? `Fill Template Fields (${selectedTemplate.variables.length})`
                            : `Điền dữ liệu vào biến mẫu (${selectedTemplate.variables.length} biến)`}
                        </h3>
                        {selectedTemplate.variables.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CompactButton
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={handleApplyOrgProfile}
                            >
                              <Building2 className="h-3 w-3" />
                              <span>{isEn ? 'Org Auto-fill' : 'Tự điền đơn vị'}</span>
                            </CompactButton>
                            <CompactButton
                              type="button"
                              variant={aiExtractOpen ? 'primary' : 'secondary'}
                              size="sm"
                              onClick={() => setAiExtractOpen((prev) => !prev)}
                            >
                              <Sparkles className="h-3 w-3" />
                              <span>{isEn ? 'AI from Text' : 'AI điền từ tin nhắn'}</span>
                            </CompactButton>
                            <CompactButton
                              type="button"
                              variant="secondary"
                              size="sm"
                              onClick={handleFillSampleData}
                            >
                              <RefreshCw className="h-3 w-3" />
                              <span>{isEn ? 'Fill sample' : 'Điền dữ liệu mẫu'}</span>
                            </CompactButton>
                            <CompactButton
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={handleClearFormValues}
                            >
                              <span>{isEn ? 'Clear' : 'Xóa trắng'}</span>
                            </CompactButton>
                          </div>
                        )}
                      </div>

                      {/* Collapsible AI Text-to-Variables Panel */}
                      {aiExtractOpen && selectedTemplate.variables.length > 0 && (
                        <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/25 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-medium text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                              <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                              <span>
                                {isEn
                                  ? 'Paste Zalo, Email, or Contract Notes for AI Auto-Fill'
                                  : 'Dán tin nhắn Zalo, Email hoặc nội dung hợp đồng để AI tự điền biến'}
                              </span>
                            </p>
                            <CompactButton
                              type="button"
                              variant="primary"
                              size="sm"
                              onClick={() => void handleAiAutoFillVariables()}
                              disabled={aiExtracting || !aiRawText.trim()}
                            >
                              {aiExtracting ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Sparkles className="h-3 w-3" />
                              )}
                              <span>
                                {aiExtracting
                                  ? isEn
                                    ? 'Extracting...'
                                    : 'Đang bóc tách...'
                                  : isEn
                                  ? 'AI Extract & Fill'
                                  : 'AI trích xuất & điền'}
                              </span>
                            </CompactButton>
                          </div>
                          <TextArea
                            value={aiRawText}
                            onChange={(e) => setAiRawText(e.target.value)}
                            rows={3}
                            maxLength={8000}
                            placeholder={
                              isEn
                                ? 'Example: Customer Minh Quang Co., Tax 0109988776, contract value 125.000.000 VND, signed 30/11/2026...'
                                : 'Ví dụ: Khách hàng Công ty TNHH Minh Quang, MST 0109988776, đại diện ông Trần Văn Hùng - Giám đốc, giá trị hợp đồng 125.000.000 đ, ngày ký 30/11/2026...'
                            }
                          />
                        </div>
                      )}

                      {selectedTemplate.variables.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {isEn
                            ? 'No {{variable}} placeholders were detected in this file. You can still download it directly or add {{ten_bien}} placeholders in Word/Excel and re-upload.'
                            : 'Tệp mẫu này chưa có biến dạng {{ten_bien}}. Bạn vẫn có thể tải xuất trực tiếp hoặc thêm các biến {{ten_bien}} trong Word/Excel rồi cập nhật lại.'}
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {selectedTemplate.variables.map((v) => {
                            const val = fieldValues[v.key] ?? '';
                            const moneyField = isMoneyVariableKey(v.key);
                            const wordsPreview =
                              moneyField && val.trim() ? vietnameseCurrencyToWords(val) : '';
                            return (
                              <div key={v.key} className="space-y-1">
                                <TextInput
                                  label={`${v.label} ({{${v.key}}})`}
                                  value={val}
                                  onChange={(e) =>
                                    setFieldValues((prev) => ({ ...prev, [v.key]: e.target.value }))
                                  }
                                  placeholder={v.sampleValue || `Nhập ${v.label.toLowerCase()}...`}
                                  maxLength={300}
                                  showCount={false}
                                />
                                {wordsPreview && (
                                  <div className="flex items-center justify-between gap-2 rounded-md bg-slate-100/80 dark:bg-slate-900/70 px-2 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                                    <span className="truncate italic" title={wordsPreview}>
                                      {wordsPreview}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleApplyCurrencyWords(v.key, wordsPreview)}
                                      className="shrink-0 text-blue-600 dark:text-blue-400 hover:underline font-normal"
                                    >
                                      {isEn ? 'Use words' : 'Đọc ra chữ'}
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Export Output Bar */}
                      <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                        <TextInput
                          containerClassName="flex-1"
                          label={isEn ? 'Output filename' : 'Tên tệp xuất ra'}
                          value={outputFileName}
                          onChange={(e) => setOutputFileName(e.target.value)}
                          placeholder="tai-lieu-hoan-chinh"
                          maxLength={100}
                          showCount={false}
                          rightSlot={
                            <span className="font-mono-tabular text-[11px] text-slate-400">
                              .{selectedTemplate.kind}
                            </span>
                          }
                        />
                        <CompactButton
                          type="button"
                          variant="primary"
                          size="md"
                          onClick={handleExportSingle}
                          disabled={exportingSingle}
                        >
                          {exportingSingle ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Download className="h-3.5 w-3.5" />
                          )}
                          <span>
                            {isEn
                              ? `Export .${selectedTemplate.kind}`
                              : `Xuất tệp .${selectedTemplate.kind}`}
                          </span>
                        </CompactButton>
                      </div>
                    </div>

                    {/* Live Preview Section */}
                    <div className="space-y-2.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {isEn ? 'Live Document Preview' : 'Xem trước trực tiếp'}
                        </h3>
                        <span className="text-[11px] text-slate-500 dark:text-slate-400">
                          {selectedTemplate.kind === 'xlsx'
                            ? isEn
                              ? 'Formulas & Excel styling preserved on export'
                              : 'Giữ nguyên công thức & định dạng Excel khi xuất'
                            : isEn
                            ? 'Original Word styles, fonts & tables preserved on export'
                            : 'Giữ nguyên font chữ, lề & bảng biểu Word khi xuất'}
                        </span>
                      </div>

                      {previewLoading ? (
                        <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>{isEn ? 'Rendering preview...' : 'Đang dựng bản xem trước...'}</span>
                        </div>
                      ) : selectedTemplate.kind === 'docx' ? (
                        <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-950/80 p-5 sm:p-6 max-h-[440px] overflow-y-auto">
                          <div
                            className="prose prose-sm dark:prose-invert max-w-none text-xs leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:dark:border-slate-700 [&_td]:p-2 [&_th]:border [&_th]:border-slate-300 [&_th]:dark:border-slate-700 [&_th]:p-2"
                            dangerouslySetInnerHTML={{
                              __html:
                                renderedDocxHtml ||
                                `<p class="text-slate-400">${isEn ? 'No preview content available.' : 'Không có nội dung xem trước.'}</p>`,
                            }}
                          />
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {xlsxPreviewSheets.length > 1 && (
                            <div className="flex items-center gap-1 overflow-x-auto">
                              {xlsxPreviewSheets.map((s, idx) => (
                                <button
                                  key={`${s.name}-${idx}`}
                                  type="button"
                                  onClick={() => setActiveSheetIdx(idx)}
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-normal transition-colors whitespace-nowrap ${
                                    activeSheetIdx === idx
                                      ? 'bg-emerald-600 text-white'
                                      : 'btn-glass'
                                  }`}
                                >
                                  {s.name}
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-950/80 overflow-x-auto max-h-[420px]">
                            <table className="w-full border-collapse text-left text-xs">
                              <tbody>
                                {(xlsxPreviewSheets[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                                  <tr
                                    key={rIdx}
                                    className="border-b border-slate-200/70 dark:border-slate-800/80 last:border-0 hover:bg-slate-50/80 dark:hover:bg-slate-900/50"
                                  >
                                    <td className="w-8 select-none border-r border-slate-200/70 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 px-2 py-1.5 text-center font-mono-tabular text-[10px] text-slate-400">
                                      {rIdx + 1}
                                    </td>
                                    {row.map((cell, cIdx) => {
                                      const filledCell = substituteTextPreview(cell, fieldValues);
                                      const hasUnfilled = /\{\{[^}]+\}\}/.test(filledCell);
                                      const wasFilled = cell !== filledCell;
                                      const isFormula = filledCell.trim().startsWith('=');
                                      return (
                                        <td
                                          key={cIdx}
                                          className={`border-r border-slate-200/60 dark:border-slate-800/70 last:border-0 px-2.5 py-1.5 align-top max-w-[260px] break-words ${
                                            rIdx === 0
                                              ? 'font-medium text-slate-900 dark:text-slate-100'
                                              : 'text-slate-700 dark:text-slate-200'
                                          } ${
                                            wasFilled
                                              ? 'bg-emerald-50/70 dark:bg-emerald-950/35 text-emerald-900 dark:text-emerald-200'
                                              : hasUnfilled
                                              ? 'bg-blue-50/60 dark:bg-blue-950/30 font-mono text-[11px] text-blue-700 dark:text-blue-300'
                                              : isFormula
                                              ? 'font-mono-tabular text-[11px] text-amber-700 dark:text-amber-300'
                                              : ''
                                          }`}
                                        >
                                          {filledCell || '\u00A0'}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 2: BATCH MAIL-MERGE (.ZIP)                          */}
                {/* ======================================================= */}
                {activeTab === 'batch' && (
                  <div className="space-y-3.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {isEn
                            ? 'Batch Mail-Merge from Excel / CSV'
                            : 'Trộn dữ liệu hàng loạt từ bảng Excel / CSV'}
                        </h3>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {isEn
                            ? 'Paste rows directly from Excel or Google Sheets. First row must match {{variable}} keys.'
                            : 'Copy & dán trực tiếp bảng từ Excel / Google Sheets (dòng đầu là tên biến khớp với mẫu). Hệ thống xuất ra 1 file ZIP gồm nhiều file hoàn chỉnh.'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <CompactButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleDownloadBatchCsvHeader}
                        >
                          <Download className="h-3 w-3" />
                          <span>{isEn ? 'CSV Template' : 'Tải CSV mẫu'}</span>
                        </CompactButton>
                        <CompactButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={handleLoadBatchSample}
                        >
                          <Table2 className="h-3 w-3" />
                          <span>{isEn ? 'Load 3 sample rows' : 'Nạp 3 dòng ví dụ'}</span>
                        </CompactButton>
                      </div>
                    </div>

                    {selectedTemplate.variables.length > 0 && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isEn ? 'Expected columns: ' : 'Tên cột biến của mẫu này: '}
                        <span className="font-mono text-slate-800 dark:text-slate-200">
                          {selectedTemplate.variables.map((v) => v.key).join(', ')}
                        </span>
                      </p>
                    )}

                    <TextArea
                      label={isEn ? 'Paste table (Tab-separated or CSV)' : 'Dán bảng dữ liệu (Excel TSV hoặc CSV)'}
                      value={batchRawText}
                      onChange={(e) => setBatchRawText(e.target.value)}
                      rows={6}
                      maxLength={80000}
                      placeholder={
                        selectedTemplate.variables.length > 0
                          ? `${selectedTemplate.variables.map((v) => v.key).join('\t')}\n...`
                          : 'col1,col2\nval1,val2'
                      }
                    />

                    {/* Parsed Batch Preview Table */}
                    {parsedBatch.rows.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 font-mono-tabular">
                          {isEn
                            ? `Detected ${parsedBatch.rows.length} rows · ${parsedBatch.headers.length} columns`
                            : `Đã nhận diện ${parsedBatch.rows.length} dòng dữ liệu · ${parsedBatch.headers.length} cột`}
                        </p>
                        <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] overflow-x-auto max-h-52">
                          <table className="w-full border-collapse text-left text-[11px]">
                            <thead className="bg-slate-100/90 dark:bg-slate-900/80 border-b border-slate-200 dark:border-slate-800">
                              <tr>
                                <th className="px-2.5 py-1.5 font-medium text-slate-500 w-8">#</th>
                                {parsedBatch.headers.map((h) => (
                                  <th
                                    key={h}
                                    className="px-2.5 py-1.5 font-mono font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                                  >
                                    {h}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {parsedBatch.rows.slice(0, 10).map((row, idx) => (
                                <tr
                                  key={idx}
                                  className="border-b border-slate-200/60 dark:border-slate-800/60 last:border-0"
                                >
                                  <td className="px-2.5 py-1.5 font-mono-tabular text-slate-400">
                                    {idx + 1}
                                  </td>
                                  {parsedBatch.headers.map((h) => (
                                    <td
                                      key={h}
                                      className="px-2.5 py-1.5 text-slate-700 dark:text-slate-200 max-w-[200px] truncate"
                                    >
                                      {row[h] || '—'}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                      <TextInput
                        containerClassName="flex-1"
                        label={
                          isEn
                            ? 'Filename pattern per row (supports {{variable}})'
                            : 'Quy tắc đặt tên từng tệp (hỗ trợ {{ten_bien}})'
                        }
                        value={batchFilePattern}
                        onChange={(e) => setBatchFilePattern(e.target.value)}
                        placeholder="hop-dong-{{so_hop_dong}}-{{ben_a_ten}}"
                        maxLength={120}
                        showCount={false}
                      />
                      <CompactButton
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={handleExportBatchZip}
                        disabled={parsedBatch.rows.length === 0 || exportingBatch}
                      >
                        {exportingBatch ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileArchive className="h-3.5 w-3.5" />
                        )}
                        <span>
                          {isEn
                            ? `Export ${parsedBatch.rows.length || 0} files (.zip)`
                            : `Xuất hàng loạt (${parsedBatch.rows.length || 0} tệp .zip)`}
                        </span>
                      </CompactButton>
                    </div>
                  </div>
                )}

                {/* ======================================================= */}
                {/* TAB 3: EDIT METADATA, VARIABLES & SOURCE                */}
                {/* ======================================================= */}
                {activeTab === 'edit' && (
                  <div className="space-y-4 border-t border-slate-200/70 dark:border-white/[0.06] pt-3.5">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <TextInput
                        label={isEn ? 'Template Name' : 'Tên mẫu template'}
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        maxLength={120}
                      />
                      <div className="space-y-1">
                        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                          {isEn ? 'Category' : 'Danh mục'}
                        </label>
                        <AppSelect
                          value={editCategory}
                          onValueChange={(v) => setEditCategory(v as TemplateCategory)}
                          aria-label={isEn ? 'Template category' : 'Danh mục mẫu'}
                        >
                          {TEMPLATE_CATEGORIES.map((c) => (
                            <option key={c.id} value={c.id}>
                              {isEn ? c.labelEn : c.labelVi}
                            </option>
                          ))}
                        </AppSelect>
                      </div>
                    </div>

                    <TextArea
                      label={isEn ? 'Description' : 'Mô tả ngắn'}
                      value={editDescription}
                      onChange={(e) => setEditDescription(e.target.value)}
                      rows={2}
                      maxLength={300}
                    />

                    {/* Replace Binary File */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/40 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                          {isEn ? 'Template File Binary' : 'Tệp nguồn (.docx / .xlsx)'}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {selectedTemplate.fileName} · {formatBytes(selectedTemplate.sizeBytes)}
                        </p>
                      </div>
                      <div>
                        <input
                          ref={replaceFileInputRef}
                          type="file"
                          accept=".docx,.xlsx"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleReplaceTemplateFile(f);
                            e.target.value = '';
                          }}
                        />
                        <CompactButton
                          type="button"
                          variant="secondary"
                          size="sm"
                          onClick={() => replaceFileInputRef.current?.click()}
                        >
                          <Upload className="h-3 w-3" />
                          <span>{isEn ? 'Replace .docx / .xlsx' : 'Tải lên file thay thế'}</span>
                        </CompactButton>
                      </div>
                    </div>

                    {/* In-App Source Editor (for templates created in-app) */}
                    {selectedTemplate.kind === 'docx' &&
                      (selectedTemplate.sourceHtml !== undefined ||
                        selectedTemplate.sourceText !== undefined) && (
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isEn ? 'Word Template Content' : 'Soạn thảo nội dung mẫu Word'}
                            </span>
                            <div className="inline-flex items-center rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  if (editWordEditorMode !== 'tiptap') {
                                    setEditWordHtml(wordSourceTextToHtml(editWordSource));
                                    setEditWordResetKey((k) => k + 1);
                                    setEditWordEditorMode('tiptap');
                                  }
                                }}
                                className={`h-6 px-2.5 rounded text-[11px] font-normal transition-colors ${
                                  editWordEditorMode === 'tiptap'
                                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {isEn ? 'Tiptap Visual' : 'Trình soạn Tiptap'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  if (editWordEditorMode !== 'text') {
                                    setEditWordSource(htmlToPlainTemplateText(editWordHtml));
                                    setEditWordEditorMode('text');
                                  }
                                }}
                                className={`h-6 px-2.5 rounded text-[11px] font-normal transition-colors ${
                                  editWordEditorMode === 'text'
                                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                                }`}
                              >
                                {isEn ? 'Plain Text' : 'Văn bản thuần'}
                              </button>
                            </div>
                          </div>

                          {editWordEditorMode === 'tiptap' ? (
                            <TemplateWordTiptapEditor
                              editorKey={`${selectedTemplate.id}-${editWordResetKey}`}
                              value={editWordHtml}
                              onChange={setEditWordHtml}
                              quickTokens={quickWordTokens}
                              minHeightClass="min-h-[260px] max-h-[440px]"
                            />
                          ) : (
                            <TextArea
                              label={
                                isEn
                                  ? 'Editable Word Template Content (use # Heading, | Table |, {{variable}})'
                                  : 'Nội dung mẫu Word trực tiếp (hỗ trợ # Tiêu đề, | Bảng |, {{ten_bien}})'
                              }
                              value={editWordSource}
                              onChange={(e) => setEditWordSource(e.target.value)}
                              rows={9}
                              maxLength={20000}
                            />
                          )}
                        </div>
                      )}

                    {selectedTemplate.kind === 'xlsx' && selectedTemplate.sourceSheets !== undefined && (
                      <div className="space-y-2.5">
                        <TextInput
                          label={isEn ? 'Worksheet Name' : 'Tên trang tính (Sheet)'}
                          value={editExcelSheetName}
                          onChange={(e) => setEditExcelSheetName(e.target.value)}
                          maxLength={31}
                        />
                        <TextArea
                          label={
                            isEn
                              ? 'Editable Sheet Cells (Tab/Comma separated, supports =SUM() & {{variable}})'
                              : 'Nội dung bảng tính (phân tách bằng Tab hoặc dấu phẩy, hỗ trợ công thức =SUM() & {{ten_bien}})'
                          }
                          value={editExcelTsv}
                          onChange={(e) => setEditExcelTsv(e.target.value)}
                          rows={9}
                          maxLength={30000}
                        />
                      </div>
                    )}

                    {/* Variable Label & Sample Customizer */}
                    {editVariables.length > 0 && (
                      <div className="space-y-2">
                        <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                          {isEn ? 'Customize Variable Labels & Samples' : 'Tùy chỉnh nhãn hiển thị & dữ liệu mẫu cho từng biến'}
                        </h3>
                        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                          {editVariables.map((v, idx) => (
                            <div
                              key={v.key}
                              className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-md border border-slate-200/70 dark:border-white/[0.06] p-2"
                            >
                              <div className="sm:col-span-3 font-mono text-[11px] text-blue-700 dark:text-blue-300 truncate">
                                {`{{${v.key}}}`}
                              </div>
                              <div className="sm:col-span-4">
                                <TextInput
                                  value={v.label}
                                  onChange={(e) =>
                                    setEditVariables((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, label: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder={isEn ? 'Display label' : 'Nhãn hiển thị'}
                                  maxLength={80}
                                  showCount={false}
                                />
                              </div>
                              <div className="sm:col-span-5">
                                <TextInput
                                  value={v.sampleValue || ''}
                                  onChange={(e) =>
                                    setEditVariables((prev) =>
                                      prev.map((item, i) =>
                                        i === idx ? { ...item, sampleValue: e.target.value } : item
                                      )
                                    )
                                  }
                                  placeholder={isEn ? 'Sample value' : 'Giá trị mẫu gợi ý'}
                                  maxLength={160}
                                  showCount={false}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.06]">
                      <CompactButton
                        type="button"
                        variant="danger"
                        size="md"
                        onClick={() => setDeleteTarget(selectedTemplate)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Delete Template' : 'Xóa mẫu này'}</span>
                      </CompactButton>
                      <CompactButton
                        type="button"
                        variant="primary"
                        size="md"
                        onClick={handleSaveTemplateEdits}
                        disabled={savingEdit}
                      >
                        {savingEdit ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Save className="h-3.5 w-3.5" />
                        )}
                        <span>{isEn ? 'Save Changes' : 'Lưu cấu hình mẫu'}</span>
                      </CompactButton>
                    </div>
                  </div>
                )}
              </BentoCard>
            </>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* CREATE / UPLOAD TEMPLATE MODAL                                      */}
      {/* =================================================================== */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title={isEn ? 'Add Word or Excel Template' : 'Thêm mẫu Template Word / Excel'}
        subtitle={
          isEn
            ? 'Upload an existing .docx/.xlsx file or create a reusable template directly in the app.'
            : 'Tải lên tệp Word/Excel có sẵn hoặc soạn mẫu mới kèm biến {{ten_bien}} ngay trong ứng dụng.'
        }
        maxWidthClass={createMode === 'word' ? 'max-w-3xl' : 'max-w-2xl'}
        footer={
          <div className="flex items-center justify-end gap-2">
            <CompactButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setCreateOpen(false)}
            >
              <span>{isEn ? 'Cancel' : 'Hủy'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              onClick={handleCreateTemplateSubmit}
              disabled={creatingTemplate || uploadParsing}
            >
              {creatingTemplate ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{isEn ? 'Save Template' : 'Lưu vào kho mẫu'}</span>
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Mode Selector */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
            {(
              [
                { id: 'upload', label: isEn ? 'Upload File' : 'Tải lên .docx / .xlsx', icon: Upload },
                { id: 'word', label: isEn ? 'Build Word' : 'Tạo mẫu Word', icon: FileText },
                { id: 'excel', label: isEn ? 'Build Excel' : 'Tạo mẫu Excel', icon: FileSpreadsheet },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setCreateMode(m.id)}
                  className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-normal transition-colors whitespace-nowrap ${
                    createMode === m.id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </div>

          {/* Common Metadata */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <TextInput
              label={isEn ? 'Template Name' : 'Tên mẫu'}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={isEn ? 'e.g. Service Contract 2026' : 'VD: Hợp đồng lao động 2026'}
              maxLength={120}
            />
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isEn ? 'Category' : 'Danh mục'}
              </label>
              <AppSelect
                value={newCategory}
                onValueChange={(v) => setNewCategory(v as TemplateCategory)}
                aria-label={isEn ? 'New template category' : 'Danh mục mẫu mới'}
              >
                {TEMPLATE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {isEn ? c.labelEn : c.labelVi}
                  </option>
                ))}
              </AppSelect>
            </div>
          </div>

          <TextInput
            label={isEn ? 'Short Description (optional)' : 'Mô tả ngắn (tùy chọn)'}
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            placeholder={
              isEn
                ? 'Briefly describe when to use this template...'
                : 'Mô tả ngắn mục đích sử dụng của biểu mẫu này...'
            }
            maxLength={240}
            showCount={false}
          />

          {/* Mode A: Upload .docx / .xlsx */}
          {createMode === 'upload' && (
            <div className="space-y-3">
              <input
                ref={uploadInputRef}
                type="file"
                accept=".docx,.xlsx"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadInspectFile(f);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="w-full rounded-lg border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 hover:border-blue-500/70 p-6 text-center transition-colors"
              >
                {uploadParsing ? (
                  <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
                    <span>{isEn ? 'Inspecting placeholders...' : 'Đang phân tích cấu trúc & quét biến...'}</span>
                  </div>
                ) : uploadFileMeta ? (
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {uploadFileMeta.fileName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {uploadFileMeta.kind === 'xlsx' ? 'Excel .xlsx' : 'Word .docx'} ·{' '}
                      {formatBytes(uploadFileMeta.sizeBytes)} · {uploadFileMeta.variables.length}{' '}
                      {isEn ? 'variables detected' : 'biến được nhận diện'}
                    </p>
                    <p className="text-[11px] text-blue-600 dark:text-blue-400 pt-1">
                      {isEn ? 'Click to choose a different file' : 'Bấm để chọn tệp khác'}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-1.5">
                    <Upload className="h-6 w-6 text-slate-400" />
                    <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isEn ? 'Click to select a Word (.docx) or Excel (.xlsx) file' : 'Bấm để chọn tệp Word (.docx) hoặc Excel (.xlsx)'}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? 'Tip: put {{customer_name}}, {{date}}, {{amount}} inside your Word/Excel cells — up to 5 MB.'
                        : 'Mẹo: Đặt sẵn biến dạng {{ten_khach_hang}}, {{ngay_ky}}, {{so_tien}} trong file Word/Excel — tối đa 5 MB.'}
                    </p>
                  </div>
                )}
              </button>

              {uploadFileMeta && uploadFileMeta.variables.length > 0 && (
                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] p-3 space-y-1">
                  <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200">
                    {isEn ? 'Detected placeholders:' : 'Các biến điền nhanh đã nhận diện:'}
                  </p>
                  <p className="font-mono text-[11px] text-blue-700 dark:text-blue-300 leading-relaxed">
                    {uploadFileMeta.variables.map((v) => `{{${v.key}}}`).join(' · ')}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Mode B: Create Word (.docx) directly */}
          {createMode === 'word' && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isEn ? 'Word Template Editor' : 'Soạn thảo nội dung mẫu Word'}
                </span>
                <div className="inline-flex items-center rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (newWordEditorMode !== 'tiptap') {
                        setNewWordHtml(wordSourceTextToHtml(newWordText));
                        setNewWordResetKey((k) => k + 1);
                        setNewWordEditorMode('tiptap');
                      }
                    }}
                    className={`h-6 px-2.5 rounded text-[11px] font-normal transition-colors ${
                      newWordEditorMode === 'tiptap'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {isEn ? 'Tiptap Visual' : 'Trình soạn Tiptap'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (newWordEditorMode !== 'text') {
                        setNewWordText(htmlToPlainTemplateText(newWordHtml));
                        setNewWordEditorMode('text');
                      }
                    }}
                    className={`h-6 px-2.5 rounded text-[11px] font-normal transition-colors ${
                      newWordEditorMode === 'text'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {isEn ? 'Plain Text' : 'Văn bản thuần'}
                  </button>
                </div>
              </div>

              {newWordEditorMode === 'tiptap' ? (
                <TemplateWordTiptapEditor
                  editorKey={`create-word-${newWordResetKey}`}
                  value={newWordHtml}
                  onChange={setNewWordHtml}
                  quickTokens={quickWordTokens}
                  minHeightClass="min-h-[250px] max-h-[380px]"
                />
              ) : (
                <>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn ? 'Insert variable:' : 'Chèn nhanh biến:'}
                    </span>
                    {quickWordTokens.map((tok) => (
                      <button
                        key={tok}
                        type="button"
                        onClick={() => setNewWordText((prev) => `${prev} ${tok}`)}
                        className="btn-glass h-6 px-2 font-mono text-[10px]"
                      >
                        {tok}
                      </button>
                    ))}
                  </div>
                  <TextArea
                    label={
                      isEn
                        ? 'Word Content (# Title, ## Heading, | Table |, {{variable}})'
                        : 'Nội dung mẫu Word (# Tiêu đề, ## Mục lớn, | Bảng |, {{ten_bien}})'
                    }
                    value={newWordText}
                    onChange={(e) => setNewWordText(e.target.value)}
                    rows={10}
                    maxLength={20000}
                  />
                </>
              )}
            </div>
          )}

          {/* Mode C: Create Excel (.xlsx) directly */}
          {createMode === 'excel' && (
            <div className="space-y-2.5">
              <TextInput
                label={isEn ? 'Sheet Name' : 'Tên trang tính (Sheet)'}
                value={newExcelSheetName}
                onChange={(e) => setNewExcelSheetName(e.target.value)}
                maxLength={31}
              />
              <TextArea
                label={
                  isEn
                    ? 'Spreadsheet Rows (Tab or comma separated; supports =SUM() & {{variable}})'
                    : 'Dữ liệu bảng tính (phân tách bằng Tab hoặc dấu phẩy; hỗ trợ công thức =SUM() & {{ten_bien}})'
                }
                value={newExcelTsv}
                onChange={(e) => setNewExcelTsv(e.target.value)}
                rows={9}
                maxLength={30000}
              />
            </div>
          )}
        </div>
      </Modal>

      {/* Organization Auto-Fill Profile Modal */}
      <Modal
        open={orgProfileOpen}
        onClose={() => setOrgProfileOpen(false)}
        title={isEn ? 'Organization Auto-fill Profile' : 'Hồ sơ đơn vị (Tự điền nhanh)'}
        subtitle={
          isEn
            ? 'Save your company/agency details once to auto-fill matching template variables with one click.'
            : 'Lưu sẵn thông tin cơ quan / doanh nghiệp một lần để bấm "Tự điền đơn vị" trên mọi mẫu hợp đồng, báo giá và đề nghị.'
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <CompactButton
              type="button"
              variant="ghost"
              size="md"
              onClick={() => setOrgProfileOpen(false)}
            >
              <span>{isEn ? 'Cancel' : 'Hủy'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => void handleSaveOrgProfile()}
              disabled={savingOrgProfile}
            >
              <Save className="h-3.5 w-3.5" />
              <span>{isEn ? 'Save Profile' : 'Lưu hồ sơ'}</span>
            </CompactButton>
          </div>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <TextInput
            containerClassName="sm:col-span-2"
            label={isEn ? 'Company / Agency Name' : 'Tên công ty / cơ quan'}
            value={orgProfileDraft.companyName}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, companyName: e.target.value }))
            }
            placeholder="Công ty Cổ phần Giải pháp TM Document"
            maxLength={160}
            showCount={false}
          />
          <TextInput
            label={isEn ? 'Tax Code (MST)' : 'Mã số thuế (MST)'}
            value={orgProfileDraft.taxCode}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, taxCode: e.target.value }))
            }
            placeholder="0108991234"
            maxLength={32}
            showCount={false}
          />
          <TextInput
            label={isEn ? 'Phone / Hotline' : 'Số điện thoại'}
            value={orgProfileDraft.phone}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, phone: e.target.value }))
            }
            placeholder="0912345678"
            maxLength={32}
            showCount={false}
          />
          <TextInput
            containerClassName="sm:col-span-2"
            label={isEn ? 'Address' : 'Địa chỉ trụ sở'}
            value={orgProfileDraft.address}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, address: e.target.value }))
            }
            placeholder="128 Nguyễn Trãi, Thanh Xuân, Hà Nội"
            maxLength={200}
            showCount={false}
          />
          <TextInput
            label={isEn ? 'Legal Representative & Title' : 'Người đại diện & Chức vụ'}
            value={orgProfileDraft.representative}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, representative: e.target.value }))
            }
            placeholder="Bà Trần Thị Thu Hà — Giám đốc"
            maxLength={120}
            showCount={false}
          />
          <TextInput
            label={isEn ? 'Department' : 'Phòng ban / Bộ phận'}
            value={orgProfileDraft.department}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, department: e.target.value }))
            }
            placeholder="Phòng Hành chính — Tổng hợp"
            maxLength={120}
            showCount={false}
          />
          <TextInput
            containerClassName="sm:col-span-2"
            label={isEn ? 'Default Preparer / Staff Name' : 'Người lập biểu / Đề nghị mặc định'}
            value={orgProfileDraft.preparerName}
            onChange={(e) =>
              setOrgProfileDraft((prev) => ({ ...prev, preparerName: e.target.value }))
            }
            placeholder="Lê Thị Thanh Mai"
            maxLength={120}
            showCount={false}
          />
          <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={orgProfileDraft.autoFillTodayDate}
              onChange={(e) =>
                setOrgProfileDraft((prev) => ({ ...prev, autoFillTodayDate: e.target.checked }))
              }
              className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
            />
            <span>
              {isEn
                ? 'Automatically fill date fields ({{ngay_ky}}, {{ngay_lap}}, {{thang_nam}}) with today'
                : 'Tự động điền ngày hôm nay vào các biến ngày tháng ({{ngay_ky}}, {{ngay_lap}}, {{thang_nam}})'}
            </span>
          </label>
        </div>
      </Modal>

      {/* Delete Confirmation Modal */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        variant="danger"
        title={isEn ? 'Delete Template?' : 'Xóa mẫu Template?'}
        description={
          isEn
            ? `Are you sure you want to remove "${deleteTarget?.name || ''}" from your local library?`
            : `Bạn có chắc muốn xóa mẫu "${deleteTarget?.name || ''}" khỏi thiết bị này? Bạn có thể khôi phục từ bản sao lưu nếu đã sao lưu.`
        }
        confirmLabel={isEn ? 'Delete' : 'Xóa mẫu'}
        cancelLabel={isEn ? 'Cancel' : 'Hủy'}
      />
    </BasePage>
  );
}
