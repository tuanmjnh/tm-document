'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FilePlus2,
  FileSpreadsheet,
  FolderTree,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  PRESET_MAX_COUNT,
  mergePresets,
  parsePresetFile,
  presetFileName,
  serializePresetFile,
  type AiPresetScope,
  type AiPromptPreset,
} from '@/shared/ai/presets';
import {
  bulkSaveAiPresets,
  deleteAiPreset,
  listAiPresets,
  resetAiPresetsToDefault,
  saveAiPreset,
} from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, DropdownActions } from '@/components/ui/Overlays';
import { AiPresetModal } from './AiPresetModal';

const SCOPE_LABELS: Record<AiPresetScope, { vi: string; en: string }> = {
  all: { vi: 'Tất cả công cụ', en: 'All tools' },
  extract: { vi: 'Trích xuất AI', en: 'AI Extract' },
  editor: { vi: 'Soạn thảo NĐ 30', en: 'Doc Editor' },
  pdf: { vi: 'PDF & DOCX', en: 'PDF & DOCX' },
  convert: { vi: 'Chuyển đổi', en: 'Converter' },
  image: { vi: 'Ảnh & OCR', en: 'Image & OCR' },
  utilities: { vi: 'Bộ Tiện ích', en: 'Utilities' },
};

export function AiPresetsManager() {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [presets, setPresets] = useState<AiPromptPreset[]>([]);
  const [query, setQuery] = useState('');
  const [scopeFilter, setScopeFilter] = useState<string>('all_filter');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<AiPromptPreset | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AiPromptPreset | null>(null);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  const importInputRef = useRef<HTMLInputElement | null>(null);

  const loadPresets = useCallback(async () => {
    try {
      const list = await listAiPresets();
      setPresets(list);
    } catch {
      // ignore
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
      void loadPresets();
    };
    window.addEventListener('tm-ai-presets-changed', handler);
    return () => {
      active = false;
      window.removeEventListener('tm-ai-presets-changed', handler);
    };
  }, [loadPresets]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return presets.filter((p) => {
      if (scopeFilter !== 'all_filter' && p.scope !== scopeFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.outputFormat.toLowerCase().includes(q)
      );
    });
  }, [presets, query, scopeFilter]);

  const handleDuplicate = async (preset: AiPromptPreset) => {
    try {
      const copy: AiPromptPreset = {
        ...preset,
        id: `preset-${crypto.randomUUID().slice(0, 8)}`,
        name: `${preset.name} (${isEn ? 'Copy' : 'Bản sao'})`.slice(0, 80),
        builtIn: false,
        updatedAt: new Date().toISOString(),
      };
      await saveAiPreset(copy);
      toast.success(isEn ? 'Duplicated preset.' : 'Đã nhân bản preset.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed');
    }
  };

  const handleExportOne = (preset: AiPromptPreset) => {
    const content = serializePresetFile([preset]);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = presetFileName(preset.name);
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const handleExportAll = () => {
    if (!presets.length) return;
    const content = serializePresetFile(presets);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tm-document-ai-presets.json';
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast.success(
      isEn ? `Exported ${presets.length} presets.` : `Đã xuất ${presets.length} preset JSON.`
    );
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parsePresetFile(text);
    if (!parsed.ok) {
      toast.error(
        isEn ? 'Invalid preset JSON file.' : 'Tệp JSON preset không hợp lệ.'
      );
      return;
    }
    const plan = mergePresets(presets, parsed.entries, PRESET_MAX_COUNT);
    if (!plan.added.length) {
      toast.warning(
        plan.skipped
          ? isEn
            ? `All ${plan.skipped} preset(s) already exist.`
            : `Tất cả ${plan.skipped} preset đều đã tồn tại.`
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
      scope: entry.scope || 'all',
      outputFormat: entry.outputFormat || 'auto',
      description: entry.description || '',
      sample: entry.sample || '',
      ...(entry.categoryMode ? { categoryMode: entry.categoryMode } : {}),
      ...(entry.categories?.length ? { categories: entry.categories } : {}),
      ...(entry.csvTemplate ? { csvTemplate: entry.csvTemplate } : {}),
      builtIn: false,
      updatedAt: now,
    }));
    await bulkSaveAiPresets([...additions, ...presets]);
    toast.success(
      isEn
        ? `Imported ${additions.length} preset(s).`
        : `Đã nhập thành công ${additions.length} preset.`
    );
  };

  return (
    <BentoCard
      title={isEn ? 'AI Prompt Presets Library' : 'Thư viện Cấu hình Prompt Presets'}
      subtitle={
        isEn
          ? 'Manage reusable prompt rules, output schemas & samples used across Editor, PDF Extract, Converter, Image OCR & Utilities (compatible with tm-tools JSON).'
          : 'Quản lý tập trung các cấu hình prompt, định dạng đầu ra, mẫu tham khảo và danh mục dùng chung cho toàn bộ công cụ (tương thích tệp JSON từ tm-tools).'
      }
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <CompactButton
            variant="secondary"
            onClick={() => importInputRef.current?.click()}
            className="hidden sm:inline-flex"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{isEn ? 'Import JSON' : 'Nhập JSON'}</span>
          </CompactButton>
          <CompactButton
            variant="secondary"
            onClick={handleExportAll}
            disabled={presets.length === 0}
            className="hidden sm:inline-flex"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{isEn ? 'Export all' : 'Xuất tất cả'}</span>
          </CompactButton>
          <CompactButton
            variant="ghost"
            onClick={() => setResetConfirmOpen(true)}
            className="hidden sm:inline-flex"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{isEn ? 'Reset defaults' : 'Khôi phục mẫu'}</span>
          </CompactButton>
          <CompactButton
            variant="primary"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{isEn ? 'New preset' : 'Tạo preset'}</span>
          </CompactButton>
          <div className="sm:hidden">
            <DropdownActions
              label={isEn ? 'Preset actions' : 'Thao tác preset'}
              items={[
                {
                  id: 'import-json',
                  label: isEn ? 'Import JSON' : 'Nhập JSON',
                  icon: Upload,
                  onClick: () => importInputRef.current?.click(),
                },
                {
                  id: 'export-all',
                  label: isEn ? 'Export all' : 'Xuất tất cả',
                  icon: Download,
                  disabled: presets.length === 0,
                  onClick: handleExportAll,
                },
                {
                  id: 'reset-defaults',
                  label: isEn ? 'Reset defaults' : 'Khôi phục mẫu',
                  icon: RotateCcw,
                  onClick: () => setResetConfirmOpen(true),
                },
              ]}
            />
          </div>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={handleImportJson}
          />
        </div>
      }
      bodyClassName="space-y-3"
    >
      {/* Search & Scope Filter */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
        <div className="sm:col-span-8">
          <TextInput
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isEn
                ? 'Search presets by name, instructions, format...'
                : 'Tìm preset theo tên, hướng dẫn, định dạng...'
            }
            leftIcon={<Search className="h-3.5 w-3.5" />}
            showCount={false}
            maxLength={100}
          />
        </div>
        <div className="sm:col-span-4">
          <AppSelect
            value={scopeFilter}
            onValueChange={setScopeFilter}
            aria-label={isEn ? 'Filter by tool scope' : 'Lọc theo phạm vi công cụ'}
          >
            <option value="all_filter">
              {isEn
                ? `All scopes (${presets.length}/${PRESET_MAX_COUNT})`
                : `Tất cả phạm vi (${presets.length}/${PRESET_MAX_COUNT})`}
            </option>
            {(Object.keys(SCOPE_LABELS) as AiPresetScope[]).map((sc) => (
              <option key={sc} value={sc}>
                {isEn ? SCOPE_LABELS[sc].en : SCOPE_LABELS[sc].vi}
              </option>
            ))}
          </AppSelect>
        </div>
      </div>

      {/* Preset Cards Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-200 dark:border-white/[0.1] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {isEn ? 'No matching presets found.' : 'Chưa có preset nào phù hợp.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((preset) => (
            <div
              key={preset.id}
              className="min-w-0 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/70 dark:bg-slate-950/50 p-3.5 flex flex-col justify-between gap-2.5 hover:border-blue-400/60 transition-colors"
            >
              <div className="space-y-2 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h4 className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                      {preset.name}
                    </h4>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1 rounded border border-blue-500/20 bg-blue-500/8 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                        <SlidersHorizontal className="h-2.5 w-2.5" />
                        {isEn
                          ? SCOPE_LABELS[preset.scope].en
                          : SCOPE_LABELS[preset.scope].vi}
                      </span>
                      <span className="rounded border border-slate-200/80 dark:border-white/[0.08] px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-600 dark:text-slate-300">
                        {preset.outputFormat}
                      </span>
                      {preset.categories && preset.categories.length > 0 && (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-500/20 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-700 dark:text-emerald-300">
                          <FolderTree className="h-2.5 w-2.5" />
                          {preset.categories.length}
                        </span>
                      )}
                      {preset.csvTemplate && (
                        <span className="inline-flex items-center gap-1 rounded border border-blue-500/20 bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                          <FileSpreadsheet className="h-2.5 w-2.5" />
                          {preset.csvTemplate.headers.length} {isEn ? 'cols' : 'cột CSV'}
                        </span>
                      )}
                    </div>
                  </div>
                  <DropdownActions
                    items={[
                      {
                        id: 'edit',
                        label: isEn ? 'Edit' : 'Chỉnh sửa',
                        icon: Pencil,
                        onClick: () => {
                          setEditing(preset);
                          setModalOpen(true);
                        },
                      },
                      {
                        id: 'dup',
                        label: isEn ? 'Duplicate' : 'Nhân bản',
                        icon: FilePlus2,
                        onClick: () => void handleDuplicate(preset),
                      },
                      {
                        id: 'export',
                        label: isEn ? 'Export JSON' : 'Xuất JSON',
                        icon: Download,
                        onClick: () => handleExportOne(preset),
                      },
                      {
                        id: 'del',
                        label: isEn ? 'Delete' : 'Xóa',
                        icon: Trash2,
                        danger: true,
                        onClick: () => setDeleteTarget(preset),
                      },
                    ]}
                  />
                </div>

                <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3">
                  {preset.description ||
                    (isEn ? 'No system instructions yet.' : 'Chưa có hướng dẫn chi tiết.')}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/60 dark:border-white/[0.06] text-[10px] text-slate-400">
                <span className="truncate">
                  {preset.sample
                    ? isEn
                      ? `Sample: ${preset.sample.length} chars`
                      : `Mẫu: ${preset.sample.length} ký tự`
                    : isEn
                    ? 'No sample'
                    : 'Không có mẫu'}
                </span>
                <CompactButton
                  variant="ghost"
                  onClick={() => {
                    setEditing(preset);
                    setModalOpen(true);
                  }}
                >
                  <Pencil className="h-3 w-3" />
                  <span>{isEn ? 'Edit' : 'Chỉnh sửa'}</span>
                </CompactButton>
              </div>
            </div>
          ))}
        </div>
      )}

      <AiPresetModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        preset={editing}
        onSaved={() => void loadPresets()}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          await deleteAiPreset(deleteTarget.id);
          setDeleteTarget(null);
          toast.success(isEn ? 'Deleted preset.' : 'Đã xóa preset.');
        }}
        variant="danger"
        title={isEn ? 'Delete AI Preset' : 'Xóa Preset AI'}
        subtitle={deleteTarget?.name}
        description={
          isEn
            ? `Delete "${deleteTarget?.name || ''}" permanently?`
            : `Xóa vĩnh viễn cấu hình preset "${deleteTarget?.name || ''}"?`
        }
        confirmLabel={isEn ? 'Delete' : 'Xóa preset'}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={async () => {
          await resetAiPresetsToDefault();
          setResetConfirmOpen(false);
          toast.success(
            isEn ? 'Restored default AI presets.' : 'Đã khôi phục bộ preset mặc định.'
          );
        }}
        variant="warning"
        title={isEn ? 'Restore default presets' : 'Khôi phục preset mặc định'}
        description={
          isEn
            ? 'This replaces the current preset list with the built-in starter presets.'
            : 'Thao tác này sẽ thay thế danh sách preset hiện tại bằng bộ preset mẫu mặc định.'
        }
        confirmLabel={isEn ? 'Restore' : 'Khôi phục'}
      />
    </BentoCard>
  );
}
