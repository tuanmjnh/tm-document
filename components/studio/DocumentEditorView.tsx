'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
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
  FileJson,
  AlignLeft,
  Layers,
  Pin,
  Tag,
  X,
  FileDiff,
  BookmarkPlus,
  MessageSquareText,
  GitBranch,
} from 'lucide-react';
import {
  createSampleCongVan,
  docModelToPlainText,
  formatVnDate,
  inlineToPlainText,
  type Block,
  type DocModel,
} from '@/shared/docmodel/schema';
import { TextInput, TextArea } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import {
  autoFixDocModel,
  validateDocModel,
  type AppliedFix,
  type StyleProfile,
} from '@/shared/profiles/vn-profiles';
import {
  saveAiProvider,
  saveDoc,
  saveJob,
  saveLibraryFile,
  toggleDocPin,
  updateDocTags,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import { computeLineDiff } from '@/lib/doc/line-diff';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import {
  isChromeLocalProvider,
  isLoopbackUrl,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import {
  chromeRewriteText,
  chromeSummarizeText,
  chromeTranslateText,
  getChromeLocalStatus,
  runChromeLocalChat,
} from '@/lib/ai/chrome-ai-service';
import { getSessionSecret } from '@/lib/providers/session-vault';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { DropdownActions, Modal } from '@/components/ui/Overlays';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import type { ProviderDisplayMode } from '@/components/studio/QuickSettingsSlideover';
import {
  docBodyBlocksToTiptapHtml,
  tiptapHtmlToDocBodyBlocks,
} from '@/shared/docmodel/tiptap-bridge';
import {
  cloneDocModelFromTemplate,
  type VnJsonTemplateRecord,
} from '@/shared/docmodel/vn-json-templates';
import { VnTiptapEditor } from '@/components/studio/editor/VnTiptapEditor';
import type { VnJsonTemplateModalTab } from '@/components/studio/editor/VnJsonTemplateManagerModal';
import {
  applySpellReplacementToDocModel,
  extractSpellcheckTextFromDocModel,
} from '@/shared/spellcheck/docmodel-apply';
import { runLocalSpellcheck } from '@/shared/spellcheck/registry';
import {
  AUTOSAVE_INTERVAL_MS,
  clearEditorAutoDraft,
  getEditorAutoDraft,
  saveEditorAutoDraft,
  type EditorAutoSaveDraft,
} from '@/lib/storage/autosave-drafts';

function PanelLoadingFallback() {
  return (
    <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-400">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
      <span>Đang tải công cụ...</span>
    </div>
  );
}

const AiPromptPanel = dynamic(
  () => import('@/components/ai/AiPromptPanel').then((m) => m.AiPromptPanel),
  { ssr: false, loading: PanelLoadingFallback }
);

const DocumentChatPanel = dynamic(
  () => import('@/components/studio/editor/DocumentChatPanel').then((m) => m.DocumentChatPanel),
  { ssr: false, loading: PanelLoadingFallback }
);

const VisualSpellcheckPanel = dynamic(
  () => import('@/components/studio/spellcheck/VisualSpellcheckPanel').then((m) => m.VisualSpellcheckPanel),
  { ssr: false, loading: PanelLoadingFallback }
);

const VnJsonTemplateManagerModal = dynamic(
  () =>
    import('@/components/studio/editor/VnJsonTemplateManagerModal').then(
      (m) => m.VnJsonTemplateManagerModal
    ),
  { ssr: false }
);

const EditorFloatingAiMenu = dynamic(
  () =>
    import('@/components/studio/editor/EditorFloatingAiMenu').then(
      (m) => m.EditorFloatingAiMenu
    ),
  { ssr: false }
);

import type { BiddingInsertPayload } from '@/components/studio/editor/EditorBiddingInsertModal';
const EditorBiddingInsertModal = dynamic(
  () =>
    import('@/components/studio/editor/EditorBiddingInsertModal').then(
      (m) => m.EditorBiddingInsertModal
    ),
  { ssr: false }
);

interface EditorPageOptions extends Record<string, unknown> {
  mode: 'edit' | 'preview';
  bodyEditorMode: 'tiptap' | 'blocks';
  rightTab: 'compliance' | 'spellcheck' | 'ai' | 'versions';
  lastDocId: string;
}

const DEFAULT_EDITOR_OPTIONS: EditorPageOptions = {
  mode: 'edit',
  bodyEditorMode: 'tiptap',
  rightTab: 'compliance',
  lastDocId: '',
};

function validateEditorOptions(raw: Record<string, unknown>): Partial<EditorPageOptions> {
  const out: Partial<EditorPageOptions> = {};
  if (raw.mode === 'edit' || raw.mode === 'preview') out.mode = raw.mode;
  if (raw.bodyEditorMode === 'tiptap' || raw.bodyEditorMode === 'blocks') {
    out.bodyEditorMode = raw.bodyEditorMode;
  }
  if (
    raw.rightTab === 'compliance' ||
    raw.rightTab === 'spellcheck' ||
    raw.rightTab === 'ai' ||
    raw.rightTab === 'versions'
  ) {
    out.rightTab = raw.rightTab;
  }
  if (typeof raw.lastDocId === 'string') out.lastDocId = raw.lastDocId;
  return out;
}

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
  const isEn = locale === 'en';
  const { options: editorOpts, setOption: setEditorOpt } = usePageOptions<EditorPageOptions>(
    'editor',
    DEFAULT_EDITOR_OPTIONS,
    validateEditorOptions
  );
  const mode = editorOpts.mode;
  const setMode = (next: 'edit' | 'preview') => setEditorOpt('mode', next);
  const bodyEditorMode = editorOpts.bodyEditorMode;
  const setBodyEditorMode = (next: 'tiptap' | 'blocks') => setEditorOpt('bodyEditorMode', next);
  const rightTab = editorOpts.rightTab;
  const setRightTab = (next: 'compliance' | 'spellcheck' | 'ai' | 'versions') =>
    setEditorOpt('rightTab', next);

  const [selectedDocId, setSelectedDocIdState] = useState<string>(initialDocId || '');
  const setSelectedDocId = (nextId: string) => {
    setSelectedDocIdState(nextId);
    setEditorOpt('lastDocId', nextId);
  };

  const [draftDoc, setDraftDoc] = useState<StoredDoc | null>(null);
  const [draftRevision, setDraftRevision] = useState(0);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved'>('idle');
  const latestDraftRef = useRef<StoredDoc | null>(null);
  const onDataChangedRef = useRef(onDataChanged);
  const autoSaveNoteRef = useRef(t.editor.autoSaveNote);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const [pendingFixes, setPendingFixes] = useState<{ model: DocModel; applied: AppliedFix[] } | null>(null);
  const [snapshotNote, setSnapshotNote] = useState('');
  const [diffVersion, setDiffVersion] = useState<{
    version: number;
    savedAt: string;
    note: string;
    model: DocModel;
  } | null>(null);
  const [tagInput, setTagInput] = useState('');
  const [tagEditorOpen, setTagEditorOpen] = useState(false);

  // AI state
  const [aiSubTab, setAiSubTab] = useState<'tasks' | 'chat'>('chat');
  const [aiBusy, setAiBusy] = useState<string | null>(null);
  const [aiOutput, setAiOutput] = useState<{
    task: string;
    model: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // Decree 30/2020 JSON Template Manager modal & file input ref
  const [jsonTemplateModalOpen, setJsonTemplateModalOpen] = useState(false);
  const [jsonTemplateInitialTab, setJsonTemplateInitialTab] =
    useState<VnJsonTemplateModalTab>('browse');
  const [biddingInsertOpen, setBiddingInsertOpen] = useState(false);
  const importFileInputRef = useRef<HTMLInputElement | null>(null);

  // 30-second periodic IndexedDB draft auto-save state
  const [periodicAutoSaveAt, setPeriodicAutoSaveAt] = useState<string | null>(null);
  const [recoverableEditorDraft, setRecoverableEditorDraft] =
    useState<EditorAutoSaveDraft | null>(null);
  const activeDocSnapshotRef = useRef<StoredDoc | null>(null);

  const effectiveDocId =
    (selectedDocId && docs.some((d) => d.id === selectedDocId) && selectedDocId) ||
    (initialDocId && docs.some((d) => d.id === initialDocId) && initialDocId) ||
    (editorOpts.lastDocId && docs.some((d) => d.id === editorOpts.lastDocId) && editorOpts.lastDocId) ||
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

  const spellcheckPlainText = useMemo(() => {
    if (!activeDoc) return '';
    return extractSpellcheckTextFromDocModel(activeDoc.model);
  }, [activeDoc]);

  const localSpellIssueCount = useMemo(() => {
    if (!spellcheckPlainText.trim()) return 0;
    return runLocalSpellcheck(spellcheckPlainText, { languages: 'auto' }).stats.total;
  }, [spellcheckPlainText]);

  useEffect(() => {
    onDataChangedRef.current = onDataChanged;
    autoSaveNoteRef.current = t.editor.autoSaveNote;
  });

  // 1.5s debounced auto-save triggered purely by primitive draftRevision
  useEffect(() => {
    if (draftRevision === 0) return;
    const docSnapshot = latestDraftRef.current;
    if (!docSnapshot || docSnapshot.id !== effectiveDocId) return;

    let cancelled = false;
    setAutoSaveStatus('saving');
    const timer = window.setTimeout(async () => {
      const current = latestDraftRef.current;
      if (cancelled || !current || current.id !== effectiveDocId) return;
      try {
        await saveDoc(current, autoSaveNoteRef.current);
        await onDataChangedRef.current();
        if (!cancelled) setAutoSaveStatus('saved');
      } catch {
        if (!cancelled) setAutoSaveStatus('idle');
      }
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [draftRevision, effectiveDocId]);

  // Keep latest activeDoc in ref for the 30-second periodic IndexedDB checkpoint
  useEffect(() => {
    activeDocSnapshotRef.current = activeDoc || null;
  });

  // Periodic 30-second IndexedDB draft auto-save to guarantee zero data loss
  useEffect(() => {
    let active = true;
    const intervalId = window.setInterval(async () => {
      const current = activeDocSnapshotRef.current;
      if (!active || !current) return;
      try {
        const saved = await saveEditorAutoDraft({
          docId: current.id,
          title: current.title,
          profileId: current.profileId,
          model: current.model,
        });
        if (active) setPeriodicAutoSaveAt(saved.savedAt);
      } catch {
        // ignore transient storage errors
      }
    }, AUTOSAVE_INTERVAL_MS);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  // Detect newer 30s auto-saved draft in IndexedDB when switching/loading document
  useEffect(() => {
    if (!effectiveDocId) return;
    let active = true;
    Promise.resolve()
      .then(async () => {
        const savedDraft = await getEditorAutoDraft();
        if (!active || !savedDraft || savedDraft.docId !== effectiveDocId) {
          if (active) setRecoverableEditorDraft(null);
          return;
        }
        const currentUpdatedAt = baseDoc?.updatedAt ? Date.parse(baseDoc.updatedAt) : 0;
        const draftTime = Date.parse(savedDraft.savedAt);
        if (Number.isFinite(draftTime) && draftTime > currentUpdatedAt + 5000) {
          setRecoverableEditorDraft(savedDraft);
        } else {
          setRecoverableEditorDraft(null);
        }
      })
      .catch(() => {
        if (active) setRecoverableEditorDraft(null);
      });
    return () => {
      active = false;
    };
  }, [effectiveDocId, baseDoc?.updatedAt]);

  const updateModel = (updater: (m: DocModel) => DocModel) => {
    if (!activeDoc) return;
    const nextModel = updater(structuredClone(activeDoc.model));
    const nextDoc: StoredDoc = {
      ...activeDoc,
      title: nextModel.meta.title || activeDoc.title,
      model: nextModel,
    };
    latestDraftRef.current = nextDoc;
    setDraftDoc(nextDoc);
    setDraftRevision((rev) => rev + 1);
  };

  const handleCreateNew = async () => {
    const sample = createSampleCongVan();
    const timeStr = new Date().toLocaleTimeString(dateLocale, { hour: '2-digit', minute: '2-digit' });
    sample.meta.title = t.editor.newDocTitle.replace('{time}', timeStr);
    const newDoc: StoredDoc = {
      id: `doc-${Date.now()}`,
      title: sample.meta.title,
      profileId: profiles[0]?.id || 'vn-nd30-2020',
      model: sample,
      version: 1,
      updatedAt: new Date().toISOString(),
    };
    await saveDoc(newDoc, t.editor.createdNote);
    await onDataChanged();
    setSelectedDocId(newDoc.id);
  };

  const handleImportFile = async (file: File) => {
    try {
      const { parseFileToDocModel } = await import('@/shared/engine/parsers');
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
        folder: t.editor.folderEditor,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        size: file.size,
        format: file.name.split('.').pop()?.toLowerCase() || 'txt',
        blob: file,
      });
      await saveDoc(newDoc, t.editor.importedFrom.replace('{name}', file.name));
      await onDataChanged();
      setSelectedDocId(newDoc.id);
      await dispatchSmartNotification({
        title: t.editor.importedNotifTitle,
        body: t.editor.importedNotifBody.replace('{name}', file.name),
        category: 'job',
        targetView: 'editor',
      });
    } catch (err) {
      setAiError(err instanceof Error ? err.message : t.editor.importError);
    }
  };

  const handleSave = async (note?: string) => {
    if (!activeDoc) return;
    latestDraftRef.current = null;
    setDraftRevision(0);
    setSaving(true);
    try {
      await saveDoc(activeDoc, note || t.editor.manualSaveNote);
      await onDataChanged();
      setAutoSaveStatus('saved');
      const errCount = violations.filter((v) => v.severity === 'error').length;
      if (errCount > 0) {
        await dispatchSmartNotification({
          title: t.editor.savedWarnTitle.replace('{count}', String(errCount)),
          body: t.editor.savedWarnBody
            .replace('{title}', activeDoc.title)
            .replace('{count}', String(errCount))
            .replace('{profile}', activeProfile?.shortName || ''),
          category: 'style',
          targetView: 'editor',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePin = async () => {
    if (!activeDoc) return;
    const nextPinned = !activeDoc.pinned;
    setDraftDoc({ ...activeDoc, pinned: nextPinned });
    const updated = await toggleDocPin(activeDoc.id);
    if (updated) {
      await onDataChanged();
    }
  };

  const handleAddTag = async (rawTag: string) => {
    if (!activeDoc) return;
    const clean = rawTag.trim().replace(/^#+/, '').slice(0, 24);
    if (!clean) return;
    const existingTags = activeDoc.tags || [];
    if (existingTags.some((tg) => tg.toLowerCase() === clean.toLowerCase()) || existingTags.length >= 8) {
      setTagInput('');
      return;
    }
    const nextTags = [...existingTags, clean];
    setDraftDoc({ ...activeDoc, tags: nextTags });
    setTagInput('');
    await updateDocTags(activeDoc.id, nextTags);
    await onDataChanged();
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!activeDoc) return;
    const nextTags = (activeDoc.tags || []).filter((tg) => tg !== tagToRemove);
    setDraftDoc({ ...activeDoc, tags: nextTags });
    await updateDocTags(activeDoc.id, nextTags);
    await onDataChanged();
  };

  const handleSaveManualSnapshot = async () => {
    if (!activeDoc || saving) return;
    const note =
      snapshotNote.trim() ||
      (isEn ? 'Manual snapshot' : 'Mốc lưu thủ công');
    setSnapshotNote('');
    await handleSave(note);
  };

  const handleSafeRestoreVersion = async (v: {
    version: number;
    savedAt: string;
    note: string;
    model: DocModel;
  }) => {
    if (!activeDoc) return;
    setSaving(true);
    try {
      // Save safety snapshot of current state before restoring
      await saveDoc(
        activeDoc,
        isEn
          ? `Before restoring v${v.version}`
          : `Trước khi khôi phục v${v.version}`
      );
      const restoredDoc: StoredDoc = {
        ...activeDoc,
        model: structuredClone(v.model),
      };
      const savedRestored = await saveDoc(
        restoredDoc,
        isEn ? `Restored from v${v.version}` : `Khôi phục từ phiên bản ${v.version}`
      );
      setDraftDoc(savedRestored);
      setDiffVersion(null);
      await onDataChanged();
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
      t.editor.autoFixedNote.replace('{count}', String(pendingFixes.applied.length))
    );
    await onDataChanged();
    await dispatchSmartNotification({
      title: t.editor.autoFixedNotifTitle,
      body: t.editor.autoFixedNotifBody
        .replace('{count}', String(pendingFixes.applied.length))
        .replace('{profile}', activeProfile?.shortName || ''),
      category: 'style',
      targetView: 'editor',
    });
  };

  const handleExport = async (fmt: 'docx' | 'pdf' | 'html' | 'md') => {
    if (!activeDoc || !activeProfile) return;
    setExporting(fmt);
    const jobId = `job-${Date.now()}`;
    try {
      const { renderDocModel } = await import('@/shared/engine/renderers');
      let rendered;
      if (fmt === 'pdf') {
        const [{ renderHtmlToPrintFidelityPdf }, htmlOut] = await Promise.all([
          import('@/lib/convert/print-fidelity-engine'),
          renderDocModel(activeDoc.model, 'html', activeProfile),
        ]);
        const pdfBlob = await renderHtmlToPrintFidelityPdf(
          htmlOut.previewText || '',
          activeDoc.title || 'tai-lieu',
          {
            orientation:
              activeDoc.model.page.orientation === 'landscape' ? 'landscape' : 'portrait',
            marginsMm: activeProfile.page.marginsMm || activeDoc.model.page.marginsMm,
          }
        );
        rendered = {
          blob: pdfBlob,
          filename: htmlOut.filename.replace(/\.html$/i, '.pdf'),
          mime: 'application/pdf',
        };
      } else {
        rendered = await renderDocModel(activeDoc.model, fmt, activeProfile);
      }
      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: t.editor.folderExports,
        name: rendered.filename,
        mime: rendered.mime,
        size: rendered.blob.size,
        format: fmt,
        blob: rendered.blob,
      });
      await saveJob({
        id: jobId,
        opId: 'doc.vn-format',
        label: t.editor.exportJobLabel.replace('{format}', fmt.toUpperCase()),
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
        title: t.editor.exportNotifTitle.replace('{format}', fmt.toUpperCase()),
        body: t.editor.exportNotifBody.replace('{name}', rendered.filename),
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
      | 'translate-vi-en'
      | 'translate-en-vi'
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

      const promptMap: Record<string, string> = {
        'classify-doc': 'Phân loại loại văn bản hành chính Việt Nam sau và giải thích ngắn gọn bằng tiếng Việt.',
        'extract-vn-fields': 'Trích xuất tên cơ quan, số ký hiệu, ngày tháng, trích yếu của văn bản sau.',
        'review-style': 'Rà soát lỗi văn phong, viết hoa và đề xuất chỉnh sửa ngắn gọn theo NĐ 30/2020.',
        'fix-capitalization': 'Chuẩn hóa viết hoa tiếng Việt cho văn bản sau và trả về văn bản đã sửa.',
        'summarize-trich-yeu': 'Đề xuất 1 dòng trích yếu chuẩn văn thư cho văn bản sau.',
        'rewrite-selection': 'Viết lại nội dung sau theo văn phong hành chính công vụ trang trọng, súc tích.',
        'translate-vi-en': 'Dịch toàn bộ văn bản hành chính sau sang tiếng Anh trang trọng, giữ nguyên cấu trúc và các biến {{...}} nếu có.',
        'translate-en-vi': 'Dịch toàn bộ văn bản sau sang tiếng Việt trang trọng chuẩn hành chính, giữ nguyên cấu trúc và các biến {{...}} nếu có.',
      };

      // 0. Dedicated Chrome Built-in AI path (Small Expert Models + Translator + Gemini Nano)
      const shouldRunChrome =
        (activeProvider && isChromeLocalProvider(activeProvider)) ||
        task === 'translate-vi-en' ||
        task === 'translate-en-vi';

      if (shouldRunChrome && activeProvider && isChromeLocalProvider(activeProvider)) {
        if (task === 'translate-vi-en' || task === 'translate-en-vi') {
          const translated = await chromeTranslateText(
            plainText,
            task === 'translate-vi-en' ? 'vi' : 'en',
            task === 'translate-vi-en' ? 'en' : 'vi'
          );
          setAiOutput({
            task,
            model: `${activeProvider.name} · Translator API (Offline)`,
            payload: { outputText: translated },
          });
          return;
        }
        if (task === 'summarize-trich-yeu') {
          const sum = await chromeSummarizeText(plainText, {
            type: 'tldr',
            length: 'short',
            outputLanguage: 'vi',
          });
          setAiOutput({
            task,
            model: `${activeProvider.name} · ${sum.engine}`,
            payload: { outputText: sum.outputText },
          });
          return;
        }
        if (task === 'rewrite-selection') {
          const rw = await chromeRewriteText(plainText, {
            tone: 'more-formal',
            outputLanguage: 'vi',
          });
          setAiOutput({
            task,
            model: `${activeProvider.name} · ${rw.engine}`,
            payload: { outputText: rw.outputText },
          });
          return;
        }
        const chatRes = await runChromeLocalChat({
          systemPrompt: 'Bạn là trợ lý văn thư Việt Nam tuân thủ NĐ 30/2020/NĐ-CP.',
          userPrompt: `${promptMap[task]}\n\n${plainText.slice(0, 14000)}`,
          model: chosenModel || 'gemini-nano',
          outputLanguage: 'vi',
        });
        setAiOutput({
          task,
          model: `${activeProvider.name} · ${chatRes.modelUsed}`,
          payload: { outputText: chatRes.outputText },
        });
        return;
      }

      // Direct offline translation via Chrome Translator API when available
      if (task === 'translate-vi-en' || task === 'translate-en-vi') {
        try {
          const translated = await chromeTranslateText(
            plainText,
            task === 'translate-vi-en' ? 'vi' : 'en',
            task === 'translate-vi-en' ? 'en' : 'vi'
          );
          setAiOutput({
            task,
            model: 'Chrome Built-in AI · Translator API (Offline)',
            payload: { outputText: translated },
          });
          return;
        } catch {
          // Fall through to active provider (Ollama or Cloud AI) if Chrome Translator is not installed
        }
      }

      if (activeProvider && (activeProvider.mode === 'browser_local' || isLoopbackUrl(activeProvider.baseUrl))) {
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
          throw new Error(`${activeProvider.name} HTTP ${resp.status}. ${t.editor.localProviderHint}`);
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
        try {
          const chromeStatus = await getChromeLocalStatus(true);
          if (chromeStatus.overallStatus === 'READY') {
            const fallbackRes = await runChromeLocalChat({
              systemPrompt: 'Bạn là trợ lý văn thư Việt Nam tuân thủ NĐ 30/2020/NĐ-CP.',
              userPrompt: `${promptMap[task]}\n\n${plainText.slice(0, 14000)}`,
              model: 'gemini-nano',
              outputLanguage: 'vi',
            });
            setAiOutput({
              task,
              model: `Chrome Built-in AI (Offline) · ${fallbackRes.modelUsed}`,
              payload: { outputText: fallbackRes.outputText },
            });
            return;
          }
        } catch {
          // Fall through to offline error message
        }
        throw new Error(t.editor.offlineAiError);
      }

      const secret =
        activeProvider && activeProvider.adapterType !== 'google_gemini_server'
          ? getSessionSecret(activeProvider.id)
          : undefined;

      const serverTask =
        task === 'translate-vi-en' || task === 'translate-en-vi' ? 'custom-prompt' : task;
      const serverPrompt =
        task === 'translate-vi-en' || task === 'translate-en-vi' ? promptMap[task] : undefined;

      const resp = await fetch('/api/v1/ai/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          task: serverTask,
          prompt: serverPrompt,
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
      setAiError(err instanceof Error ? err.message : t.editor.aiFailed);
    } finally {
      setAiBusy(null);
    }
  };

  const handleOcrImage = async (file: File) => {
    if (!isOnline) {
      setAiError(t.editor.ocrOfflineError);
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
      setAiError(err instanceof Error ? err.message : t.editor.ocrFailed);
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
      const paras = p.outputText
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
    }
    setAiOutput(null);
  };

  const handleApplyJsonTemplate = async (
    template: VnJsonTemplateRecord,
    applyMode: 'replace' | 'new'
  ) => {
    const clonedModel = cloneDocModelFromTemplate(template);
    const now = new Date().toISOString();
    if (applyMode === 'replace' && activeDoc) {
      const nextDoc: StoredDoc = {
        ...activeDoc,
        title: clonedModel.meta.title || template.name,
        profileId: template.profileId || activeDoc.profileId,
        model: clonedModel,
        updatedAt: now,
      };
      latestDraftRef.current = nextDoc;
      setDraftDoc(nextDoc);
      setDraftRevision((r) => r + 1);
      await saveDoc(nextDoc, `Áp dụng mẫu JSON: ${template.name}`);
      await onDataChanged();
      return;
    }

    const created: StoredDoc = {
      id: `doc-${crypto.randomUUID()}`,
      title: clonedModel.meta.title || template.name,
      profileId: template.profileId || 'nd30-2020',
      model: clonedModel,
      version: 1,
      updatedAt: now,
    };
    await saveDoc(created, `Tạo từ mẫu JSON: ${template.name}`);
    await onDataChanged();
    latestDraftRef.current = null;
    setDraftDoc(null);
    setDraftRevision(0);
    setAutoSaveStatus('idle');
    setSelectedDocId(created.id);
  };

  const handleInsertAiTextToBody = (rawText: string, insertMode: 'append' | 'replace') => {
    const paragraphs = rawText
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paragraphs.length === 0) return;

    const newBlocks: Block[] = paragraphs.map((text) => ({
      type: 'paragraph',
      content: [{ type: 'text', text }],
      style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
    }));

    updateModel((m) => {
      const trailingBlocks = m.body.filter(
        (b) => b.type === 'recipients' || b.type === 'signature'
      );
      if (insertMode === 'replace') {
        m.body = [...newBlocks, ...trailingBlocks];
      } else {
        const mainBlocks = m.body.filter(
          (b) => b.type !== 'recipients' && b.type !== 'signature'
        );
        m.body = [...mainBlocks, ...newBlocks, ...trailingBlocks];
      }
      return m;
    });
  };

  const handleApplyBiddingInsert = (payload: BiddingInsertPayload) => {
    updateModel((m) => {
      if (
        (payload.applyMode === 'fill_header' || payload.applyMode === 'both') &&
        payload.vnHeaderPatch
      ) {
        const currentVn = m.meta.vn || { tenCoQuan: 'ĐƠN VỊ BAN HÀNH' };
        m.meta.vn = {
          ...currentVn,
          ...(payload.vnHeaderPatch.tenCoQuan
            ? { tenCoQuan: payload.vnHeaderPatch.tenCoQuan }
            : {}),
          ...(payload.vnHeaderPatch.kinhGui
            ? { kinhGui: payload.vnHeaderPatch.kinhGui }
            : {}),
          ...(payload.vnHeaderPatch.trichYeu
            ? { trichYeu: payload.vnHeaderPatch.trichYeu }
            : {}),
        };
      }

      if (
        (payload.applyMode === 'insert_body' || payload.applyMode === 'both') &&
        payload.bodyParagraphs.length > 0
      ) {
        const newBlocks: Block[] = payload.bodyParagraphs.map((text) => ({
          type: 'paragraph',
          content: [{ type: 'text', text }],
          style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
        }));
        const trailingBlocks = m.body.filter(
          (b) => b.type === 'recipients' || b.type === 'signature'
        );
        const mainBlocks = m.body.filter(
          (b) => b.type !== 'recipients' && b.type !== 'signature'
        );
        m.body = [...mainBlocks, ...newBlocks, ...trailingBlocks];
      }
      return m;
    });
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
      {recoverableEditorDraft && (
        <div className="glass-surface flex flex-wrap items-center justify-between gap-2.5 rounded-lg border-blue-300/70 dark:border-blue-800/60 bg-blue-50/70 dark:bg-blue-950/30 px-3.5 py-2 text-xs text-blue-900 dark:text-blue-200">
          <span className="truncate">
            {isEn
              ? `Found a newer 30s auto-saved draft (${new Date(recoverableEditorDraft.savedAt).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}).`
              : `Tìm thấy bản nháp tự động lưu 30s mới hơn lúc ${new Date(recoverableEditorDraft.savedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}.`}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                const nextDoc: StoredDoc = {
                  ...activeDoc,
                  title: recoverableEditorDraft.title || activeDoc.title,
                  profileId: recoverableEditorDraft.profileId || activeDoc.profileId,
                  model: structuredClone(recoverableEditorDraft.model),
                };
                latestDraftRef.current = nextDoc;
                setDraftDoc(nextDoc);
                setDraftRevision((r) => r + 1);
                setRecoverableEditorDraft(null);
              }}
              className="btn-glass-primary h-7 px-2.5"
            >
              {isEn ? 'Restore draft' : 'Khôi phục bản nháp'}
            </button>
            <button
              type="button"
              onClick={() => {
                setRecoverableEditorDraft(null);
                void clearEditorAutoDraft().catch(() => undefined);
              }}
              className="btn-glass-ghost h-7 px-2.5"
            >
              {isEn ? 'Dismiss' : 'Bỏ qua'}
            </button>
          </div>
        </div>
      )}

      {/* Top Document Toolbar (Desktop inline + Mobile/Tablet Radix DropdownActions) */}
      <div className="glass-surface flex flex-col gap-2.5 rounded-lg p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <input
          ref={importFileInputRef}
          type="file"
          accept=".docx,.md,.html,.txt,.json"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleImportFile(f);
            e.target.value = '';
          }}
        />

        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <AppSelect
            value={effectiveDocId}
            onChange={(e) => {
              setSelectedDocId(e.target.value);
              latestDraftRef.current = null;
              setDraftDoc(null);
              setDraftRevision(0);
              setAutoSaveStatus('idle');
            }}
            aria-label={t.editor.selectDoc}
            className="w-full sm:w-auto sm:min-w-[200px] lg:max-w-xs"
          >
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.pinned ? '★ ' : ''}
                {d.title}
              </option>
            ))}
          </AppSelect>

          <button
            type="button"
            onClick={handleTogglePin}
            aria-label={
              activeDoc.pinned
                ? isEn
                  ? 'Unpin document'
                  : 'Bỏ ghim văn bản'
                : isEn
                ? 'Pin document'
                : 'Ghim văn bản lên đầu'
            }
            title={
              activeDoc.pinned
                ? isEn
                  ? 'Pinned — click to unpin'
                  : 'Đã ghim — bấm để bỏ ghim'
                : isEn
                ? 'Pin document to top'
                : 'Ghim văn bản lên đầu'
            }
            className={`btn-glass h-8 w-8 p-0 shrink-0 ${
              activeDoc.pinned
                ? 'border-blue-500/40 bg-blue-500/12 text-blue-600 dark:text-blue-400'
                : ''
            }`}
          >
            <Pin className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={handleCreateNew}
            className="hidden lg:inline-flex btn-glass h-8 px-3 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t.editor.createNew}</span>
          </button>

          <button
            type="button"
            onClick={() => importFileInputRef.current?.click()}
            className="hidden lg:inline-flex btn-glass h-8 px-3 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{t.editor.importBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setJsonTemplateInitialTab('browse');
              setJsonTemplateModalOpen(true);
            }}
            className="hidden lg:inline-flex btn-glass h-8 px-3 whitespace-nowrap"
          >
            <FileJson className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
            <span>{isEn ? 'Decree 30 Templates' : 'Mẫu JSON NĐ 30'}</span>
          </button>

          <button
            type="button"
            onClick={() => setBiddingInsertOpen(true)}
            className="hidden lg:inline-flex btn-glass h-8 px-3 whitespace-nowrap"
          >
            <GitBranch className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
            <span>{isEn ? 'Insert Bidding Info' : 'Chèn Gói thầu'}</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 lg:justify-end">
          {/* Edit / Preview switcher */}
          <div className="flex items-center rounded-lg bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
            <button
              type="button"
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-normal transition-colors whitespace-nowrap ${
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
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-normal transition-colors whitespace-nowrap ${
                mode === 'preview'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{t.editor.modePreview}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {autoSaveStatus !== 'idle' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                {autoSaveStatus === 'saving' ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>{t.editor.autoSavingLabel}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                    <span>{t.editor.autoSavedLabel}</span>
                  </>
                )}
              </span>
            )}

            <button
              type="button"
              onClick={() => handleSave()}
              disabled={saving}
              className="btn-glass h-8 px-2.5 sm:px-3 whitespace-nowrap"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? t.common.saving : t.common.save}</span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('docx')}
              disabled={exporting !== null}
              className="btn-glass-primary h-8 px-2.5 sm:px-3 disabled:opacity-60 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{exporting === 'docx' ? t.editor.exporting : t.editor.exportDocx}</span>
            </button>

            <button
              type="button"
              onClick={() => handleExport('pdf')}
              disabled={exporting !== null}
              className="hidden lg:inline-flex btn-glass h-8 px-3 disabled:opacity-60 whitespace-nowrap"
            >
              <FileDown className="h-3.5 w-3.5" />
              <span>{exporting === 'pdf' ? t.editor.exporting : t.editor.exportPdf}</span>
            </button>

            {/* Mobile & Tablet (<lg): Consolidated Radix DropdownActions */}
            <div className="lg:hidden">
              <DropdownActions
                label={isEn ? 'More document actions' : 'Thao tác văn bản khác'}
                items={[
                  {
                    id: 'm-create-new',
                    label: t.editor.createNew,
                    icon: Plus,
                    onClick: handleCreateNew,
                  },
                  {
                    id: 'm-import-file',
                    label: t.editor.importBtn,
                    icon: Upload,
                    onClick: () => importFileInputRef.current?.click(),
                  },
                  {
                    id: 'm-json-templates',
                    label: isEn ? 'Decree 30 JSON Templates' : 'Kho mẫu JSON NĐ 30/2020',
                    icon: FileJson,
                    onClick: () => {
                      setJsonTemplateInitialTab('browse');
                      setJsonTemplateModalOpen(true);
                    },
                  },
                  {
                    id: 'm-bidding-insert',
                    label: isEn ? 'Insert Bidding / Party Info' : 'Chèn biến Gói thầu & Đối tác',
                    icon: GitBranch,
                    onClick: () => setBiddingInsertOpen(true),
                  },
                  {
                    id: 'm-save-json-template',
                    label: isEn ? 'Save current doc as JSON template' : 'Lưu văn bản làm mẫu JSON',
                    icon: Save,
                    onClick: () => {
                      setJsonTemplateInitialTab('save');
                      setJsonTemplateModalOpen(true);
                    },
                  },
                  {
                    id: 'm-export-pdf',
                    label: t.editor.exportPdf,
                    icon: FileDown,
                    disabled: exporting !== null,
                    onClick: () => handleExport('pdf'),
                  },
                  {
                    id: 'm-export-html',
                    label: t.editor.exportHtml,
                    icon: FileCode2,
                    disabled: exporting !== null,
                    onClick: () => handleExport('html'),
                  },
                  {
                    id: 'm-export-md',
                    label: t.editor.exportMd,
                    icon: FileCode2,
                    disabled: exporting !== null,
                    onClick: () => handleExport('md'),
                  },
                ]}
              />
            </div>

            {/* Desktop (lg+): Secondary export & template save dropdown */}
            <div className="hidden lg:block">
              <DropdownActions
                items={[
                  {
                    id: 'save-as-json-tpl',
                    label: isEn ? 'Save current doc as JSON template' : 'Lưu văn bản làm mẫu JSON',
                    icon: FileJson,
                    onClick: () => {
                      setJsonTemplateInitialTab('save');
                      setJsonTemplateModalOpen(true);
                    },
                  },
                  {
                    id: 'export-html',
                    label: t.editor.exportHtml,
                    icon: FileCode2,
                    disabled: exporting !== null,
                    onClick: () => handleExport('html'),
                  },
                  {
                    id: 'export-md',
                    label: t.editor.exportMd,
                    icon: FileCode2,
                    disabled: exporting !== null,
                    onClick: () => handleExport('md'),
                  },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Compact Document Tags Bar */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-2.5">
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 mr-0.5">
            <Tag className="h-3 w-3" />
            <span>{isEn ? 'Tags:' : 'Thẻ:'}</span>
          </span>

          {(activeDoc.tags || []).map((tg) => (
            <span
              key={tg}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-800/70 px-2 py-0.5 text-[11px] text-slate-700 dark:text-slate-200"
            >
              <span>#{tg}</span>
              <button
                type="button"
                onClick={() => handleRemoveTag(tg)}
                aria-label={isEn ? `Remove tag ${tg}` : `Xóa thẻ ${tg}`}
                className="text-slate-400 hover:text-red-500 transition-colors"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </span>
          ))}

          {tagEditorOpen ? (
            <div className="inline-flex flex-wrap items-center gap-1.5">
              <TextInput
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddTag(tagInput);
                  } else if (e.key === 'Escape') {
                    setTagEditorOpen(false);
                    setTagInput('');
                  }
                }}
                maxLength={24}
                placeholder={isEn ? 'Tag name + Enter' : 'Tên thẻ + Enter'}
                containerClassName="w-36"
                className="h-7 text-[11px]"
              />
              <button
                type="button"
                onClick={() => handleAddTag(tagInput)}
                className="btn-glass h-7 px-2 text-[11px]"
              >
                {isEn ? 'Add' : 'Thêm'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTagEditorOpen(false);
                  setTagInput('');
                }}
                className="btn-glass-ghost h-7 w-7 p-0"
                aria-label={t.common.close}
              >
                <X className="h-3 w-3" />
              </button>
              {(isEn
                ? ['Urgent', 'Internal', 'Contract', 'Report']
                : ['Khẩn', 'Nội bộ', 'Hợp đồng', 'Công văn', 'Báo cáo']
              )
                .filter((s) => !(activeDoc.tags || []).some((tg) => tg.toLowerCase() === s.toLowerCase()))
                .slice(0, 4)
                .map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => handleAddTag(suggestion)}
                    className="rounded-md border border-dashed border-slate-300/80 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-normal text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
                  >
                    + {suggestion}
                  </button>
                ))}
            </div>
          ) : (
            (activeDoc.tags || []).length < 8 && (
              <button
                type="button"
                onClick={() => setTagEditorOpen(true)}
                className="inline-flex h-6 items-center gap-1 rounded-md border border-dashed border-slate-300/80 dark:border-slate-700 px-2 text-[11px] font-normal text-slate-500 hover:border-blue-400 hover:text-blue-600 dark:text-slate-400 dark:hover:text-blue-400 transition-colors"
              >
                <Plus className="h-2.5 w-2.5" />
                <span>{isEn ? 'Add tag' : 'Gắn thẻ'}</span>
              </button>
            )
          )}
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
                  <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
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
                  <TextInput
                    label={t.editor.parentAgency}
                    type="text"
                    maxLength={120}
                    value={vn.coQuanChuQuan || ''}
                    onChange={(e) =>
                      updateModel((m) => {
                        m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), coQuanChuQuan: e.target.value };
                        return m;
                      })
                    }
                    placeholder="ỦY BAN NHÂN DÂN THÀNH PHỐ HÀ NỘI"
                  />
                  <TextInput
                    label={t.editor.issuingAgency}
                    type="text"
                    maxLength={120}
                    value={vn.tenCoQuan || ''}
                    onChange={(e) =>
                      updateModel((m) => {
                        m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), tenCoQuan: e.target.value };
                        return m;
                      })
                    }
                    placeholder="SỞ KHOA HỌC VÀ CÔNG NGHỆ"
                  />
                  <TextInput
                    label={t.editor.docNumber}
                    type="text"
                    maxLength={60}
                    value={vn.soKyHieu || ''}
                    onChange={(e) =>
                      updateModel((m) => {
                        m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), soKyHieu: e.target.value };
                        return m;
                      })
                    }
                    placeholder="1248/SKHCN-VP"
                    className="font-mono-tabular"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput
                      label={t.editor.location}
                      type="text"
                      maxLength={60}
                      value={vn.diaDanh || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), diaDanh: e.target.value };
                          return m;
                        })
                      }
                      placeholder="Hà Nội"
                    />
                    <TextInput
                      label={t.editor.issueDate}
                      type="date"
                      showCount={false}
                      value={vn.ngayThangNam || ''}
                      onChange={(e) =>
                        updateModel((m) => {
                          m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), ngayThangNam: e.target.value };
                          return m;
                        })
                      }
                      className="font-mono-tabular"
                    />
                  </div>
                  <TextInput
                    label={t.editor.docType}
                    type="text"
                    maxLength={80}
                    value={vn.tenLoai || ''}
                    onChange={(e) =>
                      updateModel((m) => {
                        m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), tenLoai: e.target.value };
                        return m;
                      })
                    }
                    placeholder="QUYẾT ĐỊNH, THÔNG BÁO..."
                  />
                  <TextInput
                    label={t.editor.abstract}
                    type="text"
                    maxLength={240}
                    value={vn.trichYeu || ''}
                    onChange={(e) =>
                      updateModel((m) => {
                        m.meta.vn = { ...(m.meta.vn || { tenCoQuan: '' }), trichYeu: e.target.value };
                        m.meta.title = e.target.value || m.meta.title;
                        return m;
                      })
                    }
                    placeholder="V/v ..."
                  />
                </div>
              </div>

              {/* Body Editor: Tiptap Rich Text (default) or Structured Blocks */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2.5">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      {t.editor.bodyContent} ({activeDoc.model.body.length} {t.editor.blocks})
                    </h2>
                    <div className="flex items-center gap-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
                      <button
                        type="button"
                        onClick={() => setBodyEditorMode('tiptap')}
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-normal transition-colors ${
                          bodyEditorMode === 'tiptap'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <AlignLeft className="h-3 w-3" />
                        <span>Tiptap</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setBodyEditorMode('blocks')}
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-normal transition-colors ${
                          bodyEditorMode === 'blocks'
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                        }`}
                      >
                        <Layers className="h-3 w-3" />
                        <span>{isEn ? 'Blocks' : 'Khối'}</span>
                      </button>
                    </div>
                  </div>

                  {bodyEditorMode === 'blocks' && (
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
                                  text: t.editor.newHeadingText,
                                  marks: ['bold'],
                                },
                              ],
                            });
                            return m;
                          })
                        }
                        className="btn-glass h-7 px-2.5 text-xs"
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
                        className="btn-glass h-7 px-2.5 text-xs"
                      >
                        {t.editor.addParagraph}
                      </button>
                    </div>
                  )}
                </div>

                {bodyEditorMode === 'tiptap' ? (
                  (() => {
                    const splitBody = docBodyBlocksToTiptapHtml(activeDoc.model.body);
                    const specialEntries = activeDoc.model.body
                      .map((blk, idx) => ({ blk, idx }))
                      .filter(
                        ({ blk }) => blk.type === 'signature' || blk.type === 'recipients'
                      );
                    return (
                      <div className="space-y-3.5">
                        <VnTiptapEditor
                          docId={activeDoc.id}
                          value={splitBody.html}
                          autoSaveStatus={autoSaveStatus}
                          periodicAutoSaveAt={periodicAutoSaveAt}
                          isOnline={isOnline}
                          fontFamily={activeDoc.model.page.fontFamily || 'Times New Roman'}
                          onSaveRequest={() => {
                            void handleSave(
                              isEn ? 'Saved via Ctrl+S (Tiptap)' : 'Lưu bằng phím tắt Ctrl+S (Tiptap)'
                            );
                          }}
                          onChange={(nextHtml) => {
                            updateModel((m) => {
                              const currentPreserved = m.body.filter(
                                (b) =>
                                  b.type === 'signature' ||
                                  b.type === 'recipients' ||
                                  b.type === 'image' ||
                                  b.type === 'pageBreak'
                              );
                              m.body = tiptapHtmlToDocBodyBlocks(nextHtml, currentPreserved);
                              return m;
                            });
                          }}
                        />

                        {/* Decree 30/2020 Recipients & Signature blocks synced alongside Tiptap */}
                        <div className="space-y-2.5 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                              {isEn
                                ? 'Recipients & Signature Blocks (Decree 30/2020)'
                                : 'Nơi nhận & Khối ký tên (Chuẩn NĐ 30/2020)'}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {!specialEntries.some((e) => e.blk.type === 'recipients') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateModel((m) => {
                                      m.body.push({
                                        type: 'recipients',
                                        items: ['Như trên;', 'Lưu: VT.'],
                                      });
                                      return m;
                                    })
                                  }
                                  className="btn-glass h-7 px-2 text-[11px]"
                                >
                                  + {isEn ? 'Recipients' : 'Nơi nhận'}
                                </button>
                              )}
                              {!specialEntries.some((e) => e.blk.type === 'signature') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateModel((m) => {
                                      m.body.push({
                                        type: 'signature',
                                        block: {
                                          quyenHan: '',
                                          chucVu: 'GIÁM ĐỐC',
                                          hoTen: 'Nguyễn Văn A',
                                        },
                                      });
                                      return m;
                                    })
                                  }
                                  className="btn-glass h-7 px-2 text-[11px]"
                                >
                                  + {isEn ? 'Signature' : 'Khối ký tên'}
                                </button>
                              )}
                            </div>
                          </div>

                          {specialEntries.map(({ blk, idx }) => (
                            <div
                              key={`${blk.type}-${idx}`}
                              className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-950/45 p-3"
                            >
                              <div className="mb-2 flex items-center justify-between">
                                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                  {blk.type === 'recipients'
                                    ? isEn
                                      ? 'Recipients (Nơi nhận)'
                                      : 'Nơi nhận'
                                    : isEn
                                    ? 'Signature Block (Khối ký tên)'
                                    : 'Quyền hạn, chức vụ & họ tên người ký'}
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

                              {blk.type === 'recipients' && (
                                <TextArea
                                  rows={2}
                                  maxLength={2000}
                                  value={blk.items.join('\n')}
                                  onChange={(e) => {
                                    const lines = e.target.value.split('\n');
                                    updateModel((m) => {
                                      const target = m.body[idx];
                                      if (target.type === 'recipients') target.items = lines;
                                      return m;
                                    });
                                  }}
                                />
                              )}

                              {blk.type === 'signature' && (
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                  <TextInput
                                    type="text"
                                    maxLength={20}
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
                                  />
                                  <TextInput
                                    type="text"
                                    maxLength={100}
                                    value={blk.block.chucVu}
                                    onChange={(e) =>
                                      updateModel((m) => {
                                        const target = m.body[idx];
                                        if (target.type === 'signature') {
                                          target.block.chucVu = e.target.value;
                                        }
                                        return m;
                                      })
                                    }
                                    placeholder={t.editor.signerTitlePh}
                                  />
                                  <TextInput
                                    type="text"
                                    maxLength={80}
                                    value={blk.block.hoTen}
                                    onChange={(e) =>
                                      updateModel((m) => {
                                        const target = m.body[idx];
                                        if (target.type === 'signature') {
                                          target.block.hoTen = e.target.value;
                                        }
                                        return m;
                                      })
                                    }
                                    placeholder={t.editor.signerNamePh}
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()
                ) : (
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
                        <TextArea
                          rows={blk.type === 'heading' ? 1 : 3}
                          maxLength={blk.type === 'heading' ? 300 : 10000}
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
                          className={blk.type === 'heading' ? 'font-semibold' : ''}
                        />
                      )}

                      {blk.type === 'list' && (
                        <TextArea
                          rows={3}
                          maxLength={5000}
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
                        <TextArea
                          rows={2}
                          maxLength={2000}
                          value={blk.items.join('\n')}
                          onChange={(e) => {
                            const lines = e.target.value.split('\n');
                            updateModel((m) => {
                              const target = m.body[idx];
                              if (target.type === 'recipients') target.items = lines;
                              return m;
                            });
                          }}
                        />
                      )}

                      {blk.type === 'signature' && (
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <TextInput
                            type="text"
                            maxLength={20}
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
                          />
                          <TextInput
                            type="text"
                            maxLength={100}
                            value={blk.block.chucVu}
                            onChange={(e) =>
                              updateModel((m) => {
                                const target = m.body[idx];
                                if (target.type === 'signature') target.block.chucVu = e.target.value;
                                return m;
                              })
                            }
                            placeholder={t.editor.signerTitlePh}
                          />
                          <TextInput
                            type="text"
                            maxLength={80}
                            value={blk.block.hoTen}
                            onChange={(e) =>
                              updateModel((m) => {
                                const target = m.body[idx];
                                if (target.type === 'signature') target.block.hoTen = e.target.value;
                                return m;
                              })
                            }
                            placeholder={t.editor.signerNamePh}
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                )}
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
                        <h2 key={i} className="font-medium mt-3">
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
            <div className="flex overflow-x-auto border-b border-slate-200/80 dark:border-slate-800/80">
              {(
                [
                  { id: 'compliance', label: `${t.editor.tabCompliance} (${violations.length})` },
                  {
                    id: 'spellcheck',
                    label: `${isEn ? 'Spell' : 'Chính tả'} (${localSpellIssueCount})`,
                  },
                  { id: 'ai', label: t.editor.tabAi },
                  { id: 'versions', label: t.editor.tabVersions },
                ] as const
              ).map((tabItem) => (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setRightTab(tabItem.id)}
                  className={`flex-1 px-2 py-3 text-xs font-normal border-b-2 transition-colors whitespace-nowrap ${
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
                  <AppSelect
                    value={activeDoc.profileId}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setDraftDoc({ ...activeDoc, profileId: nextId });
                    }}
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.verified ? t.editor.verifiedLabel : 'Seed'})
                      </option>
                    ))}
                  </AppSelect>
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
                      className="btn-glass-primary h-8 px-3"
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
                              className="text-xs font-normal text-blue-600 dark:text-blue-400 hover:underline"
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

            {rightTab === 'spellcheck' && (
              <VisualSpellcheckPanel
                mode="document"
                text={spellcheckPlainText}
                aiProviders={aiProviders}
                selectedProviderId={selectedProviderId}
                selectedModel={selectedModel}
                isOnline={isOnline}
                onDataChanged={onDataChanged}
                onApplySingleFix={(issue, replacement) => {
                  updateModel((m) => applySpellReplacementToDocModel(m, issue.original, replacement).model);
                }}
                onApplyAllFixes={(issues) => {
                  updateModel((m) => {
                    let current = m;
                    for (const issue of issues) {
                      if (!issue.suggestions[0]) continue;
                      const res = applySpellReplacementToDocModel(
                        current,
                        issue.original,
                        issue.suggestions[0]
                      );
                      if (res.changed) current = res.model;
                    }
                    return current;
                  });
                }}
              />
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

                {/* Sub-tab switcher: Chat with Document vs Quick Tasks & Presets */}
                <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
                  <button
                    type="button"
                    onClick={() => setAiSubTab('chat')}
                    className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-xs font-normal transition-colors ${
                      aiSubTab === 'chat'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <MessageSquareText className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Chat with Doc' : 'Hỏi đáp tài liệu'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiSubTab('tasks')}
                    className={`inline-flex h-7 items-center justify-center gap-1.5 rounded-md text-xs font-normal transition-colors ${
                      aiSubTab === 'tasks'
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Tasks & Presets' : 'Tác vụ & Presets'}</span>
                  </button>
                </div>

                {aiSubTab === 'chat' ? (
                  <DocumentChatPanel
                    key={activeDoc.id}
                    docTitle={activeDoc.title}
                    getDocText={() => docModelToPlainText(activeDoc.model)}
                    aiProviders={aiProviders}
                    selectedProviderId={selectedProviderId}
                    selectedModel={selectedModel}
                    isOnline={isOnline}
                    onAppendText={(text) => {
                      const lines = text
                        .split(/\n{2,}/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (lines.length === 0) return;
                      updateModel((m) => {
                        m.body.push(
                          ...lines.map(
                            (line): Block => ({
                              type: 'paragraph',
                              content: [{ type: 'text', text: line }],
                              style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
                            })
                          )
                        );
                        return m;
                      });
                    }}
                    onDataChanged={onDataChanged}
                  />
                ) : (
                  <>
                <div className="rounded-md bg-slate-100/80 dark:bg-slate-800/70 p-3 text-xs text-slate-600 dark:text-slate-300 space-y-1">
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
                      {
                        id: 'translate-vi-en',
                        label:
                          locale === 'en'
                            ? 'Translate VI → EN (Preserves {{vars}})'
                            : 'Dịch Việt → Anh (giữ {{biến}} · Chrome AI)',
                      },
                      {
                        id: 'translate-en-vi',
                        label:
                          locale === 'en'
                            ? 'Translate EN → VI (Preserves {{vars}})'
                            : 'Dịch Anh → Việt (giữ {{biến}} · Chrome AI)',
                      },
                    ] as const
                  ).map((taskItem) => (
                    <button
                      key={taskItem.id}
                      type="button"
                      disabled={aiBusy !== null}
                      onClick={() => runAiTask(taskItem.id)}
                      className="flex items-center justify-between rounded-md border border-slate-200 dark:border-slate-700 bg-white/50 dark:bg-slate-950/40 px-3 py-2 text-xs font-normal text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors"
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
                        className="btn-glass-primary h-8 px-3"
                      >
                        {t.editor.approveApply}
                      </button>
                    </div>
                  </div>
                )}

                {/* Custom Prompt & Reusable Presets Workbench */}
                <div className="pt-2 border-t border-slate-200/80 dark:border-white/[0.08]">
                  <AiPromptPanel
                    scope="editor"
                    aiProviders={aiProviders}
                    defaultProviderId={selectedProviderId}
                    defaultModel={selectedModel}
                    isOnline={isOnline}
                    onDataChanged={onDataChanged}
                    compact
                    title="Prompt tùy chỉnh & Presets"
                    subtitle="Nhập yêu cầu tự do hoặc chọn Preset để biên tập trực tiếp văn bản đang mở."
                    quickPrompts={[
                      {
                        label: 'Chuẩn hóa NĐ 30',
                        prompt:
                          'Biên tập lại toàn bộ nội dung văn bản theo đúng văn phong hành chính công vụ Việt Nam (Nghị định 30/2020/NĐ-CP), rõ ý, trang trọng.',
                        outputFormat: 'text',
                      },
                      {
                        label: 'Tóm tắt văn bản',
                        prompt:
                          'Tóm tắt nội dung chính, căn cứ và yêu cầu thực hiện của văn bản sau thành các gạch đầu dòng ngắn gọn.',
                        outputFormat: 'markdown',
                      },
                      {
                        label: 'Soạn tiếp phần kết',
                        prompt:
                          'Đề xuất đoạn kết luận, tổ chức thực hiện và nơi nhận phù hợp với nội dung văn bản hiện tại.',
                        outputFormat: 'text',
                      },
                    ]}
                    getPayload={() => ({
                      text: activeDoc ? docModelToPlainText(activeDoc.model) : '',
                      inputSummary: activeDoc?.title || 'Document Editor',
                    })}
                    onAppendResult={(res) => {
                      const lines = res.outputText
                        .split(/\n{2,}/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (lines.length === 0) return;
                      updateModel((m) => {
                        m.body.push(
                          ...lines.map(
                            (line): Block => ({
                              type: 'paragraph',
                              content: [{ type: 'text', text: line }],
                              style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
                            })
                          )
                        );
                        return m;
                      });
                    }}
                    appendLabel="Chèn vào văn bản"
                    onApplyResult={(res) => {
                      const lines = res.outputText
                        .split(/\n{2,}/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (lines.length === 0) return;
                      updateModel((m) => {
                        m.body = lines.map(
                          (line): Block => ({
                            type: 'paragraph',
                            content: [{ type: 'text', text: line }],
                            style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
                          })
                        );
                        return m;
                      });
                    }}
                    applyLabel="Thay nội dung"
                  />
                </div>
                  </>
                )}
              </div>
            )}

            {rightTab === 'versions' && (
              <div className="p-4 space-y-3 max-h-[540px] overflow-y-auto">
                {/* Manual Snapshot Form */}
                <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/40 p-2.5 space-y-2">
                  <p className="text-[11px] font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                    <BookmarkPlus className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isEn ? 'Create named snapshot' : 'Chụp mốc phiên bản thủ công'}</span>
                  </p>
                  <div className="flex items-center gap-1.5">
                    <TextInput
                      value={snapshotNote}
                      onChange={(e) => setSnapshotNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveManualSnapshot();
                        }
                      }}
                      maxLength={80}
                      placeholder={
                        isEn
                          ? 'e.g. Before legal review...'
                          : 'VD: Bản gửi lãnh đạo duyệt...'
                      }
                      containerClassName="flex-1 min-w-0"
                    />
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleSaveManualSnapshot}
                      className="btn-glass-primary h-8 px-2.5 shrink-0 disabled:opacity-50"
                    >
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Save' : 'Lưu mốc'}</span>
                    </button>
                  </div>
                </div>

                {(activeDoc.versions || []).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                    {t.editor.noVersions}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(activeDoc.versions || []).map((v) => (
                      <div
                        key={`${v.version}-${v.savedAt}`}
                        className="flex flex-col gap-2 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/50 dark:bg-slate-950/40 p-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            {t.dashboard.version} {v.version} · {v.note}
                          </p>
                          <p className="mt-0.5 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                            {new Date(v.savedAt).toLocaleString(dateLocale)}
                          </p>
                        </div>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDiffVersion(v)}
                            className="btn-glass h-7 px-2.5 shrink-0"
                          >
                            <FileDiff className="h-3 w-3" />
                            <span>{isEn ? 'Compare' : 'So sánh'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSafeRestoreVersion(v)}
                            className="btn-glass h-7 px-2.5 shrink-0 disabled:opacity-50"
                          >
                            <History className="h-3 w-3" />
                            <span>{t.common.restore}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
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
              className="rounded-md border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-normal text-slate-700 dark:text-slate-200"
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              onClick={handleApplyPendingFixes}
              className="btn-glass-primary h-8 px-3"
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

      {/* Version Line-by-Line Diff Modal */}
      <Modal
        open={diffVersion !== null}
        onClose={() => setDiffVersion(null)}
        title={
          diffVersion
            ? isEn
              ? `Compare Version ${diffVersion.version} vs Current`
              : `So sánh Phiên bản ${diffVersion.version} với bản hiện tại`
            : ''
        }
        subtitle={
          diffVersion
            ? `${diffVersion.note} · ${new Date(diffVersion.savedAt).toLocaleString(dateLocale)}`
            : undefined
        }
        maxWidthClass="max-w-3xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDiffVersion(null)}
              className="btn-glass h-8 px-3"
            >
              {t.common.close}
            </button>
            {diffVersion && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSafeRestoreVersion(diffVersion)}
                className="btn-glass-primary h-8 px-3 disabled:opacity-50"
              >
                <History className="h-3.5 w-3.5" />
                <span>
                  {isEn
                    ? `Restore Version ${diffVersion.version}`
                    : `Khôi phục Phiên bản ${diffVersion.version}`}
                </span>
              </button>
            )}
          </>
        }
      >
        {diffVersion &&
          (() => {
            const diff = computeLineDiff(
              docModelToPlainText(diffVersion.model),
              docModelToPlainText(activeDoc.model)
            );
            return (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2 font-mono-tabular">
                    <span className="rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                      +{diff.addedCount} {isEn ? 'added' : 'dòng mới ở bản hiện tại'}
                    </span>
                    <span className="rounded-md bg-red-500/10 border border-red-500/20 px-2 py-0.5 text-red-700 dark:text-red-300">
                      -{diff.removedCount} {isEn ? 'removed' : 'dòng có ở bản cũ'}
                    </span>
                  </div>
                  <span className="text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'Auto-snapshots current draft before restoring.'
                      : 'Tự động lưu bản dự phòng trước khi khôi phục.'}
                  </span>
                </div>

                {diff.addedCount === 0 && diff.removedCount === 0 ? (
                  <div className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/40 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isEn
                      ? 'No text differences between this snapshot and the current document.'
                      : 'Nội dung văn bản giữa phiên bản này và bản hiện tại hoàn toàn giống nhau.'}
                  </div>
                ) : (
                  <div className="max-h-[420px] overflow-y-auto rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/80 dark:bg-slate-950/70 font-mono-tabular text-[11px] leading-relaxed">
                    {diff.items.map((line, idx) => (
                      <div
                        key={idx}
                        className={`flex items-start gap-2 px-2.5 py-0.5 border-b border-slate-100/70 dark:border-white/[0.03] last:border-b-0 ${
                          line.type === 'add'
                            ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                            : line.type === 'remove'
                            ? 'bg-red-500/10 text-red-900 dark:text-red-200'
                            : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        <span className="w-7 shrink-0 select-none text-right text-[10px] opacity-60">
                          {line.oldLine ?? ''}
                        </span>
                        <span className="w-7 shrink-0 select-none text-right text-[10px] opacity-60">
                          {line.newLine ?? ''}
                        </span>
                        <span className="w-3 shrink-0 select-none font-medium">
                          {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                        </span>
                        <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                          {line.text || ' '}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {diff.truncated && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {isEn
                      ? 'Showing first 300 lines for instant comparison.'
                      : 'Hiển thị 300 dòng đầu tiên để đảm bảo tốc độ so sánh tức thì.'}
                  </p>
                )}
              </div>
            );
          })()}
      </Modal>

      {/* Decree 30/2020 JSON Template Manager Modal (IndexedDB) */}
      {jsonTemplateModalOpen && (
        <VnJsonTemplateManagerModal
          open={jsonTemplateModalOpen}
          initialTab={jsonTemplateInitialTab}
          onClose={() => setJsonTemplateModalOpen(false)}
          currentTitle={activeDoc.title}
          currentProfileId={activeDoc.profileId}
          currentModel={activeDoc.model}
          onApplyTemplate={handleApplyJsonTemplate}
        />
      )}

      {biddingInsertOpen && (
        <EditorBiddingInsertModal
          open={biddingInsertOpen}
          onOpenChange={setBiddingInsertOpen}
          onApply={handleApplyBiddingInsert}
        />
      )}

      {/* Floating Glass Action Menu for Quick AI Assistance */}
      <EditorFloatingAiMenu
        docPlainText={docModelToPlainText(activeDoc.model)}
        docTitle={activeDoc.title}
        isOnline={isOnline}
        aiProviders={aiProviders}
        selectedProviderId={selectedProviderId}
        selectedModel={selectedModel}
        errorCount={errorCount}
        warnCount={warnCount}
        hasAutoFixable={violations.some((v) => v.autoFixable)}
        onRunBuiltInAiTask={runAiTask}
        onAutoFixStyle={() => handlePreviewAutoFix()}
        onInsertTextToBody={handleInsertAiTextToBody}
        onOpenAiTab={() => setRightTab('ai')}
        onOpenJsonTemplates={() => {
          setJsonTemplateInitialTab('browse');
          setJsonTemplateModalOpen(true);
        }}
        onDataChanged={onDataChanged}
      />
    </div>
  );
}
