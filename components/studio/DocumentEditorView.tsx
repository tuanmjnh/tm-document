'use client';

import { useMemo, useState } from 'react';
import {
  Save,
  Download,
  Wand2,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Eye,
  Edit3,
  Plus,
  Trash2,
  Sparkles,
  Upload,
  History,
  FileDown,
  Loader2,
  ShieldAlert,
  FileCode2,
} from 'lucide-react';
import {
  createSampleCongVan,
  docModelToPlainText,
  formatVnDate,
  inlineToPlainText,
  type Block,
  type DocModel,
} from '@/shared/docmodel/schema';
import {
  autoFixDocModel,
  validateDocModel,
  type AppliedFix,
  type StyleProfile,
} from '@/shared/profiles/vn-profiles';
import { renderDocModel } from '@/shared/engine/renderers';
import { parseFileToDocModel } from '@/shared/engine/parsers';
import {
  saveAiProvider,
  saveDoc,
  saveJob,
  saveLibraryFile,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { isLoopbackUrl, type UserAiProvider } from '@/shared/providers/catalog';
import { getSessionSecret } from '@/lib/providers/session-vault';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { DropdownActions, Modal } from '@/components/ui/Overlays';
import { useI18n } from '@/lib/i18n/I18nProvider';
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';

interface DocumentEditorViewProps {
  docs: StoredDoc[];
  profiles: StyleProfile[];
  initialDocId?: string;
  isOnline: boolean;
  aiProviders: UserAiProvider[];
  selectedProviderId: string;
  selectedModel: string;
  badgeMode?: ProviderDisplayMode;
  onSelectModel: (providerId: string, model: string) => void;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  onOpenProviderSettings: () => void;
  onDataChanged: () => Promise<void>;
}

export function DocumentEditorView({
  docs,
  profiles,
  initialDocId,
  isOnline,
  aiProviders,
  selectedProviderId,
  selectedModel,
  badgeMode = 'both',
  onSelectModel,
  onTestAiProvider,
  onOpenProviderSettings,
  onDataChanged,
}: DocumentEditorViewProps) {
  const { t, locale, dateLocale } = useI18n();
  const [selectedDocId, setSelectedDocId] = useState<string>(initialDocId || docs[0]?.id || '');
  const [draftDoc, setDraftDoc] = useState<StoredDoc | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [rightTab, setRightTab] = useState<'compliance' | 'ai' | 'versions'>('compliance');
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [pendingFixes, setPendingFixes] = useState<{ model: DocModel; applied: AppliedFix[] } | null>(null);

  // AI state
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiOutput, setAiOutput] = useState<{
    task: string;
    model: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  const effectiveDocId =
    (selectedDocId && docs.some((d) => d.id === selectedDocId) && selectedDocId) ||
    (initialDocId && docs.some((d) => d.id === initialDocId) && initialDocId) ||
    docs[0]?.id ||
    '';

  const baseDoc = useMemo(
    () => docs.find((d) => d.id === effectiveDocId) || docs[0] || null,
    [docs, effectiveDocId]
  );

  const activeDoc = draftDoc && draftDoc.id === baseDoc?.id ? draftDoc : baseDoc;

  const activeProfile = useMemo(() => {
    return profiles.find((p) => p.id === activeDoc?.profileId) || profiles[0];
  }, [profiles, activeDoc?.profileId]);

  const violations = useMemo(() => {
    if (!activeDoc || !activeProfile) return [];
    return validateDocModel(activeDoc.model, activeProfile);
  }, [activeDoc, activeProfile]);

  const updateModel = (updater: (m: DocModel) => DocModel) => {
    if (!activeDoc) return;
    const nextModel = updater(structuredClone(activeDoc.model));
    setDraftDoc({
      ...activeDoc,
      title: nextModel.meta.title || activeDoc.title,
      model: nextModel,
    });
  };

  const handleCreateNew = async () => {
    const sample = createSampleCongVan();
    const timeStr = new Date().toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
    sample.meta.title =
      locale === 'en' ? `New Official Document ${timeStr}` : `Văn bản hành chính mới ${timeStr}`;
    const newDoc: StoredDoc = {
      id: `doc-${Date.now()}`,
      title: sample.meta.title,
      profileId: profiles[0]?.id || 'vn-nd30-2020',
      model: sample,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    await saveDoc(newDoc, locale === 'en' ? 'Created' : 'Tạo mới');
    await onDataChanged();
    setSelectedDocId(newDoc.id);
  };

  const handleImportFile = async (file: File) => {
    try {
      const model = await parseFileToDocModel(file);
      const newDoc: StoredDoc = {
        id: `doc-${Date.now()}`,
        title: model.meta.title || file.name,
        profileId: activeProfile?.id || 'vn-nd30-2020',
        model,
        version: 1,
        updatedAt: new Date().toISOString(),
      };
      await saveLibraryFile({
        root: 'input',
        folder: locale === 'en' ? 'Editor' : 'Soạn thảo',
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        format: file.name.split('.').pop()?.toLowerCase() || 'txt',
        blob: file,
      });
      await saveDoc(newDoc, `${locale === 'en' ? 'Imported from' : 'Nhập từ'} ${file.name}`);
      await onDataChanged();
      setSelectedDocId(newDoc.id);
      await dispatchSmartNotification({
        title: locale === 'en' ? 'Document imported into editor' : 'Đã nhập tài liệu vào trình soạn thảo',
        body:
          locale === 'en'
            ? `"${file.name}" was parsed locally into DocModel.`
            : `Tệp "${file.name}" đã được phân tích thành DocModel cục bộ.`,
        category: 'job',
        targetView: 'editor',
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : locale === 'en'
          ? 'Unable to read selected file.'
          : 'Không thể đọc tệp đã chọn.'
      );
    }
  };

  const handleSave = async (note?: string) => {
    if (!activeDoc) return;
    setSaving(true);
    try {
      await saveDoc(activeDoc, note || (locale === 'en' ? 'Manual save' : 'Lưu thủ công'));
      await onDataChanged();
      const errCount = violations.filter((v) => v.severity === 'error').length;
      if (errCount > 0) {
        await dispatchSmartNotification({
          title:
            locale === 'en'
              ? `Saved · ${errCount} compliance issues detected`
              : `Đã lưu · Phát hiện ${errCount} lỗi thể thức`,
          body:
            locale === 'en'
              ? `"${activeDoc.title}" has ${errCount} rules to fix for ${activeProfile?.shortName}.`
              : `Tài liệu "${activeDoc.title}" còn ${errCount} lỗi cần chuẩn hóa theo ${activeProfile?.shortName}.`,
          category: 'style',
          targetView: 'editor',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewAutoFix = (ruleIds?: string[]) => {
    if (!activeDoc || !activeProfile) return;
    const res = autoFixDocModel(activeDoc.model, activeProfile, ruleIds);
    if (res.applied.length === 0) return;
    setPendingFixes(res);
  };

  const handleApplyPendingFixes = async () => {
    if (!activeDoc || !pendingFixes) return;
    const nextDoc: StoredDoc = {
      ...activeDoc,
      model: pendingFixes.model,
    };
    setDraftDoc(nextDoc);
    setPendingFixes(null);
    await saveDoc(
      nextDoc,
      locale === 'en'
        ? `Auto-fixed formatting (${pendingFixes.applied.length} rules)`
        : `Tự sửa thể thức (${pendingFixes.applied.length} mục)`
    );
    await onDataChanged();
    await dispatchSmartNotification({
      title: locale === 'en' ? 'Formatting fixes applied' : 'Đã áp dụng chuẩn hóa thể thức',
      body:
        locale === 'en'
          ? `Applied ${pendingFixes.applied.length} compliance fixes for ${activeProfile?.shortName}.`
          : `Hoàn tất tự sửa ${pendingFixes.applied.length} mục theo ${activeProfile?.shortName}.`,
      category: 'style',
      targetView: 'editor',
    });
  };

  const handleExport = async (fmt: 'docx' | 'pdf' | 'html' | 'md') => {
    if (!activeDoc || !activeProfile) return;
    setExporting(fmt);
    const jobId = `job-${Date.now()}`;
    try {
      const rendered = await renderDocModel(activeDoc.model, fmt, activeProfile);
      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: locale === 'en' ? 'Formatted Exports' : 'Xuất thể thức',
        name: rendered.filename,
        mime: rendered.mime,
        size: rendered.blob.size,
        format: fmt,
        blob: rendered.blob,
      });
      await saveJob({
        id: jobId,
        opId: 'doc.vn-format',
        label:
          locale === 'en'
            ? `Export document to ${fmt.toUpperCase()}`
            : `Xuất văn bản sang ${fmt.toUpperCase()}`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: activeDoc.title,
        outputSummary: rendered.filename,
        artifactFileId: savedFile.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();

      const url = URL.createObjectURL(rendered.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = rendered.filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 3000);

      await dispatchSmartNotification({
        title:
          locale === 'en'
            ? `Exported ${fmt.toUpperCase()} successfully`
            : `Xuất ${fmt.toUpperCase()} thành công`,
        body:
          locale === 'en'
            ? `"${rendered.filename}" was downloaded and saved to Library.`
            : `Tệp "${rendered.filename}" đã được tải xuống và lưu vào Thư viện.`,
        category: 'job',
        targetView: 'library',
      });
    } finally {
      setExporting(null);
    }
  };

  const runAiTask = async (
    task:
      | 'classify-doc'
      | 'extract-vn-fields'
      | 'review-style'
      | 'fix-capitalization'
      | 'summarize-trich-yeu'
      | 'rewrite-selection'
  ) => {
    if (!activeDoc) return;
    setAiBusy(task);
    setAiError(null);
    setAiOutput(null);

    try {
      const plainText = docModelToPlainText(activeDoc.model);
      const activeProvider =
        aiProviders.find((p) => p.id === selectedProviderId && p.isActive) ||
        aiProviders.find((p) => p.isDefault && p.isActive) ||
        aiProviders[0];
      const chosenModel =
        selectedModel || activeProvider?.selectedModel || activeProvider?.models[0] || 'gemini-4-hydrogen';

      if (activeProvider && (activeProvider.mode === 'browser_local' || isLoopbackUrl(activeProvider.baseUrl))) {
        const promptMap: Record<string, string> = {
          'classify-doc': 'Phân loại loại văn bản hành chính Việt Nam sau và giải thích ngắn gọn bằng tiếng Việt.',
          'extract-vn-fields': 'Trích xuất tên cơ quan, số ký hiệu, ngày tháng, trích yếu của văn bản sau.',
          'review-style': 'Rà soát lỗi văn phong, viết hoa và đề xuất chỉnh sửa ngắn gọn theo NĐ 30/2020.',
          'fix-capitalization': 'Chuẩn hóa viết hoa tiếng Việt cho văn bản sau và trả về văn bản đã sửa.',
          'summarize-trich-yeu': 'Đề xuất 1 dòng trích yếu chuẩn văn thư cho văn bản sau.',
          'rewrite-selection': 'Viết lại nội dung sau theo văn phong hành chính công vụ trang trọng, súc tích.',
        };
        const cleanBase = activeProvider.baseUrl.replace(/\/+$/, '');
        const secret = getSessionSecret(activeProvider.id);
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (secret) headers.Authorization = `Bearer ${secret}`;

        const resp = await fetch(`${cleanBase}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: chosenModel,
            messages: [
              { role: 'system', content: 'Bạn là trợ lý văn thư Việt Nam tuân thủ NĐ 30/2020/NĐ-CP.' },
              { role: 'user', content: `${promptMap[task]}\n\n${plainText}` },
            ],
          }),
        });
        if (!resp.ok) {
          throw new Error(
            `${activeProvider.name} HTTP ${resp.status}. ${
              locale === 'en'
                ? 'Check local server & CORS (e.g. OLLAMA_ORIGINS=*).'
                : 'Kiểm tra máy chủ cục bộ và CORS (VD: OLLAMA_ORIGINS=*).'
            }`
          );
        }
        const json = await resp.json();
        const textOut = json?.choices?.[0]?.message?.content || json?.message?.content || '';
        setAiOutput({
          task,
          model: `${activeProvider.name} · ${chosenModel}`,
          payload: { outputText: textOut },
        });
        return;
      }

      if (!isOnline) {
        throw new Error(
          locale === 'en'
            ? 'You are offline. Reconnect or switch to a local provider (Ollama) in the Model Selector.'
            : 'Đang ngoại tuyến. Hãy kết nối mạng hoặc chọn nhà cung cấp cục bộ (Ollama) trong Bộ chọn Model.'
        );
      }

      const secret =
        activeProvider && activeProvider.adapterType !== 'google_gemini_server'
          ? getSessionSecret(activeProvider.id)
          : undefined;

      const resp = await fetch('/api/v1/ai/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task,
          text: plainText,
          provider: activeProvider
            ? {
                adapterType: activeProvider.adapterType,
                baseUrl: activeProvider.baseUrl,
                model: chosenModel,
                apiKey: secret,
              }
            : undefined,
        }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.ok) {
        if (activeProvider && (resp.status === 429 || resp.status === 401 || resp.status === 403)) {
          await saveAiProvider({
            ...activeProvider,
            health: {
              ...activeProvider.health,
              status: resp.status === 429 ? 'quota_exceeded' : 'auth_error',
              message: json?.error?.message || `HTTP ${resp.status}`,
              checkedAt: new Date().toISOString(),
            },
          });
          await onDataChanged();
        }
        throw new Error(json?.error?.message || `AI HTTP ${resp.status}`);
      }

      setAiOutput({
        task,
        model: `${activeProvider?.name || 'Gemini'} · ${json.data.provenance?.model || chosenModel}`,
        payload: json.data.result,
      });

      await saveJob({
        id: `job-ai-${crypto.randomUUID()}`,
        opId: 'ai.vn-assistant',
        label: `${t.editor.tabAi}: ${task}`,
        runtime: 'server',
        status: 'completed',
        progress: 100,
        inputSummary: activeDoc.title,
        outputSummary: json.data.provenance?.model || chosenModel,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged();
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : locale === 'en'
          ? 'AI request failed.'
          : 'Lỗi khi gọi trợ lý AI.'
      );
    } finally {
      setAiBusy(null);
    }
  };

  const handleOcrImage = async (file: File) => {
    if (!isOnline) {
      setAiError(
        locale === 'en'
          ? 'Gemini Vision OCR requires an internet connection.'
          : 'OCR bằng Gemini Vision cần kết nối mạng.'
      );
      return;
    }
    setAiBusy('ocr-page');
    setAiError(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const [metaPart, base64] = dataUrl.split(',');
      const mimeMatch = metaPart.match(/data:(image\/[a-z]+);/);
      const imageMime = (mimeMatch?.[1] || 'image/jpeg') as 'image/png' | 'image/jpeg' | 'image/webp';

      const resp = await fetch('/api/v1/ai/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: 'ocr-page', imageBase64: base64, imageMime }),
      });
      const json = await resp.json();
      if (!resp.ok || !json.ok) {
        throw new Error(json?.error?.message || 'OCR failed.');
      }
      setAiOutput({
        task: 'ocr-page',
        model: json.data.provenance?.model || 'gemini-4-hydrogen',
        payload: json.data.result,
      });
    } catch (err) {
      setAiError(
        err instanceof Error
          ? err.message
          : locale === 'en'
          ? 'Unable to run Vision OCR on this image.'
          : 'Không thể nhận dạng ảnh OCR.'
      );
    } finally {
      setAiBusy(null);
    }
  };

  const applyAiResultToDoc = () => {
    if (!aiOutput || !activeDoc) return;
    const p = aiOutput.payload;
    if (aiOutput.task === 'extract-vn-fields') {
      updateModel((m) => {
        m.meta.vn = {
          ...(m.meta.vn || { tenCoQuan: '' }),
          coQuanChuQuan: (p.coQuanChuQuan as string) || m.meta.vn?.coQuanChuQuan,
          tenCoQuan: (p.tenCoQuan as string) || m.meta.vn?.tenCoQuan || '',
          soKyHieu: (p.soKyHieu as string) || m.meta.vn?.soKyHieu,
          diaDanh: (p.diaDanh as string) || m.meta.vn?.diaDanh,
          ngayThangNam: (p.ngayThangNam as string) || m.meta.vn?.ngayThangNam,
          tenLoai: (p.tenLoai as string) || m.meta.vn?.tenLoai,
          trichYeu: (p.trichYeu as string) || m.meta.vn?.trichYeu,
        };
        return m;
      });
    } else if (aiOutput.task === 'summarize-trich-yeu' && typeof p.outputText === 'string') {
      updateModel((m) => {
        if (!m.meta.vn) m.meta.vn = { tenCoQuan: 'CƠ QUAN BAN HÀNH' };
        m.meta.vn.trichYeu = p.outputText as string;
        return m;
      });
    } else if (aiOutput.task === 'ocr-page' && typeof p.extractedText === 'string') {
      const paras = (p.extractedText as string)
        .split(/\n{2,}/)
        .map((s) => s.trim())
        .filter(Boolean);
      updateModel((m) => {
        m.body.push(
          ...paras.map(
            (text): Block => ({
              type: 'paragraph',
              content: [{ type: 'text', text }],
              style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
            })
          )
        );
        return m;
      });
    } else if (typeof p.outputText === 'string' && p.outputText.trim()) {
      updateModel((m) => {
        m.body.push({
          type: 'paragraph',
          content: [{ type: 'text', text: p.outputText as string }],
          style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
        });
        return m;
      });
    }
    setAiOutput(null);
  };

  if (!activeDoc || !activeProfile) {
    return (
      <div className="glass-surface rounded-2xl p-10 text-center">
        <p className="text-sm text-slate-600 dark:text-slate-400">{t.editor.loading}</p>
      </div>
    );
  }

  const vn = activeDoc.model.meta.vn || { tenCoQuan: '' };
  const errorCount = violations.filter((v) => v.severity === 'error').length;
  const warnCount = violations.filter((v) => v.severity === 'warning').length;

  return (
    <div className="space-y-4">
      {/* Top Document Toolbar */}
      <div className="glass-surface flex flex-col gap-3 rounded-2xl p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={effectiveDocId}
            onChange={(e) => {
              setSelectedDocId(e.target.value);
              setDraftDoc(null);
            }}
            aria-label={t.editor.selectDoc}
            className="max-w-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-1.5 text-sm font-medium text-slate-900 dark:text-slate-100"
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleCreateNew}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.editor.createNew}</span>
          </button>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" />
            <span>{t.editor.importBtn}</span>
            <input
              type="file"
              accept=".docx,.md,.html,.txt,.json"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImportFile(f);
                e.target.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Edit / Preview switcher */}
          <div className="flex items-center rounded-xl bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'edit'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Edit3 className="h-3.5 w-3.5" />
              <span>{t.editor.modeEdit}</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'preview'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{t.editor.modePreview}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleSave()}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? t.common.saving : t.common.save}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('docx')}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{exporting === 'docx' ? t.editor.exporting : t.editor.exportDocx}</span>
          </button>

          <button
            type="button"
            onClick={() => handleExport('pdf')}
            disabled={exporting !== null}
            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            <span>{exporting === 'pdf' ? t.editor.exporting : t.editor.exportPdf}</span>
          </button>

          <DropdownActions
            items={[
              {
                id: 'export-html',
                label: locale === 'en' ? 'Export HTML' : 'Xuất HTML',
                icon: FileCode2,
                disabled: exporting !== null,
                onClick: () => handleExport('html'),
              },
              {
                id: 'export-md',
                label: locale === 'en' ? 'Export Markdown' : 'Xuất Markdown',
                icon: FileCode2,
                disabled: exporting !== null,
                onClick: () => handleExport('md'),
              },
            ]}
          />
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
        {/* Left/Center Document Area (8 cols) */}
        <div className="xl:col-span-8">
          {mode === 'edit' ? (
            <div className="glass-surface rounded-2xl p-5 sm:p-6 space-y-6">
              {/* Metadata & Vietnamese Header Fields */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.editor.headerSection}
                  </h2>
                  <span className="text-xs font-mono-tabular text-slate-500 dark:text-slate-400">
                    {activeDoc.model.page.size === 'A4' ? 'A4' : 'Custom'} ·{' '}
                    {activeDoc.model.page.fontFamily || 'Times New Roman'}{' '}
                    {activeDoc.model.page.defaultFontSizePt || 14}pt ·{' '}
                    {activeDoc.model.page.marginsMm.top}/{activeDoc.model.page.marginsMm.bottom}/
                    {activeDoc.model.page.marginsMm.left}/{activeDoc.model.page.marginsMm.right} mm
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.editor.parentAgency}
                    </label>
                    <input
                      type="text"
                      value={vn.coQuanChuQuan || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), coQuanChuQuan: e.target.value };
                          return m;
                        })
                      }
                      placeholder="ỦY BAN NHÂN DÂN THÀNH PHỐ HÀ NỘI"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.editor.issuingAgency}
                    </label>
                    <input
                      type="text"
                      value={vn.tenCoQuan || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), tenCoQuan: e.target.value };
                          return m;
                        })
                      }
                      placeholder="SỞ KHOA HỌC VÀ CÔNG NGHỆ"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.editor.docNumber}
                    </label>
                    <input
                      type="text"
                      value={vn.soKyHieu || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), soKyHieu: e.target.value };
                          return m;
                        })
                      }
                      placeholder="1248/SKHCN-VP"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {t.editor.location}
                      </label>
                      <input
                        type="text"
                        value={vn.diaDanh || ''}
                        onChange={(e) =>
                          updateModel((m) => {
                            m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), diaDanh: e.target.value };
                            return m;
                          })
                        }
                        placeholder="Hà Nội"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                        {t.editor.issueDate}
                      </label>
                      <input
                        type="date"
                        value={vn.ngayThangNam || ''}
                        onChange={(e) =>
                          updateModel((m) => {
                            m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), ngayThangNam: e.target.value };
                            return m;
                          })
                        }
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-2.5 py-2 text-sm font-mono-tabular text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.editor.docType}
                    </label>
                    <input
                      type="text"
                      value={vn.tenLoai || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), tenLoai: e.target.value };
                          return m;
                        })
                      }
                      placeholder="QUYẾT ĐỊNH, THÔNG BÁO..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      {t.editor.abstract}
                    </label>
                    <input
                      type="text"
                      value={vn.trichYeu || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), trichYeu: e.target.value };
                          m.meta.title = e.target.value || m.meta.title;
                          return m;
                        })
                      }
                      placeholder="V/v ..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/80 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>

              {/* Body Blocks Editor */}
              <div className="space-y-3">
                <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-slate-800/80 pb-2.5">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {t.editor.bodyContent} ({activeDoc.model.body.length} {t.editor.blocks})
                  </h2>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateModel((m) => {
                          m.body.push({
                            type: 'heading',
                            level: 2,
                            content: [
                              {
                                type: 'text',
                                text: locale === 'en' ? 'New section' : 'Đề mục mới',
                                marks: ['bold'],
                              },
                            ],
                          });
                          return m;
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t.editor.addHeading}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateModel((m) => {
                          m.body.push({
                            type: 'paragraph',
                            content: [{ type: 'text', text: '' }],
                            style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
                          });
                          return m;
                        })
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t.editor.addParagraph}
                    </button>
                  </div>
                </div>

                <div className="space-y-3">
                  {activeDoc.model.body.map((blk, idx) => (
                    <div
                      key={idx}
                      className="group relative rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-950/45 p-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          #{idx + 1} · {blk.type}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            updateModel((m) => {
                              m.body.splice(idx, 1);
                              return m;
                            })
                          }
                          className="rounded p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                          aria-label={t.common.delete}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      {(blk.type === 'heading' || blk.type === 'paragraph') && (
                        <textarea
                          rows={blk.type === 'heading' ? 1 : 3}
                          value={inlineToPlainText(blk.content)}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateModel((m) => {
                              const target = m.body[idx];
                              if (target.type === 'heading' || target.type === 'paragraph') {
                                target.content = [
                                  {
                                    type: 'text',
                                    text: val,
                                    marks: target.type === 'heading' ? ['bold'] : undefined,
                                  },
                                ];
                              }
                              return m;
                            });
                          }}
                          className={`w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none ${
                            blk.type === 'heading' ? 'font-semibold' : ''
                          }`}
                        />
                      )}

                      {blk.type === 'list' && (
                        <textarea
                          rows={3}
                          value={blk.items.map((it) => inlineToPlainText(it.content)).join('\n')}
                          onChange={(e) => {
                            const lines = e.target.value.split('\n');
                            updateModel((m) => {
                              const target = m.body[idx];
                              if (target.type === 'list') {
                                target.items = lines.map((l) => ({
                                  content: [{ type: 'text', text: l }],
                                }));
                              }
                              return m;
                            });
                          }}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
                        />
                      )}

                      {blk.type === 'table' && (
                        <div className="overflow-x-auto">
                          <table className="w-full border-collapse text-xs">
                            <tbody>
                              {blk.rows.map((r, rIdx) => (
                                <tr key={rIdx}>
                                  {r.cells.map((c, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className="border border-slate-200 dark:border-slate-700 p-1"
                                    >
                                      <input
                                        type="text"
                                        value={inlineToPlainText(c.content)}
                                        onChange={(e) => {
                                          const v = e.target.value;
                                          updateModel((m) => {
                                            const tb = m.body[idx];
                                            if (tb.type === 'table') {
                                              tb.rows[rIdx].cells[cIdx].content = [
                                                {
                                                  type: 'text',
                                                  text: v,
                                                  marks: c.header ? ['bold'] : undefined,
                                                },
                                              ];
                                            }
                                            return m;
                                          });
                                        }}
                                        className={`w-full bg-transparent px-1.5 py-1 text-slate-900 dark:text-slate-100 focus:outline-none ${
                                          c.header ? 'font-semibold' : ''
                                        }`}
                                      />
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}

                      {blk.type === 'recipients' && (
                        <textarea
                          rows={2}
                          value={blk.items.join('\n')}
                          onChange={(e) => {
                            const lines = e.target.value.split('\n');
                            updateModel((m) => {
                              const target = m.body[idx];
                              if (target.type === 'recipients') target.items = lines;
                              return m;
                            });
                          }}
                          className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                      )}

                      {blk.type === 'signature' && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <input
                            type="text"
                            value={blk.block.quyenHan || ''}
                            onChange={(e) =>
                              updateModel((m) => {
                                const target = m.body[idx];
                                if (target.type === 'signature') {
                                  target.block.quyenHan = e.target.value as
                                    | ''
                                    | 'TM.'
                                    | 'KT.'
                                    | 'TL.'
                                    | 'TUQ.'
                                    | 'Q.';
                                }
                                return m;
                              })
                            }
                            placeholder="KT. / TM."
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={blk.block.chucVu}
                            onChange={(e) =>
                              updateModel((m) => {
                                const target = m.body[idx];
                                if (target.type === 'signature') target.block.chucVu = e.target.value;
                                return m;
                              })
                            }
                            placeholder={locale === 'en' ? 'Signer title' : 'Chức vụ người ký'}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                          <input
                            type="text"
                            value={blk.block.hoTen}
                            onChange={(e) =>
                              updateModel((m) => {
                                const target = m.body[idx];
                                if (target.type === 'signature') target.block.hoTen = e.target.value;
                                return m;
                              })
                            }
                            placeholder={locale === 'en' ? 'Full name' : 'Họ và tên'}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Authentic A4 Paper Preview */
            <div className="glass-surface rounded-2xl p-4 sm:p-8 overflow-x-auto">
              <div
                className="mx-auto bg-white text-black shadow-md font-doc"
                style={{
                  width: '100%',
                  maxWidth: '794px',
                  minHeight: '1050px',
                  paddingTop: `${activeDoc.model.page.marginsMm.top * 2.8}px`,
                  paddingBottom: `${activeDoc.model.page.marginsMm.bottom * 2.8}px`,
                  paddingLeft: `${activeDoc.model.page.marginsMm.left * 2.8}px`,
                  paddingRight: `${activeDoc.model.page.marginsMm.right * 2.8}px`,
                  fontSize: `${activeDoc.model.page.defaultFontSizePt || 14}pt`,
                  lineHeight: 1.45,
                }}
              >
                <div className="grid grid-cols-12 gap-3 mb-6 text-center text-[12.5pt]">
                  <div className="col-span-5">
                    {vn.coQuanChuQuan && <div className="uppercase">{vn.coQuanChuQuan}</div>}
                    <div className="font-bold uppercase inline-block border-b border-black pb-0.5">
                      {vn.tenCoQuan || 'TÊN CƠ QUAN'}
                    </div>
                    {vn.soKyHieu && <div className="mt-1.5 text-[12pt]">Số: {vn.soKyHieu}</div>}
                  </div>
                  <div className="col-span-7">
                    <div className="font-bold uppercase">
                      {activeProfile.id === 'vn-dang-05hd-2026'
                        ? 'ĐẢNG CỘNG SẢN VIỆT NAM'
                        : 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM'}
                    </div>
                    <div className="font-bold inline-block border-b border-black pb-0.5">
                      {activeProfile.id === 'vn-dang-05hd-2026' ? '★' : 'Độc lập - Tự do - Hạnh phúc'}
                    </div>
                    <div className="italic mt-1.5 text-[12.5pt]">
                      {vn.diaDanh || 'Hà Nội'}, {formatVnDate(vn.ngayThangNam)}
                    </div>
                  </div>
                </div>

                {vn.tenLoai && (
                  <h1 className="text-center font-bold uppercase text-[14pt] mt-4 mb-1">
                    {vn.tenLoai}
                  </h1>
                )}
                {vn.trichYeu && (
                  <p className={`${vn.tenLoai ? 'text-center font-bold' : 'text-left'} mb-4`}>
                    {vn.trichYeu}
                  </p>
                )}
                {vn.kinhGui && vn.kinhGui.length > 0 && (
                  <div className="text-center mb-4">
                    {vn.kinhGui.map((k, i) => (
                      <div key={i}>{i === 0 ? `Kính gửi: ${k}` : k}</div>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5">
                  {activeDoc.model.body.map((b, i) => {
                    if (b.type === 'heading') {
                      return (
                        <h2 key={i} className="font-bold mt-3">
                          {inlineToPlainText(b.content)}
                        </h2>
                      );
                    }
                    if (b.type === 'paragraph') {
                      return (
                        <p
                          key={i}
                          style={{
                            textAlign: b.style?.align || 'justify',
                            textIndent: `${(b.style?.firstLineIndentMm ?? 10) * 3.2}px`,
                          }}
                        >
                          {inlineToPlainText(b.content)}
                        </p>
                      );
                    }
                    if (b.type === 'list') {
                      return (
                        <ul key={i} className="pl-6 space-y-1">
                          {b.items.map((it, idx) => (
                            <li key={idx}>
                              {b.ordered ? `${idx + 1}. ` : '- '}
                              {inlineToPlainText(it.content)}
                            </li>
                          ))}
                        </ul>
                      );
                    }
                    if (b.type === 'table') {
                      return (
                        <table key={i} className="w-full border-collapse my-3 text-[11.5pt]">
                          <tbody>
                            {b.rows.map((r, rIdx) => (
                              <tr key={rIdx}>
                                {r.cells.map((c, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`border border-black px-2 py-1 ${c.header ? 'font-bold bg-slate-50' : ''}`}
                                    style={{ textAlign: c.align || 'left' }}
                                  >
                                    {inlineToPlainText(c.content)}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      );
                    }
                    return null;
                  })}
                </div>

                <div className="grid grid-cols-12 gap-4 mt-8">
                  <div className="col-span-6 text-[11pt]">
                    {activeDoc.model.body.find((b) => b.type === 'recipients') && (
                      <div>
                        <div className="font-bold italic">Nơi nhận:</div>
                        {(
                          activeDoc.model.body.find((b) => b.type === 'recipients') as Extract<
                            Block,
                            { type: 'recipients' }
                          >
                        ).items.map((item, i) => (
                          <div key={i}>- {item}</div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="col-span-6 text-center">
                    {activeDoc.model.body.find((b) => b.type === 'signature') &&
                      (() => {
                        const sig = activeDoc.model.body.find((b) => b.type === 'signature') as Extract<
                          Block,
                          { type: 'signature' }
                        >;
                        return (
                          <div>
                            {sig.block.quyenHan && <div className="font-bold">{sig.block.quyenHan}</div>}
                            {sig.block.chucVu.split('\n').map((l, i) => (
                              <div key={i} className="font-bold uppercase">
                                {l}
                              </div>
                            ))}
                            <div className="h-16 flex items-center justify-center text-[10pt] italic text-slate-400">
                              {sig.block.noteSoSign ? '(Vị trí ký số / dấu cơ quan)' : ''}
                            </div>
                            <div className="font-bold">{sig.block.hoTen}</div>
                          </div>
                        );
                      })()}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Panel: Compliance + AI + Version History (4 cols) */}
        <div className="xl:col-span-4 space-y-4">
          <div className="glass-surface rounded-2xl overflow-hidden">
            {/* Panel tabs */}
            <div className="flex border-b border-slate-200/80 dark:border-slate-800/80">
              {(
                [
                  { id: 'compliance', label: `${t.editor.tabCompliance} (${violations.length})` },
                  { id: 'ai', label: t.editor.tabAi },
                  { id: 'versions', label: t.editor.tabVersions },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setRightTab(tabItem.id)}
                  className={`flex-1 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    rightTab === tabItem.id
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {tabItem.label}
                </button>
              ))}
            </div>

            {rightTab === 'compliance' && (
              <div className="p-4 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                    {t.editor.styleProfileLabel}
                  </label>
                  <select
                    value={activeDoc.profileId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setDraftDoc({ ...activeDoc, profileId: nextId });
                    }}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.verified ? t.editor.verifiedLabel : 'Seed'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Summary line */}
                <div className="flex items-center justify-between text-xs border-y border-slate-200/80 dark:border-slate-800/80 py-2.5">
                  <span className="text-slate-600 dark:text-slate-400 font-mono-tabular">
                    {errorCount} {t.editor.errorsLabel} · {warnCount} {t.editor.warningsLabel}
                  </span>
                  {violations.some((v) => v.autoFixable) && (
                    <button
                      type="button"
                      onClick={() => handlePreviewAutoFix()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700 transition-colors"
                    >
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>{t.editor.autoFixAll}</span>
                    </button>
                  )}
                </div>

                {violations.length === 0 ? (
                  <div className="flex items-center gap-2.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/35 p-3.5 text-xs text-emerald-800 dark:text-emerald-300">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>
                      {t.editor.allPassed} {activeProfile.shortName}.
                    </span>
                  </div>
                ) : (
                  <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
                    {violations.map((v) => (
                      <div
                        key={v.ruleId}
                        className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/40 p-3 space-y-2"
                      >
                        <div className="flex items-start gap-2">
                          {v.severity === 'error' ? (
                            <AlertCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {v.ruleId}
                            </p>
                            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                              {v.message}
                            </p>
                            {v.currentValue && v.expectedValue && (
                              <p className="mt-1 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                                {v.currentValue} → {v.expectedValue}
                              </p>
                            )}
                          </div>
                        </div>
                        {v.autoFixable && (
                          <div className="flex justify-end">
                            <button
                              type="button"
                              onClick={() => handlePreviewAutoFix([v.ruleId])}
                              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
                            >
                              {t.editor.viewDiffFix}
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {rightTab === 'ai' && (
              <div className="p-4 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                    {t.editor.aiModelLabel}
                  </label>
                  <ModelSelector
                    providers={aiProviders}
                    selectedProviderId={selectedProviderId}
                    selectedModel={selectedModel}
                    onSelect={onSelectModel}
                    onTestProvider={onTestAiProvider}
                    onOpenManage={onOpenProviderSettings}
                    displayMode={badgeMode}
                    align="right"
                  />
                </div>

                <div className="rounded-xl bg-slate-100/80 dark:bg-slate-800/70 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
                  <p className="font-medium text-slate-900 dark:text-slate-100">
                    {t.editor.aiPrincipleTitle}
                  </p>
                  <p>{t.editor.aiPrincipleBody}</p>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  {(
                    [
                      { id: 'extract-vn-fields', label: t.editor.taskExtract },
                      { id: 'classify-doc', label: t.editor.taskClassify },
                      { id: 'review-style', label: t.editor.taskReview },
                      { id: 'fix-capitalization', label: t.editor.taskCapitalize },
                      { id: 'summarize-trich-yeu', label: t.editor.taskSummary },
                    ] as const
                  ).map((taskItem) => (
                    <button
                      key={taskItem.id}
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => runAiTask(taskItem.id)}
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-950/40 px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                        {taskItem.label}
                      </span>
                      {aiBusy === taskItem.id && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                      )}
                    </button>
                  ))}

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">
                    <span className="flex items-center gap-2">
                      <Upload className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      {t.editor.taskOcr}
                    </span>
                    {aiBusy === 'ocr-page' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                    )}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleOcrImage(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>

                {aiError && (
                  <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 p-3 text-xs text-red-700 dark:text-red-300">
                    <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{aiError}</span>
                  </div>
                )}

                {aiOutput && (
                  <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/50 dark:bg-blue-950/25 p-3.5 space-y-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span>
                        {t.editor.aiSource} · {aiOutput.model}
                      </span>
                      <span className="font-mono-tabular">{aiOutput.task}</span>
                    </div>
                    <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-white dark:bg-slate-900 p-2.5 text-xs text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-800">
                      {typeof aiOutput.payload.outputText === 'string'
                        ? aiOutput.payload.outputText
                        : typeof aiOutput.payload.extractedText === 'string'
                        ? aiOutput.payload.extractedText
                        : JSON.stringify(aiOutput.payload, null, 2)}
                    </pre>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setAiOutput(null)}
                        className="rounded-lg px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {t.editor.dismiss}
                      </button>
                      <button
                        type="button"
                        onClick={applyAiResultToDoc}
                        className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700"
                      >
                        {t.editor.approveApply}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {rightTab === 'versions' && (
              <div className="p-4 space-y-2.5 max-h-[520px] overflow-y-auto">
                {(activeDoc.versions || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                    {t.editor.noVersions}
                  </p>
                ) : (
                  (activeDoc.versions || []).map((v) => (
                    <div
                      key={v.version}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-white/50 dark:bg-slate-950/40 p-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {t.dashboard.version} {v.version} · {v.note}
                        </p>
                        <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                          {new Date(v.savedAt).toLocaleString(dateLocale)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftDoc({ ...activeDoc, model: structuredClone(v.model) })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
                      >
                        <History className="h-3 w-3" />
                        <span>{t.common.restore}</span>
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Unified Glass Diff Confirmation Modal */}
      <Modal
        open={pendingFixes !== null}
        onClose={() => setPendingFixes(null)}
        title={
          pendingFixes
            ? `${t.editor.diffModalTitle} (${pendingFixes.applied.length})`
            : t.editor.diffModalTitle
        }
        subtitle={`${t.editor.diffModalSub} ${activeProfile.name}.`}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <button
              type="button"
              onClick={() => setPendingFixes(null)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleApplyPendingFixes}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t.editor.acceptApply}
            </button>
          </>
        }
      >
        {pendingFixes && (
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/70 dark:divide-slate-800/80 border border-slate-200/80 dark:border-slate-800/80 rounded-xl bg-white/60 dark:bg-slate-950/50">
            {pendingFixes.applied.map((fix) => (
              <div key={fix.ruleId} className="p-3 text-xs space-y-1">
                <p className="font-semibold text-slate-900 dark:text-slate-100">
                  {fix.description}
                </p>
                <p className="font-mono-tabular text-slate-500 dark:text-slate-400">
                  <span className="line-through text-red-600 dark:text-red-400">{fix.before}</span>
                  {' → '}
                  <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                    {fix.after}
                  </span>
                </p>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
