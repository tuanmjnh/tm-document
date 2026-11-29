'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileSpreadsheet,
  FolderTree,
  Loader2,
  Save,
  Upload,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PRESET_LIMITS,
  parseCategoryImport,
  parsePresetFile,
  presetFileName,
  serializePresetFile,
  type AiCategoryMatchMode,
  type AiCategoryNode,
  type AiPresetCsvTemplate,
  type AiPresetOutputFormat,
  type AiPresetScope,
  type AiPromptPreset,
  type PresetTransferEntry,
} from '@/shared/ai/presets';
import { detectCsvTemplate } from '@/shared/ai/product-csv';
import { saveAiPreset } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { Modal } from '@/components/ui/Overlays';

export interface AiPresetModalProps {
  open: boolean;
  onClose: () => void;
  preset?: AiPromptPreset | null;
  defaultScope?: AiPresetScope;
  onSaved?: (savedPreset: AiPromptPreset) => void;
}

interface PresetFormState {
  id: string;
  name: string;
  scope: AiPresetScope;
  outputFormat: AiPresetOutputFormat;
  description: string;
  sample: string;
  categoryMode: AiCategoryMatchMode;
  categories: AiCategoryNode[];
  csvTemplate?: AiPresetCsvTemplate;
  extraTagsText: string;
  builtIn?: boolean;
}

function createInitialForm(
  preset: AiPromptPreset | null | undefined,
  defaultScope: AiPresetScope
): PresetFormState {
  if (preset) {
    return {
      id: preset.id,
      name: preset.name,
      scope: preset.scope,
      outputFormat: preset.outputFormat,
      description: preset.description,
      sample: preset.sample,
      categoryMode: preset.categoryMode || 'auto',
      categories: preset.categories ? [...preset.categories] : [],
      csvTemplate: preset.csvTemplate ? { ...preset.csvTemplate } : undefined,
      extraTagsText: preset.csvTemplate?.extraTags?.join(', ') || '',
      builtIn: preset.builtIn,
    };
  }
  return {
    id: '',
    name: '',
    scope: defaultScope,
    outputFormat: 'auto',
    description: '',
    sample: '',
    categoryMode: 'auto',
    categories: [],
    csvTemplate: undefined,
    extraTagsText: '',
    builtIn: false,
  };
}

export function AiPresetModal({
  open,
  onClose,
  preset,
  defaultScope = 'all',
  onSaved,
}: AiPresetModalProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const isEditing = Boolean(preset?.id);

  const [form, setForm] = useState<PresetFormState>(() => createInitialForm(preset, defaultScope));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const presetFileInputRef = useRef<HTMLInputElement | null>(null);
  const categoryFileInputRef = useRef<HTMLInputElement | null>(null);
  const csvSampleInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      setForm(createInitialForm(preset, defaultScope));
      setError(null);
      setNotice(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [open, preset, defaultScope]);

  const handleImportSingleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parsePresetFile(text);
    if (!parsed.ok) {
      setError(
        parsed.error === 'not-json'
          ? isEn
            ? 'Selected file is not valid JSON.'
            : 'Tệp đã chọn không phải định dạng JSON hợp lệ.'
          : parsed.error === 'empty'
          ? isEn
            ? 'No valid preset found in file.'
            : 'Không tìm thấy preset hợp lệ nào trong tệp.'
          : isEn
          ? 'Unsupported JSON preset schema.'
          : 'Cấu trúc tệp JSON preset không đúng định dạng.'
      );
      return;
    }
    const first: PresetTransferEntry = parsed.entries[0];
    setForm((prev) => ({
      ...prev,
      name: first.name,
      scope: first.scope || prev.scope,
      outputFormat: first.outputFormat || prev.outputFormat,
      description: first.description || '',
      sample: first.sample || '',
      categoryMode: first.categoryMode || 'auto',
      categories: first.categories ? [...first.categories] : [],
      csvTemplate: first.csvTemplate ? { ...first.csvTemplate } : prev.csvTemplate,
      extraTagsText: first.csvTemplate?.extraTags?.join(', ') || prev.extraTagsText,
    }));
    setError(null);
    setNotice(
      isEn
        ? `Loaded preset "${first.name}" from JSON.`
        : `Đã nạp cấu hình "${first.name}" từ tệp JSON.`
    );
  };

  const handleImportCsvTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const spec = detectCsvTemplate(text, file.name);
      if (spec.headers.length === 0) {
        setError(
          isEn
            ? 'Could not detect CSV column headers in this file.'
            : 'Không đọc được dòng tiêu đề cột từ tệp CSV này.'
        );
        return;
      }
      const nextTpl: AiPresetCsvTemplate = {
        mode: spec.mode,
        name: spec.name,
        headers: spec.headers,
        sampleRows: spec.sampleRows,
        extraTags: spec.detectedExtraTags,
        status: spec.detectedStatus,
        manageStock: spec.detectedManageStock,
      };
      setForm((prev) => ({
        ...prev,
        outputFormat: 'csv',
        csvTemplate: nextTpl,
        extraTagsText: spec.detectedExtraTags?.join(', ') || prev.extraTagsText,
      }));
      setError(null);
      setNotice(
        isEn
          ? `Attached CSV template "${file.name}" (${spec.headers.length} columns).`
          : `Đã gắn mẫu CSV "${file.name}" (${spec.headers.length} cột${
              spec.mode === 'product-25' ? ' · chuẩn sản phẩm biến thể' : ''
            }).`
      );
    } catch {
      setError(isEn ? 'Failed to read CSV file.' : 'Không thể đọc tệp CSV mẫu.');
    }
  };

  const handleExportCurrent = () => {
    const cleanName = form.name.trim();
    if (!cleanName) return;
    const extraTags = form.extraTagsText
      .split(/[,;|]/)
      .map((s) => s.trim())
      .filter(Boolean);
    const csvTpl = form.csvTemplate
      ? {
          ...form.csvTemplate,
          ...(extraTags.length ? { extraTags } : { extraTags: undefined }),
        }
      : undefined;
    const content = serializePresetFile([
      {
        ...(form.id ? { id: form.id } : {}),
        name: cleanName,
        scope: form.scope,
        outputFormat: form.outputFormat,
        description: form.description,
        sample: form.sample,
        ...(form.categories.length
          ? { categoryMode: form.categoryMode, categories: form.categories }
          : {}),
        ...(csvTpl ? { csvTemplate: csvTpl } : {}),
      },
    ]);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = presetFileName(cleanName);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(isEn ? 'Exported preset JSON.' : 'Đã xuất tệp cấu hình JSON.');
  };

  const handleImportCategories = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const nodes = parseCategoryImport(text);
    if (nodes.length === 0) {
      setError(
        isEn
          ? 'Could not parse categories from this CSV/JSON file (needs title/name & slug columns).'
          : 'Không đọc được danh mục từ tệp CSV/JSON (cần các cột title/name, slug).'
      );
      return;
    }
    setForm((prev) => ({ ...prev, categories: nodes }));
    setError(null);
    setNotice(
      isEn
        ? `Imported ${nodes.length} categories.`
        : `Đã nạp ${nodes.length} danh mục hợp lệ.`
    );
  };

  const handleSave = async () => {
    const cleanName = form.name.trim();
    if (!cleanName) {
      setError(isEn ? 'Preset name is required.' : 'Vui lòng nhập tên preset.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const extraTags = form.extraTagsText
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);
      const csvTpl = form.csvTemplate
        ? {
            ...form.csvTemplate,
            ...(extraTags.length ? { extraTags } : { extraTags: undefined }),
          }
        : undefined;
      const nextPreset: AiPromptPreset = {
        id: form.id || `preset-${crypto.randomUUID().slice(0, 8)}`,
        name: cleanName,
        scope: form.scope,
        outputFormat: form.outputFormat,
        description: form.description.trim(),
        sample: form.sample.trim(),
        ...(form.categories.length > 0
          ? { categoryMode: form.categoryMode, categories: form.categories }
          : {}),
        ...(csvTpl ? { csvTemplate: csvTpl } : {}),
        builtIn: form.builtIn,
        updatedAt: new Date().toISOString(),
      };
      await saveAiPreset(nextPreset);
      toast.success(
        isEn
          ? isEditing
            ? 'Updated AI preset.'
            : 'Created AI preset.'
          : isEditing
          ? 'Đã cập nhật preset AI.'
          : 'Đã tạo mới preset AI.'
      );
      onSaved?.(nextPreset);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : isEn ? 'Failed to save preset.' : 'Lỗi khi lưu preset.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!saving) onClose();
      }}
      title={
        isEditing
          ? isEn
            ? 'Edit AI Preset'
            : 'Chỉnh sửa Preset AI'
          : isEn
          ? 'New AI Preset'
          : 'Tạo Preset AI mới'
      }
      subtitle={
        isEn
          ? 'Configure reusable prompt instructions, output format, sample reference & optional categories.'
          : 'Lưu cấu hình prompt hướng dẫn, định dạng đầu ra, mẫu tham khảo và danh mục dùng lại trên mọi công cụ.'
      }
      maxWidthClass="max-w-xl"
      footer={
        <>
          <CompactButton variant="ghost" onClick={onClose} disabled={saving}>
            {isEn ? 'Cancel' : 'Hủy'}
          </CompactButton>
          <CompactButton variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{isEn ? 'Save preset' : 'Lưu preset'}</span>
          </CompactButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {!isEditing ? (
              <CompactButton
                variant="secondary"
                onClick={() => presetFileInputRef.current?.click()}
              >
                <Upload className="h-3.5 w-3.5" />
                <span>{isEn ? 'Import JSON' : 'Nhập từ tệp JSON'}</span>
              </CompactButton>
            ) : (
              <CompactButton
                variant="secondary"
                onClick={handleExportCurrent}
                disabled={!form.name.trim()}
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isEn ? 'Export JSON' : 'Xuất tệp JSON'}</span>
              </CompactButton>
            )}
          </div>
          <input
            ref={presetFileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportSingleFile}
          />
          <input
            ref={categoryFileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="hidden"
            onChange={handleImportCategories}
          />
          <input
            ref={csvSampleInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={handleImportCsvTemplate}
          />
        </div>

        <TextInput
          label={isEn ? 'Preset name *' : 'Tên preset *'}
          placeholder={
            isEn
              ? 'e.g. Price list extractor, VN Admin formatter...'
              : 'VD: Trích xuất bảng giá JSON, Chuẩn hóa NĐ 30...'
          }
          value={form.name}
          onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
          maxLength={PRESET_LIMITS.name}
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Target tool scope' : 'Phạm vi công cụ'}
            </label>
            <AppSelect
              value={form.scope}
              onValueChange={(v) => setForm((prev) => ({ ...prev, scope: v as AiPresetScope }))}
              aria-label={isEn ? 'Target tool scope' : 'Phạm vi công cụ'}
            >
              <option value="all">{isEn ? 'All tools' : 'Tất cả công cụ'}</option>
              <option value="extract">{isEn ? 'AI Extract (PDF/Docs)' : 'Trích xuất AI (PDF/Tài liệu)'}</option>
              <option value="editor">{isEn ? 'Document Editor (NĐ 30)' : 'Soạn thảo & Thể thức'}</option>
              <option value="pdf">{isEn ? 'PDF & DOCX Tools' : 'Công cụ PDF & DOCX'}</option>
              <option value="convert">{isEn ? 'Document Converter' : 'Chuyển đổi tài liệu'}</option>
              <option value="image">{isEn ? 'Image & Vision Studio' : 'Studio Ảnh & OCR'}</option>
              <option value="utilities">{isEn ? 'TM Utilities & Rich Editor' : 'Bộ Tiện ích & Trình soạn thảo'}</option>
            </AppSelect>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
              {isEn ? 'Output format' : 'Định dạng đầu ra ưu tiên'}
            </label>
            <AppSelect
              value={form.outputFormat}
              onValueChange={(v) =>
                setForm((prev) => ({ ...prev, outputFormat: v as AiPresetOutputFormat }))
              }
              aria-label={isEn ? 'Output format' : 'Định dạng đầu ra ưu tiên'}
            >
              <option value="auto">{isEn ? 'Auto (follow prompt)' : 'Tự động theo prompt'}</option>
              <option value="text">{isEn ? 'Plain Text (.txt)' : 'Văn bản thuần (.txt)'}</option>
              <option value="markdown">{isEn ? 'Markdown (.md)' : 'Markdown (.md)'}</option>
              <option value="json">{isEn ? 'Structured JSON (.json)' : 'JSON cấu trúc (.json)'}</option>
              <option value="csv">{isEn ? 'CSV Table (.csv)' : 'Bảng CSV (.csv)'}</option>
              <option value="html">{isEn ? 'Clean HTML (.html)' : 'HTML sạch (Tiptap/TinyMCE)'}</option>
            </AppSelect>
          </div>
        </div>

        <TextArea
          label={isEn ? 'System instructions / Prompt rules' : 'Hướng dẫn xử lý / Quy tắc prompt'}
          hint={
            isEn
              ? 'Highest priority rules injected into AI system instructions when this preset is active.'
              : 'Quy tắc ưu tiên cao nhất được ghép vào hướng dẫn hệ thống của AI khi chọn preset này.'
          }
          placeholder={
            isEn
              ? 'Describe how AI should extract, format, translate, or structure the input...'
              : 'Mô tả chi tiết cách AI cần trích xuất, phân loại, viết lại hoặc chuẩn hóa nội dung...'
          }
          rows={4}
          maxLength={PRESET_LIMITS.description}
          value={form.description}
          onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
        />

        <TextArea
          label={isEn ? 'Reference sample (optional)' : 'Mẫu kết quả tham khảo (tùy chọn)'}
          hint={
            isEn
              ? 'AI will imitate the structure, naming convention, and tone without copying dummy values.'
              : 'AI sẽ bắt chước cấu trúc, cách đặt tên khóa và văn phong — không sao chép dữ liệu mẫu.'
          }
          placeholder={
            isEn
              ? 'Paste an example JSON object, Markdown table, or formatted paragraph...'
              : 'Dán ví dụ cấu trúc JSON, bảng Markdown hoặc đoạn văn mẫu...'
          }
          rows={4}
          maxLength={PRESET_LIMITS.sample}
          value={form.sample}
          onChange={(e) => setForm((prev) => ({ ...prev, sample: e.target.value }))}
          className="font-mono text-[11px]"
        />

        {/* Optional Custom CSV Template (upload any sample .csv to define exact export columns) */}
        <div className="space-y-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                {isEn ? 'Custom CSV output template (optional)' : 'Mẫu cột xuất CSV (tùy chọn)'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Upload any sample .csv file so AI outputs exact matching columns & Excel UTF-8 BOM.'
                  : 'Tải lên bất kỳ file .csv mẫu nào để AI trích xuất đúng thứ tự cột, biến thể & chuẩn Excel.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <CompactButton
                variant="secondary"
                onClick={() => csvSampleInputRef.current?.click()}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>{isEn ? 'Upload .CSV sample' : 'Nạp file .CSV mẫu'}</span>
              </CompactButton>
              {form.csvTemplate && (
                <CompactButton
                  variant="ghost"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      csvTemplate: undefined,
                      extraTagsText: '',
                    }))
                  }
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Clear' : 'Gỡ'}</span>
                </CompactButton>
              )}
            </div>
          </div>

          {form.csvTemplate && (
            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2.5 py-1.5">
                <FileSpreadsheet className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono-tabular truncate">
                  {form.csvTemplate.name || 'template.csv'} · {form.csvTemplate.headers.length}{' '}
                  {isEn ? 'columns' : 'cột'}
                  {form.csvTemplate.mode === 'product-25'
                    ? isEn
                      ? ' (Auto variants & category tree)'
                      : ' (Tự tách biến thể & danh mục)'
                    : ''}
                </span>
              </div>
              <p className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400 break-all">
                {form.csvTemplate.headers.join(', ')}
              </p>
              {form.csvTemplate.mode === 'product-25' && (
                <TextInput
                  label={isEn ? 'Brand / extra tags (comma-separated)' : 'Thẻ thương hiệu bổ sung (cách nhau dấu phẩy)'}
                  placeholder="hoa-phat, the-one"
                  maxLength={160}
                  value={form.extraTagsText}
                  onChange={(e) => setForm((prev) => ({ ...prev, extraTagsText: e.target.value }))}
                  className="font-mono-tabular"
                />
              )}
            </div>
          )}
        </div>

        {/* Optional Category tree / classification list (compatible with tm-tools ExtractPresetModal) */}
        <div className="space-y-2.5 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-900/40 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-800 dark:text-slate-100">
                {isEn ? 'Category mapping (optional)' : 'Danh mục phân loại (tùy chọn)'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn
                  ? 'Import a CSV/JSON taxonomy so AI maps extracted items to valid slugs.'
                  : 'Nhập danh sách danh mục CSV/JSON để AI gắn đúng mã slug khi trích xuất dữ liệu.'}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <CompactButton
                variant="secondary"
                onClick={() => categoryFileInputRef.current?.click()}
              >
                <FolderTree className="h-3.5 w-3.5" />
                <span>{isEn ? 'Import CSV/JSON' : 'Nạp CSV/JSON'}</span>
              </CompactButton>
              {form.categories.length > 0 && (
                <CompactButton
                  variant="ghost"
                  onClick={() => setForm((prev) => ({ ...prev, categories: [] }))}
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Clear' : 'Xóa'}</span>
                </CompactButton>
              )}
            </div>
          </div>

          {form.categories.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end pt-1">
              <div className="flex items-center gap-2 text-xs text-blue-700 dark:text-blue-300 bg-blue-500/10 border border-blue-500/20 rounded-md px-2.5 py-1.5">
                <FolderTree className="h-3.5 w-3.5 shrink-0" />
                <span className="font-mono-tabular">
                  {isEn
                    ? `${form.categories.length} categories loaded`
                    : `Đã nạp ${form.categories.length} danh mục`}
                </span>
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 block">
                  {isEn ? 'Category matching mode' : 'Chế độ khớp danh mục'}
                </label>
                <AppSelect
                  value={form.categoryMode}
                  onValueChange={(v) =>
                    setForm((prev) => ({ ...prev, categoryMode: v as AiCategoryMatchMode }))
                  }
                >
                  <option value="auto">{isEn ? 'Auto (AI + Rules)' : 'Tự động (AI + Quy tắc)'}</option>
                  <option value="ai">{isEn ? 'AI Classification' : 'AI tự chọn slug'}</option>
                  <option value="system">{isEn ? 'Skip in prompt (0 token)' : 'Không gửi vào prompt'}</option>
                </AppSelect>
              </div>
            </div>
          )}
        </div>

        {notice && (
          <p className="text-xs text-emerald-700 dark:text-emerald-400">{notice}</p>
        )}
        {error && (
          <p className="text-xs text-red-600 dark:text-red-400">{error}</p>
        )}
      </div>
    </Modal>
  );
}
