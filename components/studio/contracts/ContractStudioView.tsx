'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import DOMPurify from 'dompurify';
import {
  AlertCircle,
  AlertTriangle,
  AlignLeft,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Banknote,
  BookOpen,
  Building2,
  Calendar,
  CheckCircle2,
  Cloud,
  CloudOff,
  Columns3,
  Download,
  Edit3,
  FileArchive,
  FileDiff,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  HardDrive,
  Languages,
  ListChecks,
  Loader2,
  Maximize2,
  Minimize2,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Scale,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { toast } from 'sonner';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { useFirebaseAuth } from '@/components/auth/FirebaseAuthProvider';
import { BasePage, BentoCard, CompactButton, PageHeader } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';
import { ConfirmModal, Modal } from '@/components/ui/Overlays';
import { getKvValue, saveJob, saveLibraryFile, setKvValue } from '@/lib/cache/offline-db';
import { CONTRACT_OPEN_CASE_KV_KEY } from '@/lib/bidding/bidding-store';
import {
  addDaysToIsoDate,
  computeContractSettlementSummary,
  computeContractTotals,
  formatContractMoney,
  formatLegalCitationDisplayLine,
  formatLegalCitationsTextarea,
  getEmptyDateFullByFormat,
  normalizeLegalCitationLine,
  parseContractDateParts,
  parseContractNumberInput,
  parseLegalCitationsText,
  serializeContractDateParts,
  splitIsoDate,
  type CatalogItem,
  type ClauseBlock,
  type ContractCase,
  type ContractDateFormat,
  type ContractPack,
  type LegalCitation,
  type PartyProfile,
} from '@/shared/contracts/schema';
import {
  CONTRACT_INDUSTRY_META,
  SYSTEM_CLAUSE_BLOCKS,
  SYSTEM_CONTRACT_PACKS,
  createDemoContractCaseForPack,
  getClausesForPreset,
} from '@/shared/contracts/presets';
import {
  buildContractDocumentPreviewHtml,
  checkContractCompleteness,
} from '@/shared/contracts/docx-bundle-engine';
import {
  deleteContractCase,
  deleteContractCatalogItem,
  deleteContractParty,
  deleteCustomContractPack,
  importCatalogFromDelimitedText,
  listAllContractPacks,
  listContractCases,
  listContractCatalog,
  listContractClauses,
  listContractParties,
  resetContractDemoData,
  saveContractCase,
  saveContractCatalogItem,
  saveContractParty,
  saveCustomContractPack,
  syncContractWorkspaceWithCloud,
} from '@/lib/contracts/contract-store';
import { readContractPrefs, writeContractPrefs } from '@/lib/storage/contract-prefs';
import {
  readAppFormatSettings,
  writeAppFormatSettings,
} from '@/lib/storage/app-format-settings';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { exportContractDocToPdfAndStageHandoff } from '@/lib/contracts/pdf-handoff';
import { PartyDirectoryModal } from '@/components/studio/contracts/PartyDirectoryModal';
import { CatalogManagerModal } from '@/components/studio/contracts/CatalogManagerModal';
import { ContractLibraryModal } from '@/components/studio/contracts/ContractLibraryModal';
import { ContractAiClauseModal } from '@/components/studio/contracts/ContractAiClauseModal';
import {
  ContractSmartExtractModal,
  mapExtractedItemsToLineItems,
} from '@/components/studio/contracts/ContractSmartExtractModal';
import { ContractDiffAndShareModal } from '@/components/studio/contracts/ContractDiffAndShareModal';
import { ContractFormatSettingsModal } from '@/components/studio/contracts/ContractFormatSettingsModal';
import { ContractSettlementModal } from '@/components/studio/contracts/ContractSettlementModal';
import {
  exportContractItemsToXlsx,
  parseContractItemsFromFile,
} from '@/shared/contracts/items-excel';
import { chromeTranslateRecord } from '@/lib/ai/chrome-ai-service';

const TemplateWordTiptapEditor = dynamic(
  () =>
    import('@/components/studio/templates/TemplateWordTiptapEditor').then(
      (m) => m.TemplateWordTiptapEditor
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
        <span>Đang tải trình soạn thảo Tiptap...</span>
      </div>
    ),
  }
);

type WizardStepId = 'info' | 'parties' | 'citations' | 'items' | 'clauses';

function triggerBrowserDownload(bytes: Uint8Array, filename: string, mime: string) {
  const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function ContractDateField({
  label,
  value,
  dateFormat,
  onChange,
  onClear,
  isEn,
}: {
  label: string;
  value: string;
  dateFormat: ContractDateFormat;
  onChange: (nextVal: string) => void;
  onClear: () => void;
  isEn: boolean;
}) {
  const parsedFromValue = useMemo(
    () => parseContractDateParts(value, dateFormat),
    [value, dateFormat]
  );

  // Local draft lets users type partial digits smoothly (e.g. "5" before "05", or leave day blank)
  const [draft, setDraft] = useState(parsedFromValue);
  const lastExternalRef = useRef(value);

  useEffect(() => {
    if (value !== lastExternalRef.current) {
      lastExternalRef.current = value;
      setDraft(parsedFromValue);
    }
  }, [value, parsedFromValue]);

  const dayRef = useRef<HTMLInputElement | null>(null);
  const monthRef = useRef<HTMLInputElement | null>(null);
  const yearRef = useRef<HTMLInputElement | null>(null);
  const nativePickerRef = useRef<HTMLInputElement | null>(null);

  const commitParts = (next: { day: string; month: string; year: string }) => {
    setDraft(next);
    const serialized = serializeContractDateParts(next);
    lastExternalRef.current = serialized;
    onChange(serialized);
  };

  const display = splitIsoDate(value, dateFormat);
  const emptyPreview = getEmptyDateFullByFormat(dateFormat);
  const sep = dateFormat === 'yyyy-mm-dd' ? '-' : '/';

  const order: Array<'day' | 'month' | 'year'> =
    dateFormat === 'yyyy-mm-dd'
      ? ['year', 'month', 'day']
      : dateFormat === 'mm/dd/yyyy'
      ? ['month', 'day', 'year']
      : ['day', 'month', 'year'];

  const refMap = { day: dayRef, month: monthRef, year: yearRef };

  const handlePartChange = (part: 'day' | 'month' | 'year', rawInput: string) => {
    const maxLen = part === 'year' ? 4 : 2;
    const digits = rawInput.replace(/[^\d]/g, '').slice(0, maxLen);
    const next = { ...draft, [part]: digits };
    commitParts(next);

    if (digits.length === maxLen) {
      const idx = order.indexOf(part);
      const nextPart = order[idx + 1];
      if (nextPart) {
        refMap[nextPart].current?.focus();
        refMap[nextPart].current?.select();
      }
    }
  };

  const handlePartBlur = (part: 'day' | 'month' | 'year') => {
    const current = draft[part];
    if (!current) return;
    if ((part === 'day' || part === 'month') && current.length === 1) {
      const padded = current.padStart(2, '0');
      commitParts({ ...draft, [part]: padded });
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').trim();
    if (!text) return;
    if (text.includes('/') || text.includes('-') || /^\d{4}$/.test(text)) {
      e.preventDefault();
      const p = parseContractDateParts(text, dateFormat);
      commitParts(p);
    }
  };

  const nativePickerValue =
    parsedFromValue.day && parsedFromValue.month && parsedFromValue.year.length === 4
      ? `${parsedFromValue.year}-${parsedFromValue.month}-${parsedFromValue.day}`
      : '';

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
          {label}
        </label>
        {value ? (
          <button
            type="button"
            onClick={() => {
              setDraft({ day: '', month: '', year: '' });
              lastExternalRef.current = '';
              onClear();
            }}
            className="inline-flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-red-500 dark:hover:text-red-400 transition-colors shrink-0"
            title={isEn ? `Clear date (${emptyPreview})` : `Để trống (${emptyPreview})`}
          >
            <X className="h-3 w-3" />
            <span>{isEn ? 'Clear' : 'Để trống'}</span>
          </button>
        ) : (
          <span className="font-mono-tabular text-[10px] text-amber-600 dark:text-amber-400 shrink-0">
            {emptyPreview}
          </span>
        )}
      </div>

      <div className="relative flex items-center h-8 rounded-md border border-slate-200/90 dark:border-white/10 bg-white/80 dark:bg-slate-900/60 px-2 focus-within:border-blue-500 transition-colors">
        <div className="flex items-center flex-1 min-w-0">
          {order.map((part, idx) => {
            const isYear = part === 'year';
            const partLabel =
              part === 'day'
                ? isEn
                  ? 'Day'
                  : 'Ngày'
                : part === 'month'
                ? isEn
                  ? 'Month'
                  : 'Tháng'
                : isEn
                ? 'Year'
                : 'Năm';
            return (
              <React.Fragment key={part}>
                {idx > 0 && (
                  <span className="text-xs text-slate-400 select-none px-0.5">{sep}</span>
                )}
                <input
                  ref={refMap[part]}
                  type="text"
                  inputMode="numeric"
                  maxLength={isYear ? 4 : 2}
                  value={draft[part]}
                  placeholder="..."
                  aria-label={`${label} — ${partLabel}`}
                  onChange={(e) => handlePartChange(part, e.target.value)}
                  onBlur={() => handlePartBlur(part)}
                  onPaste={handlePaste}
                  className={`${
                    isYear ? 'w-11' : 'w-7'
                  } h-6 bg-transparent text-center font-mono-tabular text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-blue-500/10 rounded`}
                />
              </React.Fragment>
            );
          })}
        </div>

        <input
          ref={nativePickerRef}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          value={nativePickerValue}
          onChange={(e) => {
            if (!e.target.value) return;
            const picked = parseContractDateParts(e.target.value, 'yyyy-mm-dd');
            commitParts(picked);
          }}
          className="sr-only pointer-events-none"
        />
        <button
          type="button"
          onClick={() => {
            const el = nativePickerRef.current;
            if (!el) return;
            if (typeof el.showPicker === 'function') {
              try {
                el.showPicker();
                return;
              } catch {
                // fallback below
              }
            }
            el.click();
          }}
          className="p-1 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 transition-colors shrink-0"
          title={isEn ? 'Pick from calendar' : 'Chọn nhanh từ lịch'}
        >
          <Calendar className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
        {isEn ? 'Display:' : 'Hiển thị:'}{' '}
        <span className="font-mono-tabular text-slate-700 dark:text-slate-200">
          {display.full}
        </span>{' '}
        <span className="text-slate-400">
          (ngày {display.day} tháng {display.month} năm {display.year})
        </span>
      </div>
    </div>
  );
}

function ContractMoneyInput({
  value,
  currencyMeta,
  allowDecimals,
  onCommit,
  className,
}: {
  value: number;
  currencyMeta: ContractCase['meta'];
  allowDecimals: boolean;
  onCommit: (num: number) => void;
  className?: string;
}) {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState(() => formatContractMoney(value, currencyMeta));

  const displayVal = focused ? rawText : formatContractMoney(value, currencyMeta);

  return (
    <input
      type="text"
      inputMode="decimal"
      value={displayVal}
      maxLength={24}
      onFocus={() => {
        setFocused(true);
        setRawText(value === 0 ? '' : allowDecimals ? String(value) : formatContractMoney(value, currencyMeta));
      }}
      onChange={(e) => {
        const nextStr = e.target.value;
        setRawText(nextStr);
        onCommit(parseContractNumberInput(nextStr, allowDecimals, currencyMeta.numberFormat));
      }}
      onBlur={() => {
        setFocused(false);
        setRawText(formatContractMoney(value, currencyMeta));
      }}
      className={className}
    />
  );
}

export function ContractStudioView({
  aiProviders = [],
  selectedProviderId,
  selectedModel,
  isOnline = true,
  onNavigate,
  onDataChanged,
}: {
  aiProviders?: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline?: boolean;
  onNavigate?: (view: string, opts?: { docId?: string; subTab?: string }) => void;
  onDataChanged?: () => Promise<void>;
}) {
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const { user, getIdToken } = useFirebaseAuth();

  const [loading, setLoading] = useState(true);
  const [packs, setPacks] = useState<ContractPack[]>(SYSTEM_CONTRACT_PACKS);
  const [parties, setParties] = useState<PartyProfile[]>([]);
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [allClauses, setAllClauses] = useState<ClauseBlock[]>(SYSTEM_CLAUSE_BLOCKS);
  const [cases, setCases] = useState<ContractCase[]>([]);
  const [activeCaseId, setActiveCaseId] = useState<string>('');

  const [activeStep, setActiveStep] = useState<WizardStepId>('info');
  const [previewDocCode, setPreviewDocCode] = useState<string>('hop-dong');
  const [previewFullscreen, setPreviewFullscreen] = useState(false);
  const [previewZoom, setPreviewZoom] = useState<number>(100);
  const [citationsEditorMode, setCitationsEditorMode] = useState<'textarea' | 'list'>('textarea');
  const [citationsDraft, setCitationsDraft] = useState<{ caseId: string; text: string } | null>(null);
  const [newCitationText, setNewCitationText] = useState('');

  // Modals
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [partyModalOpen, setPartyModalOpen] = useState(false);
  const [catalogModalOpen, setCatalogModalOpen] = useState(false);
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [smartExtractOpen, setSmartExtractOpen] = useState(false);
  const [diffShareOpen, setDiffShareOpen] = useState(false);
  const [formatSettingsOpen, setFormatSettingsOpen] = useState(false);
  const [settlementOpen, setSettlementOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [deleteCaseConfirmOpen, setDeleteCaseConfirmOpen] = useState(false);
  const [tiptapOverrideOpen, setTiptapOverrideOpen] = useState(false);
  const [tiptapDraftHtml, setTiptapDraftHtml] = useState('');

  // Statuses
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('saved');
  const [syncingCloud, setSyncingCloud] = useState(false);
  const [translatingDossier, setTranslatingDossier] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(() => readContractPrefs().lastSyncedAt);
  const [exportingMode, setExportingMode] = useState<'single' | 'zip' | 'pdf' | null>(null);

  const saveTimerRef = useRef<number | null>(null);
  const itemsExcelInputRef = useRef<HTMLInputElement | null>(null);

  // Initial load from IndexedDB (offline-first)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [loadedPacks, loadedParties, loadedCatalog, loadedClauses, loadedCases] =
          await Promise.all([
            listAllContractPacks(),
            listContractParties(),
            listContractCatalog(),
            listContractClauses(),
            listContractCases(),
          ]);
        if (!active) return;
        setPacks(loadedPacks);
        setParties(loadedParties);
        setCatalog(loadedCatalog);
        setAllClauses(loadedClauses);

        const stagedCaseId = await getKvValue<string | null>(CONTRACT_OPEN_CASE_KV_KEY, null);
        if (stagedCaseId) {
          await setKvValue(CONTRACT_OPEN_CASE_KV_KEY, null);
        }

        if (loadedCases.length > 0) {
          setCases(loadedCases);
          const matchedStaged = stagedCaseId
            ? loadedCases.find((c) => c.id === stagedCaseId)
            : undefined;
          setActiveCaseId(matchedStaged ? matchedStaged.id : loadedCases[0].id);
        } else {
          const sysFmt = readAppFormatSettings();
          const demo = createDemoContractCaseForPack(
            loadedPacks[0] || SYSTEM_CONTRACT_PACKS[0],
            loadedParties.find((p) => p.isDefaultSelf),
            loadedParties.find((p) => !p.isDefaultSelf),
            {
              dateFormat: sysFmt.dateFormat,
              numberFormat: sysFmt.numberFormat,
              currencyCode: sysFmt.currencyCode,
              currencyUnitLabel: sysFmt.currencyUnitLabel,
              currencyShortSymbol: sysFmt.currencyShortSymbol,
              currencyWordUnit: sysFmt.currencyWordUnit,
            }
          );
          const nextCases = await saveContractCase(demo);
          if (!active) return;
          setCases(nextCases);
          setActiveCaseId(demo.id);
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const activeCase = useMemo(
    () => cases.find((c) => c.id === activeCaseId) || cases[0] || null,
    [cases, activeCaseId]
  );

  const activePack = useMemo(
    () => packs.find((p) => p.id === activeCase?.packId) || packs[0] || SYSTEM_CONTRACT_PACKS[0],
    [packs, activeCase]
  );

  const effectivePreviewDocCode = useMemo(() => {
    if (activePack.documents.some((d) => d.code === previewDocCode)) {
      return previewDocCode;
    }
    return (
      activePack.documents.find((d) => d.archetype === 'contract')?.code ||
      activePack.documents[0]?.code ||
      'hop-dong'
    );
  }, [activePack, previewDocCode]);

  const activePreviewDoc = useMemo(() => {
    const found = activePack.documents.find((d) => d.code === effectivePreviewDocCode);
    return found || activePack.documents[0];
  }, [activePack, effectivePreviewDocCode]);

  const updateActiveCase = useCallback((updater: (prev: ContractCase) => ContractCase) => {
    setSaveState('saving');
    setCases((prevList) => {
      const targetId = activeCaseId || prevList[0]?.id;
      const nextList = prevList.map((c) => {
        if (c.id !== targetId) return c;
        const updated = { ...updater(c), updatedAt: new Date().toISOString() };
        if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = window.setTimeout(() => {
          saveContractCase(updated)
            .then(() => setSaveState('saved'))
            .catch(() => setSaveState('idle'));
        }, 450);
        return updated;
      });
      return nextList;
    });
  }, [activeCaseId]);

  const totals = useMemo(
    () => (activeCase ? computeContractTotals(activeCase) : null),
    [activeCase]
  );

  const completenessWarnings = useMemo(
    () => (activeCase ? checkContractCompleteness(activeCase) : []),
    [activeCase]
  );

  const previewHtmlSafe = useMemo(() => {
    if (!activeCase || !activePreviewDoc) return '';
    const rawHtml = buildContractDocumentPreviewHtml(activePreviewDoc, activeCase);
    return DOMPurify.sanitize(rawHtml);
  }, [activeCase, activePreviewDoc]);

  const formattedCitationsFromCase = useMemo(() => {
    if (!activeCase) return '';
    return activeCase.citations
      .filter((cit) => cit.enabledByDefault)
      .map((cit) => formatLegalCitationDisplayLine(cit.text))
      .filter(Boolean)
      .join('\n');
  }, [activeCase]);

  const citationsTextareaValue =
    activeCase && citationsDraft?.caseId === activeCase.id
      ? citationsDraft.text
      : formattedCitationsFromCase;

  const applyCitationsTextareaValue = useCallback(
    (rawText: string, snapToCanonical = false) => {
      if (!activeCase) return;
      const parsedLines = parseLegalCitationsText(rawText);
      setCitationsDraft(snapToCanonical ? null : { caseId: activeCase.id, text: rawText });
      updateActiveCase((prev) => {
        const existingEnabled = prev.citations.filter((c) => c.enabledByDefault);
        const existingDisabled = prev.citations.filter((c) => !c.enabledByDefault);
        const nextEnabled: LegalCitation[] = parsedLines.map((lineText, idx) => {
          const matched = existingEnabled[idx];
          return matched
            ? { ...matched, text: lineText, enabledByDefault: true }
            : {
                id: `cit-line-${Date.now()}-${idx}`,
                group: 'du-an',
                industry: activePack.industry,
                text: lineText,
                enabledByDefault: true,
              };
        });
        return {
          ...prev,
          citations: [...nextEnabled, ...existingDisabled],
        };
      });
    },
    [activeCase, activePack.industry, updateActiveCase]
  );

  const handleCitationsTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || !activeCase) return;
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const currentVal = citationsTextareaValue;
    const before = currentVal.slice(0, start);
    const after = currentVal.slice(end);
    const formattedBefore = formatLegalCitationsTextarea(before);
    const nextText = formattedBefore ? `${formattedBefore}\n${after}` : after;
    const nextCursor = formattedBefore ? formattedBefore.length + 1 : 0;
    e.preventDefault();
    applyCitationsTextareaValue(nextText, false);
    window.requestAnimationFrame(() => {
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleCitationsTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    if (!activeCase) return;
    const pasted = e.clipboardData.getData('text');
    if (!pasted || !/[\r\n]/.test(pasted)) return;
    const el = e.currentTarget;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const combined =
      citationsTextareaValue.slice(0, start) + pasted + citationsTextareaValue.slice(end);
    const formatted = formatLegalCitationsTextarea(combined);
    e.preventDefault();
    applyCitationsTextareaValue(formatted, true);
  };

  useEffect(() => {
    if (!previewFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !tiptapOverrideOpen) {
        setPreviewFullscreen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewFullscreen, tiptapOverrideOpen]);

  const handleCreateCaseFromPack = async (pack: ContractPack) => {
    const selfParty = parties.find((p) => p.isDefaultSelf) || parties[0];
    const clientParty = parties.find((p) => p.id !== selfParty?.id) || parties[1];
    const sysFmt = readAppFormatSettings();
    const nextCase = createDemoContractCaseForPack(pack, selfParty, clientParty, {
      dateFormat: sysFmt.dateFormat,
      numberFormat: sysFmt.numberFormat,
      currencyCode: sysFmt.currencyCode,
      currencyUnitLabel: sysFmt.currencyUnitLabel,
      currencyShortSymbol: sysFmt.currencyShortSymbol,
      currencyWordUnit: sysFmt.currencyWordUnit,
    });
    const updatedCases = await saveContractCase(nextCase);
    setCases(updatedCases);
    setActiveCaseId(nextCase.id);
    writeContractPrefs({ defaultPackId: pack.id });
    setActiveStep('info');
    toast.success(
      isEn ? `Created dossier from "${pack.name}"` : `Đã tạo hồ sơ mới từ bộ "${pack.name}"`
    );
  };

  const handleLoadDemoIntoCurrent = () => {
    if (!activeCase) return;
    const demo = createDemoContractCaseForPack(activePack, undefined, undefined, {
      dateFormat: activeCase.meta.dateFormat,
      numberFormat: activeCase.meta.numberFormat,
      currencyCode: activeCase.meta.currencyCode,
      currencyUnitLabel: activeCase.meta.currencyUnitLabel,
      currencyShortSymbol: activeCase.meta.currencyShortSymbol,
      currencyWordUnit: activeCase.meta.currencyWordUnit,
    });
    setCitationsDraft(null);
    updateActiveCase((prev) => ({
      ...demo,
      id: prev.id,
      createdAt: prev.createdAt,
    }));
    toast.success(isEn ? 'Loaded clean demo dataset.' : 'Đã nạp bộ dữ liệu Demo chuẩn (100% giả lập).');
  };

  const handleCloudSync = async () => {
    setSyncingCloud(true);
    try {
      const res = await syncContractWorkspaceWithCloud(getIdToken);
      if (res.ok) {
        const [rePacks, reParties, reCatalog, reCases] = await Promise.all([
          listAllContractPacks(),
          listContractParties(),
          listContractCatalog(),
          listContractCases(),
        ]);
        setPacks(rePacks);
        setParties(reParties);
        setCatalog(reCatalog);
        setCases(reCases);
        setLastSyncedAt(res.syncedAt || new Date().toISOString());
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } finally {
      setSyncingCloud(false);
    }
  };

  const handleExportSingle = async () => {
    if (!activeCase || !activePreviewDoc) return;
    setExportingMode('single');
    try {
      const { generateSingleContractDoc } = await import('@/shared/contracts/docx-bundle-engine');
      const out = await generateSingleContractDoc(activePreviewDoc, activeCase);
      triggerBrowserDownload(
        out.bytes,
        out.filename,
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      );

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Contract Studio',
        name: out.filename,
        mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        size: out.bytes.byteLength,
        format: 'docx',
        blob: new Blob([out.bytes as unknown as BlobPart], {
          type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        }),
      });
      await saveJob({
        id: `job-contract-${Date.now()}`,
        opId: 'contract.export-single',
        label: `Xuất văn bản hợp đồng (${activePreviewDoc.shortLabel})`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: activeCase.meta.contractNumber,
        outputSummary: out.filename,
        artifactFileId: savedFile.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged?.();

      if (out.remainingPlaceholders.length > 0) {
        toast.warning(
          `Đã xuất ${out.filename} (còn ${out.remainingPlaceholders.length} biến chưa điền).`
        );
      } else {
        toast.success(`Đã xuất thành công ${out.filename}`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi khi xuất file Word.');
    } finally {
      setExportingMode(null);
    }
  };

  const handleExportBundleZip = async () => {
    if (!activeCase) return;
    setExportingMode('zip');
    try {
      const { generateContractBundleZip } = await import('@/shared/contracts/docx-bundle-engine');
      const bundle = await generateContractBundleZip(activePack, activeCase);
      triggerBrowserDownload(bundle.zipBytes, bundle.zipFilename, 'application/zip');

      updateActiveCase((prev) => ({ ...prev, status: 'exported' }));

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Contract Studio',
        name: bundle.zipFilename,
        mime: 'application/zip',
        size: bundle.zipBytes.byteLength,
        format: 'zip',
        blob: new Blob([bundle.zipBytes as unknown as BlobPart], { type: 'application/zip' }),
      });
      await saveJob({
        id: `job-contract-zip-${Date.now()}`,
        opId: 'contract.export-bundle',
        label: `Xuất trọn bộ ${bundle.documents.length} văn bản hợp đồng (.zip)`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${activeCase.meta.contractNumber} — ${activePack.name}`,
        outputSummary: bundle.zipFilename,
        artifactFileId: savedFile.id,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      await onDataChanged?.();

      toast.success(
        isEn
          ? `Exported ${bundle.documents.length} Word files in ${bundle.zipFilename}`
          : `Đã xuất trọn bộ ${bundle.documents.length} văn bản vào tệp ${bundle.zipFilename}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi khi xuất bộ hợp đồng .zip');
    } finally {
      setExportingMode(null);
    }
  };

  const handleAddLineItem = (fromCatalog?: CatalogItem) => {
    updateActiveCase((prev) => {
      const nextStt = prev.items.length + 1;
      return {
        ...prev,
        items: [
          ...prev.items,
          {
            id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            stt: nextStt,
            name: fromCatalog?.name || '',
            spec: fromCatalog?.spec || '',
            unit: fromCatalog?.unit || 'Bộ',
            quantity: 1,
            unitPrice: fromCatalog?.defaultPrice || 0,
          },
        ],
      };
    });
    if (fromCatalog) {
      toast.success(`Đã thêm "${fromCatalog.name}" vào bảng hạng mục.`);
    }
  };

  const handleMoveClause = (index: number, delta: -1 | 1) => {
    updateActiveCase((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.customClauses.length) return prev;
      const arr = [...prev.customClauses];
      const [moved] = arr.splice(index, 1);
      arr.splice(target, 0, moved);
      return {
        ...prev,
        customClauses: arr.map((c, idx) => ({ ...c, order: idx + 1 })),
      };
    });
  };

  const handleImportItemsExcel = async (file: File | null) => {
    if (!file) return;
    try {
      const parsed = await parseContractItemsFromFile(file);
      updateActiveCase((prev) => {
        const merged = [...prev.items.filter((x) => x.name.trim()), ...parsed].map((it, idx) => ({
          ...it,
          stt: idx + 1,
        }));
        return { ...prev, items: merged };
      });
      toast.success(
        isEn
          ? `Imported ${parsed.length} items from ${file.name}`
          : `Đã nhập ${parsed.length} hạng mục từ tệp ${file.name}`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không đọc được bảng hàng hóa từ tệp Excel/CSV.');
    }
  };

  const handleExportItemsExcel = async () => {
    if (!activeCase) return;
    try {
      const { blob, filename } = await exportContractItemsToXlsx(
        activeCase.items,
        activeCase.meta.contractNumber
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 2500);
      toast.success(isEn ? `Exported ${filename}` : `Đã xuất bảng hàng hóa ${filename}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Lỗi khi xuất bảng Excel.');
    }
  };

  const handleCreateAddendum = async () => {
    if (!activeCase) return;
    const nowIso = new Date().toISOString();
    const todayIso = nowIso.slice(0, 10);
    const baseNum = activeCase.meta.contractNumber || 'HD';
    const existingPlCount = cases.filter((c) => c.meta.contractNumber.includes(`PL`) && c.meta.contractNumber.includes(baseNum)).length;
    const plIndex = String(existingPlCount + 1).padStart(2, '0');
    const newNumber = `PL${plIndex}/${baseNum}`;
    const signDisplay = splitIsoDate(
      activeCase.dates.signDate,
      activeCase.meta.dateFormat || 'dd/mm/yyyy'
    ).full;
    const addendumCitation: LegalCitation = {
      id: `cit-pl-${crypto.randomUUID().slice(0, 8)}`,
      group: 'du-an',
      industry: activePack.industry,
      text: `Hợp đồng số ${activeCase.meta.contractNumber} ký ngày ${signDisplay} giữa ${activeCase.partyA.name || 'Bên A'} và ${activeCase.partyB.name || 'Bên B'}`,
      enabledByDefault: true,
    };
    const addendumCase: ContractCase = {
      ...activeCase,
      id: `case-pl-${crypto.randomUUID().slice(0, 8)}`,
      title: `Phụ lục ${plIndex} — ${activeCase.title}`,
      status: 'draft',
      createdAt: nowIso,
      updatedAt: nowIso,
      meta: {
        ...activeCase.meta,
        contractNumber: newNumber,
        contractTypeLabel: `Phụ lục điều chỉnh số ${plIndex}`,
        packageName: `Phụ lục điều chỉnh số ${plIndex} — ${activeCase.meta.packageName || activeCase.title}`,
      },
      dates: {
        ...activeCase.dates,
        negotiationDate: activeCase.dates.negotiationDate ? todayIso : '',
        signDate: activeCase.dates.signDate ? todayIso : '',
      },
      citations: [addendumCitation, ...activeCase.citations],
      docOverrides: {},
      paymentMilestones: [],
      parentCaseId: activeCase.id,
      adjustmentOriginalTotal: totals?.totalValue ?? 0,
    };
    const nextList = await saveContractCase(addendumCase);
    setCases(nextList);
    setActiveCaseId(addendumCase.id);
    setActiveStep('info');
    toast.success(
      isEn
        ? `Created Addendum ${newNumber} linked to ${baseNum}.`
        : `Đã tạo hồ sơ Phụ lục điều chỉnh ${newNumber} (tự động dẫn chiếu Hợp đồng gốc).`
    );
  };

  const handleTranslateDossierToEnglish = async () => {
    if (!activeCase || translatingDossier) return;
    setTranslatingDossier(true);
    try {
      const payload: Record<string, string> = {
        title: activeCase.title,
        packageName: activeCase.meta.packageName,
        contractTypeLabel: activeCase.meta.contractTypeLabel,
        location: activeCase.meta.location,
        paymentMethod: activeCase.meta.paymentMethod,
        advanceNote: activeCase.meta.advanceNote,
        priceNote: activeCase.meta.priceNote,
        partyAName: activeCase.partyA.name,
        partyAAddress: activeCase.partyA.address || '',
        partyATitle: activeCase.partyA.representativeTitle || '',
        partyBName: activeCase.partyB.name,
        partyBAddress: activeCase.partyB.address || '',
        partyBTitle: activeCase.partyB.representativeTitle || '',
      };
      activeCase.items.forEach((it, i) => {
        payload[`item_name_${i}`] = it.name;
        payload[`item_spec_${i}`] = it.spec || '';
        payload[`item_unit_${i}`] = it.unit || '';
      });
      activeCase.customClauses.forEach((cl, i) => {
        payload[`clause_title_${i}`] = cl.title;
        payload[`clause_body_${i}`] = cl.bodyHtml;
      });

      const translated = await chromeTranslateRecord(payload, 'vi', 'en');
      const nowIso = new Date().toISOString();
      const enCase: ContractCase = {
        ...activeCase,
        id: `case-en-${crypto.randomUUID().slice(0, 8)}`,
        title: `[EN] ${translated.title || activeCase.title}`,
        status: 'draft',
        createdAt: nowIso,
        updatedAt: nowIso,
        meta: {
          ...activeCase.meta,
          contractNumber: `${activeCase.meta.contractNumber}-EN`,
          packageName: translated.packageName || activeCase.meta.packageName,
          contractTypeLabel: translated.contractTypeLabel || activeCase.meta.contractTypeLabel,
          location: translated.location || activeCase.meta.location,
          paymentMethod: translated.paymentMethod || activeCase.meta.paymentMethod,
          advanceNote: translated.advanceNote || activeCase.meta.advanceNote,
          priceNote: translated.priceNote || activeCase.meta.priceNote,
        },
        partyA: {
          ...activeCase.partyA,
          name: translated.partyAName || activeCase.partyA.name,
          address: translated.partyAAddress || activeCase.partyA.address,
          representativeTitle: translated.partyATitle || activeCase.partyA.representativeTitle,
        },
        partyB: {
          ...activeCase.partyB,
          name: translated.partyBName || activeCase.partyB.name,
          address: translated.partyBAddress || activeCase.partyB.address,
          representativeTitle: translated.partyBTitle || activeCase.partyB.representativeTitle,
        },
        items: activeCase.items.map((it, i) => ({
          ...it,
          name: translated[`item_name_${i}`] || it.name,
          spec: translated[`item_spec_${i}`] || it.spec,
          unit: translated[`item_unit_${i}`] || it.unit,
        })),
        customClauses: activeCase.customClauses.map((cl, i) => ({
          ...cl,
          title: translated[`clause_title_${i}`] || cl.title,
          bodyHtml: translated[`clause_body_${i}`] || cl.bodyHtml,
        })),
        useCustomClausesInWord: true,
        docOverrides: {},
      };

      const nextList = await saveContractCase(enCase);
      setCases(nextList);
      setActiveCaseId(enCase.id);
      toast.success(
        isEn
          ? 'Created English dossier copy via Chrome Translator (placeholders preserved).'
          : 'Đã dịch trọn bộ hồ sơ sang tiếng Anh bằng Chrome Translator (giữ nguyên biến {{...}} và hồ sơ gốc).'
      );
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Không thể dịch hồ sơ bằng Chrome Translator. Hãy đảm bảo gói ngôn ngữ VI↔EN đã sẵn sàng trong Cài đặt AI.'
      );
    } finally {
      setTranslatingDossier(false);
    }
  };

  if (loading || !activeCase || !totals) {
    return (
      <BasePage>
        <div className="glass-surface rounded-xl p-10 flex items-center justify-center gap-2 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
          <span>{isEn ? 'Loading Contract Studio...' : 'Đang khởi tạo Contract Studio...'}</span>
        </div>
      </BasePage>
    );
  }

  const wizardSteps: Array<{ id: WizardStepId; label: string; icon: typeof FileText }> = [
    { id: 'info', label: isEn ? '1. General & Dates' : '1. Thông tin & Ngày', icon: FileText },
    { id: 'parties', label: isEn ? '2. Party A & B' : '2. Bên A & Bên B', icon: Building2 },
    { id: 'citations', label: isEn ? '3. Legal Basis' : '3. Căn cứ pháp lý', icon: Scale },
    { id: 'items', label: isEn ? '4. Items & Pricing' : '4. Bảng Hàng hóa', icon: Package },
    { id: 'clauses', label: isEn ? '5. Clauses & Files' : '5. Điều khoản & Xuất', icon: BookOpen },
  ];

  const enabledDocsCount = activePack.documents.filter((d) =>
    activeCase.enabledDocCodes.includes(d.code)
  ).length;

  return (
    <BasePage>
      <PageHeader
        title={isEn ? 'Contract Studio — Multi-Industry Bundle Generator' : 'Contract Studio — Bộ Hợp đồng Đa ngành'}
        subtitle={
          isEn
            ? 'Generate linked multi-document Word dossiers (Negotiation, Contract, Handover, Liquidation, Treasury 08a) from a single source of truth.'
            : 'Nhập 1 lần, tự động sinh trọn bộ hồ sơ liên hoàn chuẩn NĐ 30/2020 (Thương thảo, Hợp đồng, Nghiệm thu, Thanh lý, Mẫu 08a) — 100% lưu ngoại tuyến & đồng bộ Cloud.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() => setLibraryOpen(true)}
            >
              <FolderKanban className="h-3.5 w-3.5" />
              <span>{isEn ? `Industry Packs (${packs.length})` : `Thư viện Ngành (${packs.length})`}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setPartyModalOpen(true)}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>{isEn ? `Directory (${parties.length})` : `Danh bạ (${parties.length})`}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setCatalogModalOpen(true)}
            >
              <Package className="h-3.5 w-3.5" />
              <span>{isEn ? `Catalog (${catalog.length})` : `Kho hàng (${catalog.length})`}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setFormatSettingsOpen(true)}
              title={
                isEn
                  ? 'Configure date format (dd/mm/yyyy) & contract currency'
                  : 'Cài đặt định dạng ngày tháng & loại tiền tệ'
              }
            >
              <SlidersHorizontal className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>
                {activeCase.meta.dateFormat || 'dd/mm/yyyy'} · {totals.currencyCode}
              </span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleLoadDemoIntoCurrent}
              title={isEn ? 'Fill clean demo dataset' : 'Điền nhanh dữ liệu mẫu Demo giả lập'}
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              <span>{isEn ? 'Load Demo' : 'Nạp Demo'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant={user ? 'secondary' : 'ghost'}
              size="sm"
              disabled={syncingCloud}
              onClick={handleCloudSync}
              title={
                user
                  ? isEn
                    ? 'Sync contract directory & dossiers to Cloud'
                    : 'Đồng bộ Danh bạ, Kho hàng và Hồ sơ Hợp đồng lên đám mây'
                  : isEn
                  ? 'Sign in with Google to sync across devices'
                  : 'Đăng nhập Google để đồng bộ đa thiết bị (hiện đang lưu cục bộ trên trình duyệt)'
              }
            >
              {syncingCloud ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : user ? (
                <Cloud className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <CloudOff className="h-3.5 w-3.5 text-slate-400" />
              )}
              <span>
                {user
                  ? lastSyncedAt
                    ? isEn
                      ? 'Synced Cloud'
                      : 'Đồng bộ DB'
                    : isEn
                    ? 'Sync Cloud'
                    : 'Đồng bộ Cloud'
                  : isEn
                  ? 'Local Only'
                  : 'Lưu cục bộ'}
              </span>
            </CompactButton>
          </div>
        }
        bottomSlot={
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <AppSelect
                value={activeCase.id}
                onValueChange={(id) => setActiveCaseId(id)}
                className="w-72 sm:w-96 h-8"
                aria-label="Chọn hồ sơ hợp đồng đang soạn"
              >
                {cases.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.meta.contractNumber} — {c.meta.packageName || c.title}
                  </option>
                ))}
              </AppSelect>

              <span className="text-[11px] px-2 py-1 rounded-md bg-blue-600/10 text-blue-700 dark:text-blue-300">
                {CONTRACT_INDUSTRY_META[activePack.industry]?.shortVi} · {activePack.documents.length} file
              </span>

              <CompactButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={handleCreateAddendum}
                title={isEn ? 'Create Contract Addendum (PL01)' : 'Tạo nhanh Phụ lục điều chỉnh từ hợp đồng hiện tại'}
              >
                <FilePlus2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                <span>{isEn ? 'Addendum' : 'Tạo Phụ lục'}</span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="secondary"
                size="xs"
                disabled={translatingDossier}
                onClick={handleTranslateDossierToEnglish}
                title={
                  isEn
                    ? 'Clone & translate entire dossier to English via Chrome Built-in AI Translator'
                    : 'Dịch trọn bộ hồ sơ sang bản tiếng Anh (Chrome AI Translator, bảo toàn biến {{...}})'
                }
              >
                {translatingDossier ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
                ) : (
                  <Languages className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                )}
                <span>{isEn ? 'Translate EN' : 'Dịch sang EN'}</span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => setSettlementOpen(true)}
                title={
                  isEn
                    ? 'Track disbursement installments, warranty & addendum delta'
                    : 'Theo dõi các đợt giải ngân, hạn bảo hành & chênh lệch phụ lục'
                }
              >
                <Banknote className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {isEn ? 'Settlement' : 'Giải ngân'} (
                  {computeContractSettlementSummary(activeCase).paidPercent}%)
                </span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => setDiffShareOpen(true)}
                title={
                  isEn
                    ? 'Compare version diff & AES-256-GCM .tm-secure encrypted sharing'
                    : 'So sánh phiên bản (Diff) & Chia sẻ mã hóa AES-256 (.tm-secure)'
                }
              >
                <FileDiff className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
                <span>{isEn ? 'Diff & Secure' : 'So sánh & Bảo mật'}</span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setResetConfirmOpen(true)}
                title={isEn ? 'Reset demo data' : 'Khôi phục dữ liệu Demo ban đầu'}
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </CompactButton>

              {cases.length > 1 && (
                <CompactButton
                  type="button"
                  variant="danger"
                  size="xs"
                  onClick={() => setDeleteCaseConfirmOpen(true)}
                  title={isEn ? 'Delete current dossier' : 'Xóa hồ sơ hiện tại'}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </CompactButton>
              )}
            </div>

            <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
              {saveState === 'saving' ? (
                <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Đang lưu...
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <HardDrive className="h-3 w-3" />
                  Đã lưu IndexedDB
                </span>
              )}
              <span className="font-mono-tabular text-slate-700 dark:text-slate-200">
                Tổng: {totals.totalValueFormatted} {totals.currencyShortSymbol}
              </span>
            </div>
          </div>
        }
      />

      {/* Main 2-Column Bento Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 min-h-0">
        {/* LEFT COLUMN (7/12): 5-Step Form & Customization */}
        <BentoCard
          className="xl:col-span-7"
          bodyClassName="flex flex-col gap-4"
        >
          {/* Stepper Bar */}
          <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-slate-200/70 dark:border-white/[0.08]">
            {wizardSteps.map((st) => {
              const Icon = st.icon;
              const active = activeStep === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setActiveStep(st.id)}
                  className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md text-xs font-normal whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-blue-600/12 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                      : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{st.label}</span>
                </button>
              );
            })}
          </div>

          {/* STEP 1: GENERAL INFO & DATES */}
          {activeStep === 'info' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TextInput
                  label={isEn ? 'Contract Number *' : 'Số hợp đồng *'}
                  value={activeCase.meta.contractNumber}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, contractNumber: e.target.value },
                    }))
                  }
                  maxLength={100}
                  placeholder="VD: 01/2026/HĐKT-DEMO"
                />
                <TextInput
                  label={isEn ? 'Contract Form' : 'Hình thức hợp đồng'}
                  value={activeCase.meta.contractTypeLabel}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, contractTypeLabel: e.target.value },
                    }))
                  }
                  maxLength={100}
                />
              </div>

              <TextArea
                label={isEn ? 'Package / Project Name *' : 'Tên gói thầu / Nội dung công việc *'}
                value={activeCase.meta.packageName}
                onChange={(e) =>
                  updateActiveCase((prev) => ({
                    ...prev,
                    title: e.target.value || prev.title,
                    meta: { ...prev.meta, packageName: e.target.value },
                  }))
                }
                rows={2}
                maxLength={400}
              />

              <TextInput
                label={isEn ? 'Execution / Delivery Location' : 'Địa điểm thực hiện / bàn giao'}
                value={activeCase.meta.location}
                onChange={(e) =>
                  updateActiveCase((prev) => ({
                    ...prev,
                    meta: { ...prev.meta, location: e.target.value },
                  }))
                }
                maxLength={300}
              />

              {/* Milestone Dates */}
              <div className="space-y-2.5 border-t border-slate-200/70 dark:border-white/[0.08] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-medium text-slate-700 dark:text-slate-200">
                      {isEn ? 'Timeline & Milestone Dates' : 'Các mốc ngày & Tiến độ thực hiện'}
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {isEn
                        ? `Input & display format: ${activeCase.meta.dateFormat || 'dd/mm/yyyy'}. Leave any part (day, month, or year) blank to display "...".`
                        : `Đang dùng định dạng ${activeCase.meta.dateFormat || 'dd/mm/yyyy'}. Không nhập phần nào (ngày, tháng hoặc năm) sẽ hiển thị "...".`}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => setFormatSettingsOpen(true)}
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      <span>{isEn ? 'Date & Currency' : 'Đổi định dạng / Tiền tệ'}</span>
                    </CompactButton>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        updateActiveCase((prev) => ({
                          ...prev,
                          dates: {
                            ...prev.dates,
                            negotiationDate: '',
                            signDate: '',
                            startDate: '',
                            endDate: '',
                            handoverDate: '',
                            liquidationDate: '',
                            payment08aDate: '',
                          },
                        }));
                        toast.success(
                          isEn
                            ? `Cleared all dates — formatted as ${getEmptyDateFullByFormat(activeCase.meta.dateFormat)}`
                            : `Đã để trống toàn bộ ngày tháng (hiển thị ${getEmptyDateFullByFormat(activeCase.meta.dateFormat)}).`
                        );
                      }}
                    >
                      <X className="h-3 w-3" />
                      <span>{isEn ? 'Clear all dates' : 'Để trống tất cả ngày'}</span>
                    </CompactButton>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <ContractDateField
                    label={isEn ? 'Negotiation Date' : 'Ngày BB Thương thảo'}
                    value={activeCase.dates.negotiationDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, negotiationDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, negotiationDate: val },
                      }))
                    }
                  />
                  <ContractDateField
                    label={isEn ? 'Contract Signing Date' : 'Ngày ký Hợp đồng'}
                    value={activeCase.dates.signDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, signDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: val
                          ? {
                              ...prev.dates,
                              signDate: val,
                              startDate: val,
                              endDate: addDaysToIsoDate(val, prev.dates.durationDays),
                            }
                          : {
                              ...prev.dates,
                              signDate: '',
                            },
                      }))
                    }
                  />
                  <ContractDateField
                    label={isEn ? 'Start Date' : 'Ngày bắt đầu thực hiện'}
                    value={activeCase.dates.startDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, startDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: {
                          ...prev.dates,
                          startDate: val,
                          endDate: val
                            ? addDaysToIsoDate(val, prev.dates.durationDays)
                            : prev.dates.endDate,
                        },
                      }))
                    }
                  />
                  <TextInput
                    label={isEn ? 'Duration (days)' : 'Thời hạn (số ngày)'}
                    type="number"
                    showCount={false}
                    value={String(activeCase.dates.durationDays)}
                    onChange={(e) => {
                      const days = Math.max(0, Number(e.target.value) || 0);
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: {
                          ...prev.dates,
                          durationDays: days,
                          endDate: prev.dates.startDate
                            ? addDaysToIsoDate(prev.dates.startDate, days)
                            : prev.dates.endDate,
                        },
                      }));
                    }}
                    maxLength={6}
                  />
                  <ContractDateField
                    label={isEn ? 'Expected Completion Date' : 'Ngày hoàn thành dự kiến'}
                    value={activeCase.dates.endDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, endDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, endDate: val },
                      }))
                    }
                  />
                  <ContractDateField
                    label={isEn ? 'Handover / Acceptance Date' : 'Ngày Nghiệm thu (BBNT)'}
                    value={activeCase.dates.handoverDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, handoverDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, handoverDate: val },
                      }))
                    }
                  />
                  <ContractDateField
                    label={isEn ? 'Liquidation Date' : 'Ngày Thanh lý'}
                    value={activeCase.dates.liquidationDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, liquidationDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: {
                          ...prev.dates,
                          liquidationDate: val,
                          payment08aDate:
                            val &&
                            (!prev.dates.payment08aDate ||
                              prev.dates.payment08aDate === prev.dates.liquidationDate)
                              ? val
                              : prev.dates.payment08aDate,
                        },
                      }))
                    }
                  />
                  <ContractDateField
                    label={isEn ? 'Payment Form 08a Date' : 'Ngày Mẫu 08a / Quyết toán'}
                    value={activeCase.dates.payment08aDate}
                    dateFormat={activeCase.meta.dateFormat || 'dd/mm/yyyy'}
                    isEn={isEn}
                    onClear={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, payment08aDate: '' },
                      }))
                    }
                    onChange={(val) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        dates: { ...prev.dates, payment08aDate: val },
                      }))
                    }
                  />
                </div>
              </div>

              {/* Payment & Treasury 08a */}
              <div className="space-y-2 border-t border-slate-200/70 dark:border-white/[0.08] pt-3">
                <h3 className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {isEn ? 'Payment Terms & Print Copies' : 'Thanh toán, Tạm ứng & Phân bổ bản in'}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <TextInput
                    label="Phương thức thanh toán"
                    value={activeCase.meta.paymentMethod}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, paymentMethod: e.target.value },
                      }))
                    }
                    maxLength={100}
                  />
                  <TextInput
                    label="Hạn thanh toán (ngày)"
                    type="number"
                    value={String(activeCase.meta.paymentTermDays)}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, paymentTermDays: Math.max(0, Number(e.target.value) || 0) },
                      }))
                    }
                    maxLength={6}
                  />
                  <TextInput
                    label="Tạm ứng / Đặt cọc"
                    value={activeCase.meta.advanceNote}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        meta: { ...prev.meta, advanceNote: e.target.value },
                      }))
                    }
                    maxLength={300}
                  />
                </div>
                <TextArea
                  label="Ghi chú giá hợp đồng"
                  value={activeCase.meta.priceNote}
                  onChange={(e) =>
                    updateActiveCase((prev) => ({
                      ...prev,
                      meta: { ...prev.meta, priceNote: e.target.value },
                    }))
                  }
                  rows={2}
                  maxLength={500}
                />

                {activePack.supportsTreasuryFields && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2">
                    <TextInput
                      label="Mã hiệu Mẫu 08a"
                      value={activeCase.meta.form08aCode}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          meta: { ...prev.meta, form08aCode: e.target.value },
                        }))
                      }
                      maxLength={60}
                    />
                    <TextInput
                      label="Số biểu Mẫu 08a"
                      value={activeCase.meta.form08aNumber}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          meta: { ...prev.meta, form08aNumber: e.target.value },
                        }))
                      }
                      maxLength={60}
                    />
                    <TextInput
                      label={`Đã thanh toán (${totals.currencyShortSymbol})`}
                      value={formatContractMoney(activeCase.meta.paidAmount, activeCase.meta)}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          meta: {
                            ...prev.meta,
                            paidAmount: parseContractNumberInput(
                              e.target.value,
                              totals.currencyDecimals > 0,
                              activeCase.meta.numberFormat
                            ),
                          },
                        }))
                      }
                      maxLength={24}
                    />
                    <TextInput
                      label="Số bản Hợp đồng (A/B)"
                      value={`${activeCase.meta.copiesContract} (${activeCase.meta.copiesContractA}/${activeCase.meta.copiesContractB})`}
                      onChange={(e) => {
                        const nums = e.target.value.match(/\d+/g) || [];
                        updateActiveCase((prev) => ({
                          ...prev,
                          meta: {
                            ...prev.meta,
                            copiesContract: nums[0] || prev.meta.copiesContract,
                            copiesContractA: nums[1] || prev.meta.copiesContractA,
                            copiesContractB: nums[2] || prev.meta.copiesContractB,
                          },
                        }));
                      }}
                      maxLength={24}
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          {/* STEP 2: PARTY A & PARTY B */}
          {activeStep === 'parties' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'Pick saved counterparties from Directory or edit inline. Snapshots stay isolated per dossier.'
                    : 'Chọn nhanh từ Danh bạ hoặc chỉnh trực tiếp tại chỗ (không làm thay đổi các hợp đồng cũ).'}
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setSmartExtractOpen(true)}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>
                      {isEn
                        ? 'Smart Extract (Email / ĐKKD / PDF)'
                        : 'Trích xuất AI (Text / Ảnh ĐKKD / PDF)'}
                    </span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyA: { ...prev.partyB },
                        partyB: { ...prev.partyA },
                      }))
                    }
                  >
                    <ArrowLeftRight className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Swap A ↔ B' : 'Đảo Bên A ↔ B'}</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="primary"
                    size="xs"
                    onClick={() => setPartyModalOpen(true)}
                  >
                    <Building2 className="h-3.5 w-3.5" />
                    <span>{isEn ? 'Pick from Directory' : 'Chọn từ Danh bạ'}</span>
                  </CompactButton>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Party A Card */}
                <div className="glass-surface rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.08] pb-2">
                    <h3 className="text-xs font-medium text-blue-700 dark:text-blue-300">
                      BÊN A (Bên mua / Chủ đầu tư / Bên giao)
                    </h3>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={async () => {
                        const updated = await saveContractParty({
                          ...activeCase.partyA,
                          id: activeCase.partyA.id || `party-a-${Date.now()}`,
                        });
                        setParties(updated);
                        toast.success('Đã lưu Bên A vào Danh bạ.');
                      }}
                    >
                      <Save className="h-3 w-3" />
                      <span>Lưu danh bạ</span>
                    </CompactButton>
                  </div>

                  <TextInput
                    label="Tên cơ quan / doanh nghiệp *"
                    value={activeCase.partyA.name}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyA: { ...prev.partyA, name: e.target.value },
                      }))
                    }
                    maxLength={260}
                  />
                  <TextInput
                    label="Địa chỉ"
                    value={activeCase.partyA.address || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyA: { ...prev.partyA, address: e.target.value },
                      }))
                    }
                    maxLength={320}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput
                      label="Mã số thuế"
                      value={activeCase.partyA.taxCode || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyA: { ...prev.partyA, taxCode: e.target.value },
                        }))
                      }
                      maxLength={64}
                    />
                    <TextInput
                      label="Điện thoại"
                      value={activeCase.partyA.phone || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyA: { ...prev.partyA, phone: e.target.value },
                        }))
                      }
                      maxLength={64}
                    />
                    <TextInput
                      label="Người đại diện"
                      value={activeCase.partyA.representativeName || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyA: { ...prev.partyA, representativeName: e.target.value },
                        }))
                      }
                      maxLength={160}
                    />
                    <TextInput
                      label="Chức vụ"
                      value={activeCase.partyA.representativeTitle || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyA: { ...prev.partyA, representativeTitle: e.target.value },
                        }))
                      }
                      maxLength={160}
                    />
                  </div>
                  <TextInput
                    label="Số tài khoản"
                    value={activeCase.partyA.bankAccount || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyA: { ...prev.partyA, bankAccount: e.target.value },
                      }))
                    }
                    maxLength={100}
                  />
                  <TextInput
                    label="Tại Ngân hàng / Kho bạc"
                    value={activeCase.partyA.bankName || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyA: { ...prev.partyA, bankName: e.target.value },
                      }))
                    }
                    maxLength={240}
                  />
                  {activePack.supportsTreasuryFields && (
                    <div className="grid grid-cols-3 gap-2">
                      <TextInput
                        label="Mã KBNN"
                        value={activeCase.partyA.treasuryUnitCode || ''}
                        onChange={(e) =>
                          updateActiveCase((prev) => ({
                            ...prev,
                            partyA: { ...prev.partyA, treasuryUnitCode: e.target.value },
                          }))
                        }
                        maxLength={64}
                      />
                      <TextInput
                        label="Mã nguồn"
                        value={activeCase.partyA.budgetSourceCode || ''}
                        onChange={(e) =>
                          updateActiveCase((prev) => ({
                            ...prev,
                            partyA: { ...prev.partyA, budgetSourceCode: e.target.value },
                          }))
                        }
                        maxLength={64}
                      />
                      <TextInput
                        label="CTMTQG"
                        value={activeCase.partyA.programCode || ''}
                        onChange={(e) =>
                          updateActiveCase((prev) => ({
                            ...prev,
                            partyA: { ...prev.partyA, programCode: e.target.value },
                          }))
                        }
                        maxLength={64}
                      />
                    </div>
                  )}
                </div>

                {/* Party B Card */}
                <div className="glass-surface rounded-lg p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.08] pb-2">
                    <h3 className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      BÊN B (Nhà cung cấp / Nhà thầu / Bên nhận)
                    </h3>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={async () => {
                        const updated = await saveContractParty({
                          ...activeCase.partyB,
                          id: activeCase.partyB.id || `party-b-${Date.now()}`,
                        });
                        setParties(updated);
                        toast.success('Đã lưu Bên B vào Danh bạ.');
                      }}
                    >
                      <Save className="h-3 w-3" />
                      <span>Lưu danh bạ</span>
                    </CompactButton>
                  </div>

                  <TextInput
                    label="Tên doanh nghiệp / cá nhân *"
                    value={activeCase.partyB.name}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, name: e.target.value },
                      }))
                    }
                    maxLength={260}
                  />
                  <TextInput
                    label="Địa chỉ"
                    value={activeCase.partyB.address || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, address: e.target.value },
                      }))
                    }
                    maxLength={320}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <TextInput
                      label="Mã số thuế"
                      value={activeCase.partyB.taxCode || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyB: { ...prev.partyB, taxCode: e.target.value },
                        }))
                      }
                      maxLength={64}
                    />
                    <TextInput
                      label="Điện thoại"
                      value={activeCase.partyB.phone || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyB: { ...prev.partyB, phone: e.target.value },
                        }))
                      }
                      maxLength={64}
                    />
                    <TextInput
                      label="Người đại diện"
                      value={activeCase.partyB.representativeName || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyB: { ...prev.partyB, representativeName: e.target.value },
                        }))
                      }
                      maxLength={160}
                    />
                    <TextInput
                      label="Chức vụ"
                      value={activeCase.partyB.representativeTitle || ''}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          partyB: { ...prev.partyB, representativeTitle: e.target.value },
                        }))
                      }
                      maxLength={160}
                    />
                  </div>
                  <TextInput
                    label="Số tài khoản"
                    value={activeCase.partyB.bankAccount || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, bankAccount: e.target.value },
                      }))
                    }
                    maxLength={100}
                  />
                  <TextInput
                    label="Tại Ngân hàng"
                    value={activeCase.partyB.bankName || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, bankName: e.target.value },
                      }))
                    }
                    maxLength={240}
                  />
                  <TextInput
                    label="Giấy phép ĐKKD"
                    value={activeCase.partyB.businessLicense || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, businessLicense: e.target.value },
                      }))
                    }
                    maxLength={320}
                  />
                  <TextInput
                    label="Thành phần bàn giao (BBNT)"
                    value={activeCase.partyB.additionalAttendees || ''}
                    onChange={(e) =>
                      updateActiveCase((prev) => ({
                        ...prev,
                        partyB: { ...prev.partyB, additionalAttendees: e.target.value },
                      }))
                    }
                    maxLength={320}
                  />
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: LEGAL CITATIONS */}
          {activeStep === 'citations' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-slate-500 dark:text-slate-400 flex-1 min-w-[200px]">
                  {isEn
                    ? 'Enter legal citations one per line — auto-formatted by newline and synced into Negotiation & Contract documents.'
                    : 'Nhập hoặc dán nhiều căn cứ pháp lý (mỗi dòng 1 căn cứ) — hệ thống tự chuẩn hóa theo dòng xuống hàng và đồng bộ ngay vào BB Thương thảo & Hợp đồng.'}
                </p>
                <div className="flex items-center gap-1.5">
                  <CompactButton
                    type="button"
                    variant={citationsEditorMode === 'textarea' ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() => {
                      setCitationsDraft(null);
                      setCitationsEditorMode('textarea');
                    }}
                  >
                    <AlignLeft className="h-3.5 w-3.5" />
                    <span>{isEn ? 'TextArea (By line)' : 'Soạn TextArea'}</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant={citationsEditorMode === 'list' ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() => {
                      setCitationsDraft(null);
                      setCitationsEditorMode('list');
                    }}
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    <span>
                      {isEn
                        ? `Checklist (${activeCase.citations.length})`
                        : `Danh sách (${activeCase.citations.length})`}
                    </span>
                  </CompactButton>
                </div>
              </div>

              {citationsEditorMode === 'textarea' ? (
                <div className="space-y-2.5">
                  <TextArea
                    label={
                      isEn
                        ? 'Legal Basis (1 citation per line — auto-formats on Enter / Paste / Blur)'
                        : 'Nội dung Căn cứ pháp lý (mỗi dòng 1 căn cứ — tự format khi Enter / Dán / Rời ô)'
                    }
                    value={citationsTextareaValue}
                    onChange={(e) => applyCitationsTextareaValue(e.target.value, false)}
                    onKeyDown={handleCitationsTextareaKeyDown}
                    onPaste={handleCitationsTextareaPaste}
                    onBlur={() => {
                      const formatted = formatLegalCitationsTextarea(citationsTextareaValue);
                      applyCitationsTextareaValue(formatted, true);
                    }}
                    rows={9}
                    maxLength={6000}
                    placeholder={
                      isEn
                        ? 'Enter each legal basis on a new line...\nExample:\nCivil Code No. 91/2015/QH13\nDecision No. 128/QD-UBND approving contractor selection'
                        : 'Nhập hoặc dán mỗi căn cứ trên một dòng, nhấn Enter để tự định dạng...\nVD:\nBộ luật Dân sự số 91/2015/QH13 ngày 24/11/2015\nQuyết định số 128/QĐ-UBND ngày .../.../...... về việc phê duyệt kết quả lựa chọn nhà thầu'
                    }
                    hint={
                      isEn
                        ? 'Auto-removes duplicate bullets, "Căn cứ" prefixes, blank lines, and extra semicolons.'
                        : 'Tự động chuẩn hóa về dạng "- Căn cứ ...;", bỏ dòng trống, dấu đầu dòng và chữ "Căn cứ" bị lặp.'
                    }
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-tabular">
                      {isEn
                        ? `Active: ${activeCase.citations.filter((c) => c.enabledByDefault).length} citations`
                        : `Đang áp dụng: ${activeCase.citations.filter((c) => c.enabledByDefault).length} căn cứ`}
                      {activeCase.citations.some((c) => !c.enabledByDefault) && (
                        <span>
                          {' '}
                          ·{' '}
                          {isEn
                            ? `${activeCase.citations.filter((c) => !c.enabledByDefault).length} hidden`
                            : `${activeCase.citations.filter((c) => !c.enabledByDefault).length} đang ẩn`}
                        </span>
                      )}
                    </span>

                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => {
                        const formatted = formatLegalCitationsTextarea(citationsTextareaValue);
                        applyCitationsTextareaValue(formatted, true);
                        toast.success(
                          isEn
                            ? 'Formatted legal citations by newline.'
                            : 'Đã chuẩn hóa toàn bộ căn cứ theo từng dòng.'
                        );
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isEn ? 'Auto-format lines' : 'Chuẩn hóa theo dòng'}</span>
                    </CompactButton>
                  </div>
                </div>
              ) : (
                <>
                  <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                    {activeCase.citations.map((cit, idx) => (
                      <div
                        key={cit.id}
                        className="glass-surface rounded-lg p-2.5 flex items-start gap-2.5"
                      >
                        <input
                          type="checkbox"
                          checked={cit.enabledByDefault}
                          onChange={(e) =>
                            updateActiveCase((prev) => ({
                              ...prev,
                              citations: prev.citations.map((c) =>
                                c.id === cit.id ? { ...c, enabledByDefault: e.target.checked } : c
                              ),
                            }))
                          }
                          className="mt-1 rounded border-slate-300"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                              {cit.group === 'chung' ? 'Văn bản chung' : 'QĐ gói thầu'}
                            </span>
                            <span className="text-[10px] text-slate-400 font-mono-tabular">#{idx + 1}</span>
                          </div>
                          <TextArea
                            value={cit.text}
                            rows={2}
                            maxLength={600}
                            showCount={false}
                            onChange={(e) =>
                              updateActiveCase((prev) => ({
                                ...prev,
                                citations: prev.citations.map((c) =>
                                  c.id === cit.id ? { ...c, text: e.target.value } : c
                                ),
                              }))
                            }
                            onBlur={() =>
                              updateActiveCase((prev) => ({
                                ...prev,
                                citations: prev.citations.map((c) =>
                                  c.id === cit.id
                                    ? { ...c, text: normalizeLegalCitationLine(c.text) || c.text.trim() }
                                    : c
                                ),
                              }))
                            }
                          />
                        </div>
                        <CompactButton
                          type="button"
                          variant="danger"
                          size="xs"
                          onClick={() =>
                            updateActiveCase((prev) => ({
                              ...prev,
                              citations: prev.citations.filter((c) => c.id !== cit.id),
                            }))
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </CompactButton>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
                    <TextArea
                      label={
                        isEn
                          ? 'Add legal basis / decisions (one per line)'
                          : 'Thêm nhanh nhiều Quyết định / Căn cứ (mỗi dòng 1 căn cứ)'
                      }
                      value={newCitationText}
                      onChange={(e) => setNewCitationText(e.target.value)}
                      rows={3}
                      maxLength={3000}
                      placeholder={
                        isEn
                          ? 'Paste or type multiple lines...'
                          : 'VD:\nQuyết định số 128/QĐ-UBND ngày .../.../...... về việc phê duyệt kết quả lựa chọn nhà thầu\nTờ trình số 45/TTr-KHTH ngày .../.../......'
                      }
                    />
                    <div className="flex items-center justify-end gap-2">
                      <CompactButton
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={!newCitationText.trim()}
                        onClick={() => setNewCitationText(formatLegalCitationsTextarea(newCitationText))}
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Format' : 'Chuẩn hóa'}</span>
                      </CompactButton>
                      <CompactButton
                        type="button"
                        variant="primary"
                        size="sm"
                        disabled={parseLegalCitationsText(newCitationText).length === 0}
                        onClick={() => {
                          const lines = parseLegalCitationsText(newCitationText);
                          if (lines.length === 0) return;
                          const nowTs = Date.now();
                          const created: LegalCitation[] = lines.map((line, i) => ({
                            id: `cit-custom-${nowTs}-${i}`,
                            group: 'du-an',
                            industry: activePack.industry,
                            text: line,
                            enabledByDefault: true,
                          }));
                          updateActiveCase((prev) => ({
                            ...prev,
                            citations: [...prev.citations, ...created],
                          }));
                          setNewCitationText('');
                          toast.success(
                            isEn
                              ? `Added ${created.length} legal citation(s).`
                              : `Đã chuẩn hóa và thêm ${created.length} căn cứ mới.`
                          );
                        }}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Add citations' : 'Thêm căn cứ'}</span>
                      </CompactButton>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* STEP 4: ITEMS TABLE (6-COL / 7-COL SWITCH + AUTO CURRENCY WORDS) */}
          {activeStep === 'items' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <CompactButton
                    type="button"
                    variant={activeCase.tableLayoutMode === '7-col' ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() => {
                      updateActiveCase((prev) => ({ ...prev, tableLayoutMode: '7-col' }));
                      writeContractPrefs({ defaultTableLayout: '7-col' });
                    }}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    <span>Bảng 7 cột (Tách Thông số KT)</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant={activeCase.tableLayoutMode === '6-col' ? 'primary' : 'secondary'}
                    size="xs"
                    onClick={() => {
                      updateActiveCase((prev) => ({ ...prev, tableLayoutMode: '6-col' }));
                      writeContractPrefs({ defaultTableLayout: '6-col' });
                    }}
                  >
                    <Columns3 className="h-3.5 w-3.5" />
                    <span>Bảng 6 cột (Gộp mô tả)</span>
                  </CompactButton>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    ref={itemsExcelInputRef}
                    type="file"
                    accept=".xlsx,.csv"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      handleImportItemsExcel(f);
                      e.target.value = '';
                    }}
                  />
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => itemsExcelInputRef.current?.click()}
                    title="Nhập danh sách hàng hóa từ tệp Excel (.xlsx) hoặc CSV"
                  >
                    <Upload className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{isEn ? 'Import Excel/CSV' : 'Nhập Excel/CSV'}</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={handleExportItemsExcel}
                    title="Xuất bảng hàng hóa hiện tại ra tệp .xlsx (dùng làm mẫu nhập liệu)"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                    <span>{isEn ? 'Export Excel' : 'Xuất Excel'}</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setCatalogModalOpen(true)}
                  >
                    <Package className="h-3.5 w-3.5" />
                    <span>Chọn từ Kho hàng</span>
                  </CompactButton>
                  <CompactButton
                    type="button"
                    variant="primary"
                    size="xs"
                    onClick={() => handleAddLineItem()}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm dòng</span>
                  </CompactButton>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-white/[0.08]">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50/90 dark:bg-slate-900/70 border-b border-slate-200/80 dark:border-white/[0.08] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="px-2 py-2 text-center w-9">STT</th>
                      <th className="px-2 py-2 text-left min-w-[160px]">Tên hàng hóa / Hạng mục</th>
                      <th className="px-2 py-2 text-left min-w-[150px]">
                        Thông số kỹ thuật {activeCase.tableLayoutMode === '6-col' ? '(sẽ gộp)' : ''}
                      </th>
                      <th className="px-2 py-2 text-center w-20">ĐVT</th>
                      <th className="px-2 py-2 text-right w-16">SL</th>
                      <th className="px-2 py-2 text-right w-28">
                        Đơn giá ({totals.currencyShortSymbol})
                      </th>
                      <th className="px-2 py-2 text-right w-28">
                        Thành tiền ({totals.currencyShortSymbol})
                      </th>
                      <th className="px-1.5 py-2 w-9" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06]">
                    {activeCase.items.map((item, idx) => {
                      const scale = Math.pow(10, totals.currencyDecimals);
                      const rawRow = (item.quantity || 0) * (item.unitPrice || 0);
                      const rowTotal =
                        totals.currencyDecimals > 0
                          ? Math.round(rawRow * scale) / scale
                          : Math.round(rawRow);
                      return (
                        <tr key={item.id} className="bg-white/70 dark:bg-slate-950/30">
                          <td className="px-2 py-1.5 text-center font-mono-tabular text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={item.name}
                              maxLength={300}
                              onChange={(e) =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, name: e.target.value } : x
                                  ),
                                }))
                              }
                              placeholder="Tên hàng hóa / dịch vụ..."
                              className="w-full h-7 px-2 rounded border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={item.spec || ''}
                              maxLength={1000}
                              onChange={(e) =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, spec: e.target.value } : x
                                  ),
                                }))
                              }
                              placeholder="Quy cách, kích thước..."
                              className="w-full h-7 px-2 rounded border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="text"
                              value={item.unit || ''}
                              maxLength={60}
                              onChange={(e) =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, unit: e.target.value } : x
                                  ),
                                }))
                              }
                              className="w-full h-7 px-1.5 text-center rounded border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <input
                              type="number"
                              min={0}
                              value={item.quantity}
                              onChange={(e) =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id
                                      ? { ...x, quantity: Math.max(0, Number(e.target.value) || 0) }
                                      : x
                                  ),
                                }))
                              }
                              className="w-full h-7 px-1.5 text-right font-mono-tabular rounded border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-1.5 py-1.5">
                            <ContractMoneyInput
                              value={item.unitPrice}
                              currencyMeta={activeCase.meta}
                              allowDecimals={totals.currencyDecimals > 0}
                              onCommit={(nextPrice) =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items.map((x) =>
                                    x.id === item.id ? { ...x, unitPrice: nextPrice } : x
                                  ),
                                }))
                              }
                              className="w-full h-7 px-2 text-right font-mono-tabular rounded border border-slate-200/80 dark:border-white/10 bg-white dark:bg-slate-900 text-xs focus:border-blue-500 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-right font-mono-tabular text-slate-900 dark:text-slate-100">
                            {formatContractMoney(rowTotal, activeCase.meta)}
                          </td>
                          <td className="px-1 py-1.5 text-center">
                            <CompactButton
                              type="button"
                              variant="danger"
                              size="xs"
                              onClick={() =>
                                updateActiveCase((prev) => ({
                                  ...prev,
                                  items: prev.items
                                    .filter((x) => x.id !== item.id)
                                    .map((x, i) => ({ ...x, stt: i + 1 })),
                                }))
                              }
                            >
                              <Trash2 className="h-3 w-3" />
                            </CompactButton>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Financial Auto-Summary */}
              <div className="glass-surface rounded-lg p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <div className="text-slate-500 dark:text-slate-400">
                    Bằng chữ tự động:
                  </div>
                  <div className="italic text-slate-800 dark:text-slate-100">
                    {totals.totalValueWords}.
                  </div>
                </div>
                <div className="text-right font-mono-tabular space-y-0.5 shrink-0">
                  <div className="text-sm font-medium text-blue-700 dark:text-blue-300">
                    Tổng cộng: {totals.totalValueFormatted} {totals.currencyShortSymbol}
                  </div>
                  {totals.paidAmount > 0 && (
                    <div className="text-[11px] text-slate-500">
                      Còn phải thanh toán: {totals.remainingFormatted} {totals.currencyShortSymbol}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: CLAUSES & DOCUMENT BUNDLE SELECTION */}
          {activeStep === 'clauses' && (
            <div className="space-y-4">
              {/* Enabled Documents Checkboxes */}
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  {isEn
                    ? `Select Component Documents to Export (${enabledDocsCount}/${activePack.documents.length})`
                    : `Chọn văn bản thành phần khi xuất trọn bộ .zip (${enabledDocsCount}/${activePack.documents.length})`}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {activePack.documents.map((doc) => {
                    const checked = activeCase.enabledDocCodes.includes(doc.code);
                    const hasOverride = Boolean(activeCase.docOverrides?.[doc.code]?.trim());
                    return (
                      <label
                        key={doc.id}
                        className={`glass-surface rounded-lg px-3 py-2 flex items-center justify-between gap-2 cursor-pointer ${
                          checked ? 'ring-1 ring-blue-500/40' : 'opacity-70'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              updateActiveCase((prev) => {
                                const nextCodes = e.target.checked
                                  ? Array.from(new Set([...prev.enabledDocCodes, doc.code]))
                                  : prev.enabledDocCodes.filter((c) => c !== doc.code);
                                return { ...prev, enabledDocCodes: nextCodes };
                              });
                            }}
                            className="rounded border-slate-300"
                          />
                          <div className="min-w-0">
                            <div className="text-xs text-slate-900 dark:text-slate-100 truncate">
                              {doc.shortLabel}
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">
                              {hasOverride
                                ? 'Đã sửa riêng trên Tiptap'
                                : doc.engineMode === 'docx-xml'
                                ? 'Mẫu .docx gốc giữ 100% layout'
                                : 'Chuẩn A4 NĐ 30/2020'}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Clause Presets (7 Clauses vs 14 Clauses / Industry Presets) */}
              <div className="space-y-2 border-t border-slate-200/70 dark:border-white/[0.08] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-medium text-slate-700 dark:text-slate-200">
                    {isEn ? 'Contract Clauses & Variants' : 'Bộ Điều khoản Hợp đồng (7 Điều / 14 Điều / Ngành)'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <CompactButton
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => setAiModalOpen(true)}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                      <span>{isEn ? 'AI Legal Review & Draft' : 'Trợ lý AI Pháp lý'}</span>
                    </CompactButton>
                    {activePack.clausePresets.length > 0 && (
                      <AppSelect
                        value={activeCase.selectedClausePresetId}
                        onValueChange={(presetId) => {
                          const nextClauses = getClausesForPreset(activePack, presetId, allClauses);
                          updateActiveCase((prev) => ({
                            ...prev,
                            selectedClausePresetId: presetId,
                            customClauses: nextClauses,
                            useCustomClausesInWord: presetId !== 'compact-7' || prev.useCustomClausesInWord,
                          }));
                        }}
                        className="w-60 h-7"
                      >
                        {activePack.clausePresets.map((pr) => (
                          <option key={pr.id} value={pr.id}>
                            {pr.name}
                          </option>
                        ))}
                      </AppSelect>
                    )}
                  </div>
                </div>

                {activePack.documents.some((d) => d.engineMode === 'docx-xml') && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={activeCase.useCustomClausesInWord}
                      onChange={(e) =>
                        updateActiveCase((prev) => ({
                          ...prev,
                          useCustomClausesInWord: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>
                      Áp dụng danh sách điều khoản tùy biến bên dưới khi xuất file Hợp đồng (bỏ tick để giữ nguyên 100% file mẫu `.docx` gốc)
                    </span>
                  </label>
                )}

                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {activeCase.customClauses.map((cl, idx) => (
                    <div
                      key={cl.id}
                      className="glass-surface rounded-md px-2.5 py-2 flex items-center justify-between gap-2"
                    >
                      <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={cl.enabled}
                          onChange={(e) =>
                            updateActiveCase((prev) => ({
                              ...prev,
                              customClauses: prev.customClauses.map((x) =>
                                x.id === cl.id ? { ...x, enabled: e.target.checked } : x
                              ),
                            }))
                          }
                          className="rounded border-slate-300"
                        />
                        <span className="text-xs text-slate-800 dark:text-slate-100 truncate">
                          {cl.title.replace(/^Điều\s+\d+\./i, `Điều ${idx + 1}.`)}
                        </span>
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        <CompactButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={idx === 0}
                          onClick={() => handleMoveClause(idx, -1)}
                        >
                          <ArrowUp className="h-3 w-3" />
                        </CompactButton>
                        <CompactButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={idx === activeCase.customClauses.length - 1}
                          onClick={() => handleMoveClause(idx, 1)}
                        >
                          <ArrowDown className="h-3 w-3" />
                        </CompactButton>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </BentoCard>

        {/* RIGHT COLUMN (5/12): LIVE A4 PREVIEW, COMPLETENESS GUARD & 1-CLICK EXPORT */}
        <BentoCard
          className="xl:col-span-5"
          bodyClassName="flex flex-col gap-3 min-h-0"
        >
          {/* Document Tabs + Fullscreen Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-white/[0.08] pb-2">
            <div className="flex flex-wrap items-center gap-1 min-w-0">
              {activePack.documents.map((doc) => {
                const active = activePreviewDoc?.code === doc.code;
                const isOverridden = Boolean(activeCase.docOverrides?.[doc.code]?.trim());
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setPreviewDocCode(doc.code)}
                    className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-normal transition-colors ${
                      active
                        ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                        : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <span>{doc.shortLabel}</span>
                    {isOverridden && (
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Đã tùy chỉnh Tiptap" />
                    )}
                  </button>
                );
              })}
            </div>
            <CompactButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => setPreviewFullscreen(true)}
              title={isEn ? 'Fullscreen preview' : 'Xem trước toàn màn hình'}
            >
              <Maximize2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isEn ? 'Fullscreen' : 'Toàn màn hình'}</span>
            </CompactButton>
          </div>

          {/* Completeness Guard Bar */}
          {completenessWarnings.length === 0 ? (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {isEn
                  ? 'All required fields complete — ready to export.'
                  : 'Đủ dữ liệu chuẩn — sẵn sàng xuất Word & trọn bộ ZIP.'}
              </span>
              <span className="font-mono-tabular text-[11px]">
                {activeCase.tableLayoutMode === '6-col' ? '6 cột' : '7 cột'}
              </span>
            </div>
          ) : (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 space-y-1 text-xs text-amber-800 dark:text-amber-300">
              <div className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {isEn
                    ? `${completenessWarnings.length} fields need attention`
                    : `Còn ${completenessWarnings.length} mục cần bổ sung trước khi xuất:`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1">
                {completenessWarnings.map((w) => (
                  <span
                    key={w.field}
                    className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded bg-white/70 dark:bg-slate-900/60"
                  >
                    <AlertCircle className="h-3 w-3 shrink-0" />
                    {isEn ? w.labelEn : w.labelVi}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Live A4 Paper Preview Surface */}
          <div className="flex-1 min-h-[380px] max-h-[540px] overflow-y-auto rounded-lg border border-slate-200/90 dark:border-white/10 bg-white text-slate-900 p-5 shadow-inner">
            <div
              className="prose prose-sm max-w-none leading-relaxed text-[13px] [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-400 [&_td]:border [&_td]:border-slate-300"
              style={{ fontFamily: '"Times New Roman", Times, Georgia, serif' }}
              dangerouslySetInnerHTML={{ __html: previewHtmlSafe }}
            />
          </div>

          {/* Export & Per-Document Tiptap Override Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/[0.08]">
            <CompactButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (!activePreviewDoc) return;
                setTiptapDraftHtml(buildContractDocumentPreviewHtml(activePreviewDoc, activeCase));
                setTiptapOverrideOpen(true);
              }}
            >
              <Edit3 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              <span>{isEn ? 'Edit in Tiptap' : 'Sửa văn bản này (Tiptap)'}</span>
            </CompactButton>

            <div className="flex flex-wrap items-center gap-1.5">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={exportingMode !== null || !activePreviewDoc}
                onClick={async () => {
                  if (!activePreviewDoc) return;
                  setExportingMode('pdf');
                  try {
                    const { filename, pdfBlob } = await exportContractDocToPdfAndStageHandoff(
                      activePreviewDoc,
                      activeCase
                    );
                    if (onDataChanged) await onDataChanged();
                    if (onNavigate) {
                      toast.success(
                        isEn
                          ? `Exported ${filename} — opening PDF Sign & Stamp...`
                          : `Đã xuất ${filename} — đang mở PDF Ký & Đóng dấu...`
                      );
                      onNavigate('pdf', { subTab: 'sign-stamp' });
                    } else {
                      const arr = new Uint8Array(await pdfBlob.arrayBuffer());
                      triggerBrowserDownload(arr, filename, 'application/pdf');
                      toast.success(`Đã xuất tệp PDF: ${filename}`);
                    }
                  } catch (err) {
                    toast.error(
                      err instanceof Error
                        ? err.message
                        : 'Không thể xuất PDF để ký đóng dấu.'
                    );
                  } finally {
                    setExportingMode(null);
                  }
                }}
              >
                {exportingMode === 'pdf' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Stamp className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                )}
                <span>{isEn ? 'PDF & Sign/Stamp' : 'PDF & Ký đóng dấu'}</span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={exportingMode !== null}
                onClick={handleExportSingle}
              >
                {exportingMode === 'single' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Export .docx' : 'Tải file .docx'}</span>
              </CompactButton>

              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                disabled={exportingMode !== null || enabledDocsCount === 0}
                onClick={handleExportBundleZip}
              >
                {exportingMode === 'zip' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileArchive className="h-3.5 w-3.5" />
                )}
                <span>
                  {isEn
                    ? `Export Bundle (${enabledDocsCount} .zip)`
                    : `Tải trọn bộ (${enabledDocsCount} file .zip)`}
                </span>
              </CompactButton>
            </div>
          </div>
        </BentoCard>
      </div>

      {/* Fullscreen A4 Contract Preview Portal */}
      {previewFullscreen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={activePreviewDoc?.title || (isEn ? 'Contract Preview' : 'Xem trước hợp đồng')}
            className="fixed inset-0 z-50 flex flex-col bg-slate-200/95 dark:bg-slate-950/95 backdrop-blur-md"
          >
            {/* Fullscreen Header Toolbar */}
            <div className="shrink-0 border-b border-slate-300/80 dark:border-white/10 bg-white/90 dark:bg-slate-900/90 px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <div className="flex items-center gap-1.5 pr-2 border-r border-slate-200/80 dark:border-white/10">
                  <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-medium text-slate-800 dark:text-slate-100 truncate max-w-[180px] sm:max-w-[260px]">
                    {activePreviewDoc?.title || activeCase.title}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {activePack.documents.map((doc) => {
                    const active = activePreviewDoc?.code === doc.code;
                    const isOverridden = Boolean(activeCase.docOverrides?.[doc.code]?.trim());
                    return (
                      <button
                        key={doc.id}
                        type="button"
                        onClick={() => setPreviewDocCode(doc.code)}
                        className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-normal transition-colors ${
                          active
                            ? 'bg-blue-600/15 text-blue-700 dark:text-blue-300 border border-blue-500/30'
                            : 'text-slate-600 dark:text-slate-400 border border-transparent hover:bg-slate-200/60 dark:hover:bg-slate-800/60'
                        }`}
                      >
                        <span>{doc.shortLabel}</span>
                        {isOverridden && (
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" title="Đã tùy chỉnh Tiptap" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {/* Zoom Controls */}
                <div className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 dark:border-white/10 bg-slate-100/70 dark:bg-slate-950/60 px-1 py-0.5">
                  <CompactButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={previewZoom <= 75}
                    onClick={() => setPreviewZoom((z) => Math.max(75, z - 15))}
                    title={isEn ? 'Zoom out' : 'Thu nhỏ'}
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </CompactButton>
                  <button
                    type="button"
                    onClick={() => setPreviewZoom(100)}
                    className="px-1.5 text-[11px] font-mono-tabular text-slate-600 dark:text-slate-300 hover:text-blue-600"
                    title={isEn ? 'Reset zoom to 100%' : 'Đặt lại 100%'}
                  >
                    {previewZoom}%
                  </button>
                  <CompactButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    disabled={previewZoom >= 145}
                    onClick={() => setPreviewZoom((z) => Math.min(145, z + 15))}
                    title={isEn ? 'Zoom in' : 'Phóng to'}
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </CompactButton>
                </div>

                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    if (!activePreviewDoc) return;
                    setTiptapDraftHtml(buildContractDocumentPreviewHtml(activePreviewDoc, activeCase));
                    setTiptapOverrideOpen(true);
                  }}
                >
                  <Edit3 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span className="hidden md:inline">{isEn ? 'Edit Tiptap' : 'Sửa Tiptap'}</span>
                </CompactButton>

                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={exportingMode !== null}
                  onClick={handleExportSingle}
                >
                  {exportingMode === 'single' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">.docx</span>
                </CompactButton>

                <CompactButton
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={exportingMode !== null || enabledDocsCount === 0}
                  onClick={handleExportBundleZip}
                >
                  {exportingMode === 'zip' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FileArchive className="h-3.5 w-3.5" />
                  )}
                  <span className="hidden sm:inline">
                    {isEn ? `Bundle (${enabledDocsCount})` : `Trọn bộ (${enabledDocsCount})`}
                  </span>
                </CompactButton>

                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPreviewFullscreen(false)}
                >
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Exit (Esc)' : 'Thoát (Esc)'}</span>
                </CompactButton>
              </div>
            </div>

            {/* Fullscreen Scrollable A4 Sheet Container */}
            <div className="flex-1 min-h-0 overflow-auto p-4 sm:p-8">
              <div
                className="mx-auto bg-white text-slate-900 rounded-md border border-slate-300/90 shadow-2xl px-6 py-8 sm:px-14 sm:py-12 transition-[width] duration-150"
                style={{
                  width: `min(100%, ${Math.round((794 * previewZoom) / 100)}px)`,
                  minHeight: '1123px',
                }}
              >
                <div
                  className="prose prose-sm max-w-none leading-relaxed [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-400 [&_td]:border [&_td]:border-slate-300"
                  style={{
                    fontFamily: '"Times New Roman", Times, Georgia, serif',
                    fontSize: `${Math.round((14 * previewZoom) / 100)}px`,
                  }}
                  dangerouslySetInnerHTML={{ __html: previewHtmlSafe }}
                />
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Per-Document Tiptap Override Modal (with Live Inline Spellcheck) */}
      <Modal
        open={tiptapOverrideOpen}
        onClose={() => setTiptapOverrideOpen(false)}
        title={`Chỉnh sửa riêng: ${activePreviewDoc?.title || ''}`}
        subtitle="Bản chỉnh sửa chỉ áp dụng cho gói thầu hiện tại, không làm thay đổi mẫu gốc hệ thống."
        maxWidthClass="max-w-4xl"
        footer={
          <div className="flex items-center justify-between gap-2 w-full">
            <CompactButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                if (!activePreviewDoc) return;
                updateActiveCase((prev) => {
                  const nextOverrides = { ...prev.docOverrides };
                  delete nextOverrides[activePreviewDoc.code];
                  return { ...prev, docOverrides: nextOverrides };
                });
                setTiptapOverrideOpen(false);
                toast.success('Đã khôi phục nội dung mặc định cho văn bản này.');
              }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Khôi phục mặc định</span>
            </CompactButton>

            <div className="flex items-center gap-2">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setTiptapOverrideOpen(false)}
              >
                Hủy
              </CompactButton>
              <CompactButton
                type="button"
                variant="primary"
                size="sm"
                onClick={() => {
                  if (!activePreviewDoc) return;
                  updateActiveCase((prev) => ({
                    ...prev,
                    docOverrides: {
                      ...prev.docOverrides,
                      [activePreviewDoc.code]: tiptapDraftHtml,
                    },
                  }));
                  setTiptapOverrideOpen(false);
                  toast.success('Đã lưu bản tùy chỉnh văn bản.');
                }}
              >
                <Save className="h-3.5 w-3.5" />
                <span>Lưu bản tùy chỉnh</span>
              </CompactButton>
            </div>
          </div>
        }
      >
        <TemplateWordTiptapEditor
          editorKey={`${activeCase.id}-${activePreviewDoc?.code || 'doc'}`}
          value={tiptapDraftHtml}
          onChange={setTiptapDraftHtml}
          minHeightClass="min-h-[340px] max-h-[52vh]"
        />
      </Modal>

      {/* Sub-Modals */}
      <ContractLibraryModal
        open={libraryOpen}
        onClose={() => setLibraryOpen(false)}
        packs={packs}
        activePackId={activePack.id}
        onCreateCaseFromPack={handleCreateCaseFromPack}
        onSaveCustomPack={async (pack) => {
          const next = await saveCustomContractPack(pack);
          setPacks(next);
          toast.success(`Đã lưu bộ mẫu "${pack.name}".`);
        }}
        onDeleteCustomPack={async (id) => {
          const next = await deleteCustomContractPack(id);
          setPacks(next);
          toast.success('Đã xóa bộ mẫu tùy chỉnh.');
        }}
        isEn={isEn}
      />

      <PartyDirectoryModal
        open={partyModalOpen}
        onClose={() => setPartyModalOpen(false)}
        parties={parties}
        onSaveParty={async (p) => {
          const next = await saveContractParty(p);
          setParties(next);
          toast.success(`Đã lưu "${p.name}" vào Danh bạ.`);
        }}
        onDeleteParty={async (id) => {
          const next = await deleteContractParty(id);
          setParties(next);
          toast.success('Đã xóa khỏi Danh bạ.');
        }}
        onSelectForPartyA={(party) => {
          updateActiveCase((prev) => ({ ...prev, partyA: { ...party } }));
          toast.success(`Đã chọn "${party.name}" làm Bên A.`);
        }}
        onSelectForPartyB={(party) => {
          updateActiveCase((prev) => ({ ...prev, partyB: { ...party } }));
          toast.success(`Đã chọn "${party.name}" làm Bên B.`);
        }}
        isEn={isEn}
      />

      <CatalogManagerModal
        open={catalogModalOpen}
        onClose={() => setCatalogModalOpen(false)}
        catalog={catalog}
        onSaveItem={async (item) => {
          const next = await saveContractCatalogItem(item);
          setCatalog(next);
          toast.success('Đã lưu vào Kho hàng.');
        }}
        onDeleteItem={async (id) => {
          const next = await deleteContractCatalogItem(id);
          setCatalog(next);
          toast.success('Đã xóa mặt hàng khỏi kho.');
        }}
        onBulkImportText={async (raw) => {
          const res = await importCatalogFromDelimitedText(raw);
          setCatalog(res.catalog);
          return res.added;
        }}
        onAddToContract={(item) => handleAddLineItem(item)}
        isEn={isEn}
      />

      <ConfirmModal
        open={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={async () => {
          const restored = await resetContractDemoData();
          setParties(restored.parties);
          setCatalog(restored.catalog);
          setAllClauses(restored.clauses);
          setPacks(restored.packs);
          setCases(restored.cases);
          setActiveCaseId(restored.cases[0]?.id || '');
          setResetConfirmOpen(false);
          toast.success('Đã khôi phục bộ dữ liệu Demo sạch.');
        }}
        title={isEn ? 'Reset Contract Studio to demo defaults?' : 'Khôi phục dữ liệu Demo mặc định?'}
        description={
          isEn
            ? 'This will reset your local Contract Studio directory, catalog, and dossiers back to the clean demo dataset.'
            : 'Thao tác này sẽ đưa Danh bạ, Kho hàng và danh sách hồ sơ Contract Studio cục bộ về trạng thái dữ liệu Demo ban đầu.'
        }
        variant="warning"
        confirmLabel={isEn ? 'Reset Demo' : 'Khôi phục Demo'}
      />

      <ContractAiClauseModal
        open={aiModalOpen}
        onClose={() => setAiModalOpen(false)}
        activePack={activePack}
        activeCase={activeCase}
        aiProviders={aiProviders}
        selectedProviderId={selectedProviderId}
        selectedModel={selectedModel}
        isOnline={isOnline}
        onAddClause={(newClause) => {
          updateActiveCase((prev) => ({
            ...prev,
            customClauses: [...prev.customClauses, newClause],
            useCustomClausesInWord: true,
          }));
        }}
        onReplaceClause={(clauseId, title, bodyHtml) => {
          updateActiveCase((prev) => ({
            ...prev,
            customClauses: prev.customClauses.map((c) =>
              c.id === clauseId ? { ...c, title, bodyHtml } : c
            ),
            useCustomClausesInWord: true,
          }));
        }}
        onOpenAiSettings={
          onNavigate
            ? () => {
                setAiModalOpen(false);
                onNavigate('settings', { subTab: 'ai' });
              }
            : undefined
        }
      />

      <ContractSmartExtractModal
        open={smartExtractOpen}
        onClose={() => setSmartExtractOpen(false)}
        aiProviders={aiProviders}
        selectedProviderId={selectedProviderId}
        selectedModel={selectedModel}
        isOnline={isOnline}
        onApplyExtracted={(payload) => {
          updateActiveCase((prev) => ({
            ...prev,
            meta: {
              ...prev.meta,
              contractNumber: payload.contractNumber || prev.meta.contractNumber,
              packageName: payload.packageName || prev.meta.packageName,
            },
            partyA: payload.partyA ? { ...prev.partyA, ...payload.partyA } : prev.partyA,
            partyB: payload.partyB ? { ...prev.partyB, ...payload.partyB } : prev.partyB,
            items:
              payload.items && payload.items.length > 0
                ? mapExtractedItemsToLineItems(payload.items)
                : prev.items,
          }));
        }}
      />

      <ContractDiffAndShareModal
        open={diffShareOpen}
        onClose={() => setDiffShareOpen(false)}
        activeCase={activeCase}
        activePack={activePack}
        activeDocCode={effectivePreviewDocCode}
        onImportDecryptedCase={async (imported) => {
          const nowIso = new Date().toISOString();
          const importedCopy: ContractCase = {
            ...imported,
            id: `case-sec-${crypto.randomUUID().slice(0, 8)}`,
            updatedAt: nowIso,
          };
          const next = await saveContractCase(importedCopy);
          setCases(next);
          setActiveCaseId(importedCopy.id);
          toast.success(
            isEn
              ? `Decrypted & loaded "${importedCopy.meta.contractNumber}"`
              : `Đã giải mã & nạp hồ sơ "${importedCopy.meta.contractNumber}" thành công.`
          );
        }}
        isEn={isEn}
      />

      <ContractFormatSettingsModal
        open={formatSettingsOpen}
        onClose={() => setFormatSettingsOpen(false)}
        value={{
          dateFormat: activeCase.meta.dateFormat || 'dd/mm/yyyy',
          numberFormat: activeCase.meta.numberFormat || 'auto',
          currencyCode: activeCase.meta.currencyCode || 'VND',
          currencyUnitLabel: activeCase.meta.currencyUnitLabel || 'đồng',
          currencyShortSymbol: activeCase.meta.currencyShortSymbol || 'đ',
          currencyWordUnit: activeCase.meta.currencyWordUnit || 'đồng',
        }}
        onApply={(nextSettings, saveAsSystemDefault) => {
          updateActiveCase((prev) => ({
            ...prev,
            meta: {
              ...prev.meta,
              dateFormat: nextSettings.dateFormat,
              numberFormat: nextSettings.numberFormat,
              currencyCode: nextSettings.currencyCode,
              currencyUnitLabel: nextSettings.currencyUnitLabel,
              currencyShortSymbol: nextSettings.currencyShortSymbol,
              currencyWordUnit: nextSettings.currencyWordUnit,
            },
          }));
          if (saveAsSystemDefault) {
            writeAppFormatSettings({
              dateFormat: nextSettings.dateFormat,
              numberFormat: nextSettings.numberFormat,
              currencyCode: nextSettings.currencyCode,
              currencyUnitLabel: nextSettings.currencyUnitLabel,
              currencyShortSymbol: nextSettings.currencyShortSymbol,
              currencyWordUnit: nextSettings.currencyWordUnit,
            });
          }
          toast.success(
            isEn
              ? `Updated format (${nextSettings.dateFormat} · ${nextSettings.currencyCode})`
              : `Đã áp dụng định dạng ${nextSettings.dateFormat} và tiền tệ ${nextSettings.currencyCode} (${nextSettings.currencyUnitLabel}).`
          );
        }}
        onOpenSystemSettings={
          onNavigate
            ? () => {
                onNavigate('settings', { subTab: 'general' });
              }
            : undefined
        }
        isEn={isEn}
      />

      <ContractSettlementModal
        open={settlementOpen}
        onClose={() => setSettlementOpen(false)}
        activeCase={activeCase}
        onUpdateCase={updateActiveCase}
        isEn={isEn}
      />

      <ConfirmModal
        open={deleteCaseConfirmOpen}
        onClose={() => setDeleteCaseConfirmOpen(false)}
        onConfirm={async () => {
          if (!activeCase) return;
          const next = await deleteContractCase(activeCase.id);
          setCases(next);
          setActiveCaseId(next[0]?.id || '');
          setDeleteCaseConfirmOpen(false);
          toast.success('Đã xóa hồ sơ hợp đồng.');
        }}
        title={isEn ? 'Delete current contract dossier?' : 'Xóa hồ sơ hợp đồng hiện tại?'}
        description={activeCase.meta.packageName || activeCase.title}
        variant="danger"
        confirmLabel={isEn ? 'Delete' : 'Xóa'}
      />
    </BasePage>
  );
}
