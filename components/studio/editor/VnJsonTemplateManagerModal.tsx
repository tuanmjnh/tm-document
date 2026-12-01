'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  FilePlus2,
  FolderOpen,
  RotateCcw,
  Save,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DocModel, VnDocType } from '@/shared/docmodel/schema';
import {
  deleteVnJsonTemplate,
  listVnJsonTemplates,
  parseAndValidateVnJsonTemplate,
  resetStarterVnJsonTemplates,
  saveVnJsonTemplate,
  serializeVnJsonTemplate,
  VN_DOC_TYPE_LABELS,
  type VnJsonTemplateRecord,
} from '@/shared/docmodel/vn-json-templates';
import { ConfirmModal, DropdownActions, Modal } from '@/components/ui/Overlays';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { CompactButton } from '@/components/ui/BasePage';

export type VnJsonTemplateModalTab = 'browse' | 'save' | 'import';

interface VnJsonTemplateManagerModalProps {
  open: boolean;
  initialTab?: VnJsonTemplateModalTab;
  onClose: () => void;
  currentTitle: string;
  currentProfileId: string;
  currentModel: DocModel;
  onApplyTemplate: (template: VnJsonTemplateRecord, mode: 'replace' | 'new') => Promise<void> | void;
}

const DOC_TYPE_OPTIONS = Object.entries(VN_DOC_TYPE_LABELS) as [VnDocType, string][];

export function VnJsonTemplateManagerModal({
  open,
  initialTab = 'browse',
  onClose,
  currentTitle,
  currentProfileId,
  currentModel,
  onApplyTemplate,
}: VnJsonTemplateManagerModalProps) {
  const [tab, setTab] = useState<VnJsonTemplateModalTab>(initialTab);
  const [templates, setTemplates] = useState<VnJsonTemplateRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filterDocType, setFilterDocType] = useState<string>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Save current document form
  const [saveName, setSaveName] = useState('');
  const [saveDesc, setSaveDesc] = useState('');
  const [saveDocType, setSaveDocType] = useState<VnDocType>('cong-van');
  const [savingTpl, setSavingTpl] = useState(false);

  // Import JSON state
  const [importJsonText, setImportJsonText] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  // JSON Preview & Delete confirmation
  const [previewTpl, setPreviewTpl] = useState<VnJsonTemplateRecord | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VnJsonTemplateRecord | null>(null);
  const [confirmReplaceTarget, setConfirmReplaceTarget] = useState<VnJsonTemplateRecord | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setTab(initialTab);
      setFeedback(null);
      setImportError(null);
      setSaveName(currentTitle || currentModel.meta.title || 'Mẫu văn bản hành chính');
      setSaveDesc(currentModel.meta.vn?.trichYeu || '');
      setSaveDocType(currentModel.meta.docType || 'cong-van');
      setLoading(true);
      try {
        const rows = await listVnJsonTemplates();
        if (active) setTemplates(rows);
      } catch (err) {
        if (active) {
          setFeedback({
            type: 'error',
            text: err instanceof Error ? err.message : 'Không tải được kho mẫu JSON từ IndexedDB.',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [open, initialTab, currentTitle, currentModel.meta.docType, currentModel.meta.title, currentModel.meta.vn?.trichYeu]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return templates.filter((tpl) => {
      if (filterDocType !== 'all' && tpl.docType !== filterDocType) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.description.toLowerCase().includes(q) ||
        VN_DOC_TYPE_LABELS[tpl.docType].toLowerCase().includes(q) ||
        (tpl.model.meta.vn?.tenCoQuan || '').toLowerCase().includes(q)
      );
    });
  }, [templates, search, filterDocType]);

  const handleSaveCurrentAsTemplate = async () => {
    const trimmedName = saveName.trim();
    if (!trimmedName) {
      setFeedback({ type: 'error', text: 'Vui lòng nhập tên mẫu văn bản trước khi lưu.' });
      return;
    }
    setSavingTpl(true);
    setFeedback(null);
    try {
      const now = new Date().toISOString();
      const clonedModel = structuredClone(currentModel);
      clonedModel.meta = {
        ...clonedModel.meta,
        title: trimmedName,
        docType: saveDocType,
      };
      const record: VnJsonTemplateRecord = {
        id: `tpl-user-${crypto.randomUUID()}`,
        name: trimmedName,
        description:
          saveDesc.trim() ||
          clonedModel.meta.vn?.trichYeu ||
          `Mẫu ${VN_DOC_TYPE_LABELS[saveDocType]} lưu từ trình soạn thảo.`,
        docType: saveDocType,
        profileId: currentProfileId || 'nd30-2020',
        model: clonedModel,
        isSystem: false,
        createdAt: now,
        updatedAt: now,
      };
      const updated = await saveVnJsonTemplate(record);
      setTemplates(updated);
      setFeedback({
        type: 'success',
        text: `Đã lưu mẫu "${trimmedName}" vào kho JSON IndexedDB (hoạt động ngoại tuyến).`,
      });
      setTab('browse');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể lưu mẫu vào IndexedDB.',
      });
    } finally {
      setSavingTpl(false);
    }
  };

  const handleImportJson = async (applyImmediately: boolean) => {
    setImportError(null);
    setFeedback(null);
    if (!importJsonText.trim()) {
      setImportError('Vui lòng dán nội dung JSON hoặc chọn tệp .json từ máy tính.');
      return;
    }
    setImporting(true);
    try {
      const parsedRecord = parseAndValidateVnJsonTemplate(importJsonText);
      const updated = await saveVnJsonTemplate(parsedRecord);
      setTemplates(updated);
      setImportJsonText('');
      if (applyImmediately) {
        await onApplyTemplate(parsedRecord, 'new');
        onClose();
        return;
      }
      setFeedback({
        type: 'success',
        text: `Đã nhập và kiểm định mẫu "${parsedRecord.name}" vào IndexedDB.`,
      });
      setTab('browse');
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Tệp JSON không đúng chuẩn NĐ 30/2020.');
    } finally {
      setImporting(false);
    }
  };

  const handleUploadJsonFile = async (file: File) => {
    setImportError(null);
    try {
      const text = await file.text();
      setImportJsonText(text);
    } catch {
      setImportError('Không đọc được nội dung tệp JSON vừa chọn.');
    }
  };

  const handleDownloadJson = (tpl: VnJsonTemplateRecord) => {
    const content = serializeVnJsonTemplate(tpl);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const safeSlug = tpl.name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48);
    a.href = url;
    a.download = `${safeSlug || tpl.id}.nd30.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyJson = async (tpl: VnJsonTemplateRecord) => {
    try {
      await navigator.clipboard.writeText(serializeVnJsonTemplate(tpl));
      setCopiedId(tpl.id);
      setTimeout(() => setCopiedId((prev) => (prev === tpl.id ? null : prev)), 1800);
    } catch {
      setFeedback({ type: 'error', text: 'Trình duyệt không cho phép sao chép vào clipboard.' });
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    const next = await deleteVnJsonTemplate(deleteTarget.id);
    setTemplates(next);
    if (previewTpl?.id === deleteTarget.id) setPreviewTpl(null);
    setDeleteTarget(null);
    setFeedback({ type: 'success', text: 'Đã xóa mẫu văn bản khỏi IndexedDB.' });
  };

  const handleResetStarters = async () => {
    const merged = await resetStarterVnJsonTemplates();
    setTemplates(merged);
    setFeedback({
      type: 'success',
      text: 'Đã khôi phục đầy đủ 5 mẫu chuẩn Nghị định 30/2020 (giữ nguyên các mẫu cá nhân).',
    });
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title="Kho mẫu văn bản hành chính JSON (NĐ 30/2020)"
        subtitle="Lưu trữ ngoại tuyến trong IndexedDB · Kiểm định lược đồ DocModel · Áp dụng trực tiếp vào Editor"
        maxWidthClass="max-w-3xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <CompactButton
              variant="ghost"
              size="xs"
              onClick={handleResetStarters}
            >
              <RotateCcw className="h-3 w-3" />
              <span>Khôi phục mẫu chuẩn NĐ 30</span>
            </CompactButton>
            <CompactButton variant="secondary" size="sm" onClick={onClose}>
              Đóng
            </CompactButton>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Tab navigation */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200/80 dark:border-white/[0.08] pb-2.5">
            <button
              type="button"
              onClick={() => {
                setTab('browse');
                setFeedback(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-normal transition-colors ${
                tab === 'browse'
                  ? 'btn-glass-primary'
                  : 'btn-glass text-slate-600 dark:text-slate-300'
              }`}
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>Kho mẫu ({templates.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('save');
                setFeedback(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-normal transition-colors ${
                tab === 'save'
                  ? 'btn-glass-primary'
                  : 'btn-glass text-slate-600 dark:text-slate-300'
              }`}
            >
              <Save className="h-3.5 w-3.5" />
              <span>Lưu văn bản đang soạn</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('import');
                setFeedback(null);
              }}
              className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-normal transition-colors ${
                tab === 'import'
                  ? 'btn-glass-primary'
                  : 'btn-glass text-slate-600 dark:text-slate-300'
              }`}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Nhập mẫu JSON</span>
            </button>
          </div>

          {feedback && (
            <div
              className={`rounded-md border px-3 py-2 text-xs ${
                feedback.type === 'success'
                  ? 'border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/75 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'border-red-200 dark:border-red-800/60 bg-red-50/75 dark:bg-red-950/30 text-red-700 dark:text-red-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          {/* TAB 1: BROWSE & APPLY */}
          {tab === 'browse' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <TextInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Tìm theo tên mẫu, loại văn bản hoặc cơ quan ban hành..."
                    leftIcon={<Search className="h-3.5 w-3.5" />}
                    showCount={false}
                    maxLength={120}
                  />
                </div>
                <div className="sm:col-span-4">
                  <AppSelect
                    value={filterDocType}
                    onValueChange={(val) => setFilterDocType(val)}
                    aria-label="Lọc theo loại văn bản"
                  >
                    <option value="all">Tất cả loại văn bản</option>
                    {DOC_TYPE_OPTIONS.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              {loading ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  Đang tải kho mẫu từ IndexedDB...
                </div>
              ) : filteredTemplates.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 dark:border-white/[0.1] py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Không tìm thấy mẫu văn bản phù hợp. Bạn có thể lưu văn bản hiện tại hoặc nhập tệp JSON mới.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {filteredTemplates.map((tpl) => {
                    const margins = tpl.model.page.marginsMm;
                    const blockCount = tpl.model.body.length;
                    const isPreviewing = previewTpl?.id === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/65 dark:bg-slate-950/45 p-3 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <FileJson className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                              <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                                {tpl.name}
                              </h3>
                              <span className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] text-blue-700 dark:text-blue-300">
                                {VN_DOC_TYPE_LABELS[tpl.docType]}
                              </span>
                              {tpl.isSystem && (
                                <span className="rounded bg-slate-200/80 dark:bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-600 dark:text-slate-300">
                                  Chuẩn NĐ 30
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                              {tpl.description}
                            </p>
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
                              <span>
                                Lề A4: T{margins.top}/D{margins.bottom}/Tr{margins.left}/P{margins.right}mm
                              </span>
                              <span>
                                {tpl.model.page.fontFamily || 'Times New Roman'} {tpl.model.page.defaultFontSizePt || 14}pt
                              </span>
                              <span>{blockCount} khối nội dung</span>
                            </div>
                          </div>

                          {/* Mobile & Tablet (<md): Primary Apply + Radix DropdownActions */}
                          <div className="flex items-center gap-1.5 shrink-0 md:hidden">
                            <CompactButton
                              variant="primary"
                              size="xs"
                              onClick={() => setConfirmReplaceTarget(tpl)}
                            >
                              Áp dụng
                            </CompactButton>
                            <DropdownActions
                              label="Thao tác mẫu JSON"
                              items={[
                                {
                                  id: 'new-doc',
                                  label: 'Tạo văn bản mới từ mẫu',
                                  icon: FilePlus2,
                                  onClick: async () => {
                                    await onApplyTemplate(tpl, 'new');
                                    onClose();
                                  },
                                },
                                {
                                  id: 'toggle-json',
                                  label: isPreviewing ? 'Ẩn mã JSON' : 'Xem mã JSON',
                                  icon: Code2,
                                  onClick: () => setPreviewTpl(isPreviewing ? null : tpl),
                                },
                                {
                                  id: 'copy-json',
                                  label: 'Sao chép JSON',
                                  icon: Copy,
                                  onClick: () => handleCopyJson(tpl),
                                },
                                {
                                  id: 'download-json',
                                  label: 'Tải xuống tệp .json',
                                  icon: Download,
                                  onClick: () => handleDownloadJson(tpl),
                                },
                                ...(!tpl.isSystem
                                  ? [
                                      {
                                        id: 'delete-tpl',
                                        label: 'Xóa mẫu này',
                                        icon: Trash2,
                                        danger: true,
                                        onClick: () => setDeleteTarget(tpl),
                                      },
                                    ]
                                  : []),
                              ]}
                            />
                          </div>

                          {/* Desktop (md+): Inline quick buttons */}
                          <div className="hidden md:flex flex-wrap items-center gap-1.5 shrink-0">
                            <CompactButton
                              variant="primary"
                              size="xs"
                              onClick={() => setConfirmReplaceTarget(tpl)}
                            >
                              Áp dụng
                            </CompactButton>
                            <CompactButton
                              variant="secondary"
                              size="xs"
                              onClick={async () => {
                                await onApplyTemplate(tpl, 'new');
                                onClose();
                              }}
                            >
                              <FilePlus2 className="h-3 w-3" />
                              <span>Tạo bản mới</span>
                            </CompactButton>
                            <CompactButton
                              variant="ghost"
                              size="xs"
                              onClick={() => setPreviewTpl(isPreviewing ? null : tpl)}
                            >
                              <Code2 className="h-3 w-3" />
                              <span>{isPreviewing ? 'Ẩn JSON' : 'JSON'}</span>
                            </CompactButton>
                            <CompactButton
                              variant="ghost"
                              size="xs"
                              onClick={() => handleDownloadJson(tpl)}
                              title="Tải xuống tệp .json"
                              aria-label="Tải xuống tệp .json"
                            >
                              <Download className="h-3 w-3" />
                            </CompactButton>
                            {!tpl.isSystem && (
                              <CompactButton
                                variant="danger"
                                size="xs"
                                onClick={() => setDeleteTarget(tpl)}
                                title="Xóa mẫu này"
                                aria-label="Xóa mẫu này"
                              >
                                <Trash2 className="h-3 w-3" />
                              </CompactButton>
                            )}
                          </div>
                        </div>

                        {isPreviewing && (
                          <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-950/[0.03] dark:bg-slate-950/70 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono-tabular text-slate-500 dark:text-slate-400">
                                schema: tm-document-nd30-template · v1
                              </span>
                              <CompactButton
                                variant="ghost"
                                size="xs"
                                onClick={() => handleCopyJson(tpl)}
                              >
                                {copiedId === tpl.id ? (
                                  <Check className="h-3 w-3" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                                <span>{copiedId === tpl.id ? 'Đã sao chép' : 'Sao chép JSON'}</span>
                              </CompactButton>
                            </div>
                            <pre className="max-h-48 overflow-auto text-[11px] leading-relaxed font-mono-tabular text-slate-700 dark:text-slate-300 whitespace-pre">
                              {serializeVnJsonTemplate(tpl)}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SAVE CURRENT DOCUMENT AS JSON TEMPLATE */}
          {tab === 'save' && (
            <div className="space-y-3.5 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-950/40 p-4">
              <div className="space-y-1">
                <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  Đóng gói văn bản đang mở thành mẫu JSON NĐ 30/2020
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Toàn bộ cấu trúc quốc hiệu, cơ quan ban hành, căn lề A4, nội dung Tiptap/khối, nơi nhận và khối ký sẽ được lưu vào IndexedDB để tái sử dụng ngoại tuyến.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <TextInput
                    label="Tên mẫu văn bản"
                    value={saveName}
                    onChange={(e) => setSaveName(e.target.value)}
                    placeholder="VD: Công văn báo cáo tiến độ quý"
                    maxLength={140}
                  />
                </div>
                <div className="sm:col-span-4 space-y-1">
                  <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Loại văn bản NĐ 30
                  </label>
                  <AppSelect
                    value={saveDocType}
                    onValueChange={(val) => setSaveDocType(val as VnDocType)}
                  >
                    {DOC_TYPE_OPTIONS.map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              </div>

              <TextArea
                label="Mô tả ngắn mục đích sử dụng"
                value={saveDesc}
                onChange={(e) => setSaveDesc(e.target.value)}
                placeholder="Ghi chú ngữ cảnh áp dụng hoặc phòng ban sử dụng..."
                rows={3}
                maxLength={400}
              />

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                  {currentModel.body.length} khối nội dung · {currentModel.page.fontFamily || 'Times New Roman'}{' '}
                  {currentModel.page.defaultFontSizePt || 14}pt
                </span>
                <CompactButton
                  variant="primary"
                  size="sm"
                  disabled={savingTpl}
                  onClick={handleSaveCurrentAsTemplate}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingTpl ? 'Đang lưu...' : 'Lưu vào kho mẫu IndexedDB'}</span>
                </CompactButton>
              </div>
            </div>
          )}

          {/* TAB 3: IMPORT JSON TEMPLATE */}
          {tab === 'import' && (
            <div className="space-y-3 rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-white/60 dark:bg-slate-950/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Nhập mẫu cấu trúc từ tệp hoặc chuỗi JSON
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Hỗ trợ cả định dạng gói mẫu TM Document và định dạng DocModel NĐ 30/2020 thuần.
                  </p>
                </div>
                <label className="btn-glass h-8 px-3 cursor-pointer">
                  <Upload className="h-3.5 w-3.5" />
                  <span>Chọn tệp .json</span>
                  <input
                    type="file"
                    accept=".json,application/json"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadJsonFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              <TextArea
                label="Nội dung JSON mẫu NĐ 30/2020"
                value={importJsonText}
                onChange={(e) => {
                  setImportJsonText(e.target.value);
                  if (importError) setImportError(null);
                }}
                placeholder='{"schema":"tm-document-nd30-template","schemaVersion":1,"template":{...}}'
                rows={9}
                maxLength={120000}
                className="font-mono-tabular"
                error={importError || undefined}
              />

              <div className="flex flex-wrap items-center justify-end gap-2">
                <CompactButton
                  variant="secondary"
                  size="sm"
                  disabled={importing || !importJsonText.trim()}
                  onClick={() => handleImportJson(false)}
                >
                  Kiểm định & Lưu vào kho
                </CompactButton>
                <CompactButton
                  variant="primary"
                  size="sm"
                  disabled={importing || !importJsonText.trim()}
                  onClick={() => handleImportJson(true)}
                >
                  <FilePlus2 className="h-3.5 w-3.5" />
                  <span>Lưu & Tạo văn bản ngay</span>
                </CompactButton>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* Confirm replace current active doc */}
      <ConfirmModal
        open={confirmReplaceTarget !== null}
        onClose={() => setConfirmReplaceTarget(null)}
        variant="warning"
        title="Áp dụng mẫu vào văn bản đang mở?"
        subtitle={confirmReplaceTarget?.name}
        description={
          <span>
            Toàn bộ cấu trúc tiêu ngữ, lề trang và nội dung hiện tại của văn bản đang mở sẽ được thay thế bằng mẫu{' '}
            <strong className="font-medium text-slate-900 dark:text-slate-100">
              {confirmReplaceTarget?.name}
            </strong>
            . Bạn vẫn có thể khôi phục phiên bản cũ trong tab Lịch sử nếu đã lưu.
          </span>
        }
        confirmLabel="Áp dụng ngay"
        onConfirm={async () => {
          if (!confirmReplaceTarget) return;
          await onApplyTemplate(confirmReplaceTarget, 'replace');
          setConfirmReplaceTarget(null);
          onClose();
        }}
      />

      {/* Confirm delete custom template */}
      <ConfirmModal
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        variant="danger"
        title="Xóa mẫu văn bản JSON?"
        subtitle={deleteTarget?.name}
        description="Mẫu này sẽ bị xóa vĩnh viễn khỏi IndexedDB trên trình duyệt hiện tại."
        confirmLabel="Xóa mẫu"
        onConfirm={handleDeleteConfirmed}
      />
    </>
  );
}
