'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  FileCode2,
  FileDiff,
  FileText,
  Loader2,
  Rows3,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  SAMPLE_DIFF_LEFT,
  SAMPLE_DIFF_RIGHT,
  buildDiffReportDocx,
  buildDiffReportHtml,
  computeDocumentDiff,
  extractTextFromCompareFile,
  extractTextFromDocModel,
  listXlsxSheetNames,
  type DiffOptions,
  type DiffRow,
  type DiffToken,
} from '@/shared/compare/diff-engine';
import { saveJob, saveLibraryFile, type StoredDoc } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BasePage, BentoCard, CompactButton, PageHeader } from '@/components/ui/BasePage';
import { TextArea } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';

interface CompareViewProps {
  docs: StoredDoc[];
  onDataChanged: () => Promise<void>;
}

type DiffViewMode = 'split' | 'unified';

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function renderInlineTokens(tokens: DiffToken[] | undefined, fallback: string) {
  if (!tokens || tokens.length === 0) {
    return <span>{fallback || '\u00A0'}</span>;
  }
  return (
    <>
      {tokens.map((tok, i) => {
        if (tok.type === 'added') {
          return (
            <mark
              key={i}
              className="rounded-xs bg-emerald-200/80 dark:bg-emerald-900/70 px-0.5 text-emerald-950 dark:text-emerald-100"
            >
              {tok.text}
            </mark>
          );
        }
        if (tok.type === 'removed') {
          return (
            <del
              key={i}
              className="rounded-xs bg-red-200/80 dark:bg-red-900/70 px-0.5 text-red-950 dark:text-red-100 line-through"
            >
              {tok.text}
            </del>
          );
        }
        return <span key={i}>{tok.text}</span>;
      })}
    </>
  );
}

interface DocSourceOption {
  value: string;
  label: string;
  text: string;
}

export function CompareView({ docs, onDataChanged }: CompareViewProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [leftLabel, setLeftLabel] = useState(
    isEn ? 'Original Version (v1)' : 'Hợp đồng bản gốc (v1)'
  );
  const [rightLabel, setRightLabel] = useState(
    isEn ? 'Revised Version (v2)' : 'Hợp đồng bản sửa đổi (v2)'
  );
  const [leftText, setLeftText] = useState(SAMPLE_DIFF_LEFT);
  const [rightText, setRightText] = useState(SAMPLE_DIFF_RIGHT);
  const [leftDocSelect, setLeftDocSelect] = useState('');
  const [rightDocSelect, setRightDocSelect] = useState('');
  const [leftFile, setLeftFile] = useState<File | null>(null);
  const [rightFile, setRightFile] = useState<File | null>(null);
  const [leftSheets, setLeftSheets] = useState<string[]>([]);
  const [rightSheets, setRightSheets] = useState<string[]>([]);
  const [leftSelectedSheet, setLeftSelectedSheet] = useState('');
  const [rightSelectedSheet, setRightSelectedSheet] = useState('');

  const [viewMode, setViewMode] = useState<DiffViewMode>('split');
  const [onlyChanges, setOnlyChanges] = useState(false);
  const [options, setOptions] = useState<DiffOptions>({
    ignoreCase: false,
    ignoreWhitespace: false,
    ignoreBlankLines: false,
  });

  const [loadingSide, setLoadingSide] = useState<'left' | 'right' | null>(null);
  const [exportingFormat, setExportingFormat] = useState<'html' | 'docx' | null>(null);
  const [activeChangeCursor, setActiveChangeCursor] = useState(0);
  const [statusBanner, setStatusBanner] = useState<{ type: 'ok' | 'err'; text: string } | null>(
    null
  );

  const leftFileRef = useRef<HTMLInputElement | null>(null);
  const rightFileRef = useRef<HTMLInputElement | null>(null);

  // Build selectable list of saved TM Documents + historical version snapshots
  const savedDocOptions = useMemo<DocSourceOption[]>(() => {
    const out: DocSourceOption[] = [];
    for (const doc of docs) {
      out.push({
        value: `${doc.id}::current`,
        label: `${doc.title} (v${doc.version} — hiện tại)`,
        text: extractTextFromDocModel(doc.model),
      });
      if (Array.isArray(doc.versions) && doc.versions.length > 0) {
        for (const ver of [...doc.versions].reverse()) {
          out.push({
            value: `${doc.id}::v${ver.version}`,
            label: `${doc.title} — v${ver.version} (${ver.note || 'Bản lưu'})`,
            text: extractTextFromDocModel(ver.model),
          });
        }
      }
    }
    return out;
  }, [docs]);

  const diffResult = useMemo(
    () => computeDocumentDiff(leftText, rightText, options),
    [leftText, rightText, options]
  );

  const visibleRows = useMemo<DiffRow[]>(
    () =>
      onlyChanges
        ? diffResult.rows.filter((r) => r.type !== 'unchanged')
        : diffResult.rows,
    [diffResult.rows, onlyChanges]
  );

  const changedRowIds = useMemo(
    () => visibleRows.filter((r) => r.type !== 'unchanged').map((r) => r.id),
    [visibleRows]
  );

  const handleUploadSide = async (side: 'left' | 'right', file: File) => {
    setLoadingSide(side);
    setStatusBanner(null);
    try {
      const isXlsx = file.name.toLowerCase().endsWith('.xlsx');
      const sheets = isXlsx ? await listXlsxSheetNames(file) : [];
      const firstSheet = sheets[0] || '';
      const { text, formatLabel } = await extractTextFromCompareFile(
        file,
        firstSheet ? { sheetNames: [firstSheet] } : undefined
      );
      const displayLabel = firstSheet
        ? `${file.name} [${firstSheet}]`
        : `${file.name} (${formatLabel})`;
      if (side === 'left') {
        setLeftText(text);
        setLeftLabel(displayLabel);
        setLeftDocSelect('');
        setLeftFile(isXlsx ? file : null);
        setLeftSheets(sheets);
        setLeftSelectedSheet(firstSheet);
      } else {
        setRightText(text);
        setRightLabel(displayLabel);
        setRightDocSelect('');
        setRightFile(isXlsx ? file : null);
        setRightSheets(sheets);
        setRightSelectedSheet(firstSheet);
      }
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Loaded ${file.name} (${formatLabel}) into ${side === 'left' ? 'Original A' : 'Revised B'}.`
          : `Đã nạp tệp ${file.name} (${formatLabel}) vào ${side === 'left' ? 'Bản gốc A' : 'Bản mới B'}.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Không thể trích xuất nội dung từ tệp này.',
      });
    } finally {
      setLoadingSide(null);
    }
  };

  const handleChangeSheet = async (side: 'left' | 'right', sheetVal: string) => {
    const file = side === 'left' ? leftFile : rightFile;
    if (!file || !sheetVal) return;
    setLoadingSide(side);
    try {
      const { text } = await extractTextFromCompareFile(file, { sheetNames: [sheetVal] });
      const label = `${file.name} [${sheetVal}]`;
      if (side === 'left') {
        setLeftSelectedSheet(sheetVal);
        setLeftText(text);
        setLeftLabel(label);
      } else {
        setRightSelectedSheet(sheetVal);
        setRightText(text);
        setRightLabel(label);
      }
    } finally {
      setLoadingSide(null);
    }
  };

  const handleSelectSavedDoc = (side: 'left' | 'right', val: string) => {
    if (!val) return;
    const found = savedDocOptions.find((o) => o.value === val);
    if (!found) return;
    if (side === 'left') {
      setLeftDocSelect(val);
      setLeftLabel(found.label);
      setLeftText(found.text);
      setLeftFile(null);
      setLeftSheets([]);
      setLeftSelectedSheet('__all__');
    } else {
      setRightDocSelect(val);
      setRightLabel(found.label);
      setRightText(found.text);
      setRightFile(null);
      setRightSheets([]);
      setRightSelectedSheet('__all__');
    }
  };

  const handleSwapSides = () => {
    const prevLText = leftText;
    const prevLLabel = leftLabel;
    const prevLSelect = leftDocSelect;
    const prevLFile = leftFile;
    const prevLSheets = leftSheets;
    const prevLSheet = leftSelectedSheet;
    setLeftText(rightText);
    setLeftLabel(rightLabel);
    setLeftDocSelect(rightDocSelect);
    setLeftFile(rightFile);
    setLeftSheets(rightSheets);
    setLeftSelectedSheet(rightSelectedSheet);
    setRightText(prevLText);
    setRightLabel(prevLLabel);
    setRightDocSelect(prevLSelect);
    setRightFile(prevLFile);
    setRightSheets(prevLSheets);
    setRightSelectedSheet(prevLSheet);
  };

  const handleLoadSample = () => {
    setLeftLabel(isEn ? 'Service Contract (v1)' : 'Hợp đồng dịch vụ (v1)');
    setRightLabel(isEn ? 'Service Contract (v2)' : 'Hợp đồng dịch vụ (v2)');
    setLeftText(SAMPLE_DIFF_LEFT);
    setRightText(SAMPLE_DIFF_RIGHT);
    setLeftDocSelect('');
    setRightDocSelect('');
    setLeftFile(null);
    setRightFile(null);
    setLeftSheets([]);
    setRightSheets([]);
    setLeftSelectedSheet('__all__');
    setRightSelectedSheet('__all__');
    setActiveChangeCursor(0);
  };

  const handleClearBoth = () => {
    setLeftLabel(isEn ? 'Document A' : 'Bản gốc A');
    setRightLabel(isEn ? 'Document B' : 'Bản mới B');
    setLeftText('');
    setRightText('');
    setLeftDocSelect('');
    setRightDocSelect('');
    setLeftFile(null);
    setRightFile(null);
    setLeftSheets([]);
    setRightSheets([]);
    setLeftSelectedSheet('__all__');
    setRightSelectedSheet('__all__');
    setActiveChangeCursor(0);
  };

  const jumpToChange = (direction: 'prev' | 'next') => {
    if (changedRowIds.length === 0) return;
    const nextIdx =
      direction === 'next'
        ? (activeChangeCursor + 1) % changedRowIds.length
        : (activeChangeCursor - 1 + changedRowIds.length) % changedRowIds.length;
    setActiveChangeCursor(nextIdx);
    const targetId = changedRowIds[nextIdx];
    const el = document.getElementById(`diff-row-${targetId}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const handleExportReport = async (format: 'html' | 'docx') => {
    if (exportingFormat || diffResult.rows.length === 0) return;
    setExportingFormat(format);
    setStatusBanner(null);
    const startedAt = new Date().toISOString();
    try {
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
      let blob: Blob;
      let fileName: string;
      let mime: string;

      if (format === 'html') {
        const html = buildDiffReportHtml({
          leftLabel,
          rightLabel,
          result: diffResult,
          onlyChanges,
        });
        mime = 'text/html;charset=utf-8';
        fileName = `bao-cao-doi-chieu-${stamp}.html`;
        blob = new Blob([html], { type: mime });
      } else {
        const bytes = await buildDiffReportDocx({
          leftLabel,
          rightLabel,
          result: diffResult,
          onlyChanges,
        });
        mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        fileName = `bao-cao-doi-chieu-${stamp}.docx`;
        blob = new Blob([bytes.buffer as ArrayBuffer], { type: mime });
      }

      triggerDownload(blob, fileName);

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'Compare',
        name: fileName,
        mime,
        size: blob.size,
        format,
        blob,
      });

      await saveJob({
        id: `job-diff-${Date.now()}`,
        opId: `doc.compare.${format}`,
        label: isEn ? 'Document Comparison Report' : 'Xuất biên bản đối chiếu văn bản',
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${leftLabel} vs ${rightLabel}`,
        outputSummary: `${fileName} (${diffResult.stats.totalChanges} thay đổi)`,
        artifactFileId: savedFile.id,
        createdAt: startedAt,
        finishedAt: new Date().toISOString(),
      });

      await onDataChanged();
      setStatusBanner({
        type: 'ok',
        text: isEn
          ? `Exported ${fileName} and saved a copy to Library.`
          : `Đã xuất biên bản đối chiếu ${fileName} và lưu vào Thư viện cục bộ.`,
      });
    } catch (err) {
      setStatusBanner({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể xuất báo cáo đối chiếu.',
      });
    } finally {
      setExportingFormat(null);
    }
  };

  return (
    <BasePage className="gap-4">
      <PageHeader
        title={isEn ? 'Document Diff & Comparison' : 'So sánh & Đối chiếu Văn bản'}
        subtitle={
          isEn
            ? 'Compare Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PDF, ODT/ODS, RTF, CSV, JSON, Markdown, or saved versions side by side — 100% local & offline.'
            : 'Đối chiếu Word (.docx), Excel (.xlsx), PowerPoint (.pptx), PDF, ODT/ODS, RTF, CSV, JSON, Markdown hoặc các phiên bản đã lưu — xử lý hoàn toàn cục bộ, hỗ trợ offline.'
        }
        actions={
          <>
            <CompactButton type="button" variant="secondary" size="md" onClick={handleLoadSample}>
              <FileDiff className="h-3.5 w-3.5" />
              <span>{isEn ? 'Sample v1 vs v2' : 'Nạp ví dụ mẫu'}</span>
            </CompactButton>
            <CompactButton type="button" variant="secondary" size="md" onClick={handleSwapSides}>
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>{isEn ? 'Swap A ↔ B' : 'Đổi bên A ↔ B'}</span>
            </CompactButton>
            <CompactButton type="button" variant="ghost" size="md" onClick={handleClearBoth}>
              <Trash2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'Clear' : 'Xóa trắng'}</span>
            </CompactButton>
          </>
        }
      />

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

      {/* Dual Source Inputs (Original A vs Revised B) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: Version A */}
        <BentoCard
          title={isEn ? 'Original Document (A)' : 'Bản gốc (A)'}
          subtitle={leftLabel}
          actions={
            <>
              <input
                ref={leftFileRef}
                type="file"
                accept=".docx,.xlsx,.pptx,.pdf,.odt,.ods,.odp,.rtf,.txt,.md,.html,.htm,.csv,.json,.xml,.yaml,.yml,.log"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadSide('left', f);
                  e.target.value = '';
                }}
              />
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={loadingSide === 'left'}
                onClick={() => leftFileRef.current?.click()}
              >
                {loadingSide === 'left' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                <span>{isEn ? 'Load File' : 'Nạp .docx / .pdf'}</span>
              </CompactButton>
            </>
          }
          bodyClassName="space-y-2.5"
        >
          {savedDocOptions.length > 0 && (
            <AppSelect
              value={leftDocSelect}
              onValueChange={(val) => handleSelectSavedDoc('left', val)}
              aria-label={isEn ? 'Pick saved document for A' : 'Chọn văn bản đã lưu cho Bản A'}
            >
              <option value="">
                {isEn ? 'Or choose a saved document / version...' : 'Hoặc chọn văn bản / phiên bản đã lưu...'}
              </option>
              {savedDocOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          )}
          {leftSheets.length > 0 && (
            <AppSelect
              value={leftSelectedSheet}
              onValueChange={(val) => handleChangeSheet('left', val)}
              aria-label={isEn ? 'Select Excel sheet for A' : 'Chọn sheet Excel cho Bản A'}
            >
              {leftSheets.map((s) => (
                <option key={s} value={s}>
                  Sheet: {s}
                </option>
              ))}
            </AppSelect>
          )}
          <TextArea
            value={leftText}
            onChange={(e) => setLeftText(e.target.value)}
            rows={7}
            maxLength={200000}
            placeholder={
              isEn
                ? 'Paste original text or upload a .docx / .pdf file above...'
                : 'Dán nội dung bản gốc hoặc bấm "Nạp .docx / .pdf" ở góc trên...'
            }
          />
        </BentoCard>

        {/* Right: Version B */}
        <BentoCard
          title={isEn ? 'Revised Document (B)' : 'Bản mới / Sửa đổi (B)'}
          subtitle={rightLabel}
          actions={
            <>
              <input
                ref={rightFileRef}
                type="file"
                accept=".docx,.xlsx,.pptx,.pdf,.odt,.ods,.odp,.rtf,.txt,.md,.html,.htm,.csv,.json,.xml,.yaml,.yml,.log"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadSide('right', f);
                  e.target.value = '';
                }}
              />
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                disabled={loadingSide === 'right'}
                onClick={() => rightFileRef.current?.click()}
              >
                {loadingSide === 'right' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                <span>{isEn ? 'Load File' : 'Nạp .docx / .pdf'}</span>
              </CompactButton>
            </>
          }
          bodyClassName="space-y-2.5"
        >
          {savedDocOptions.length > 0 && (
            <AppSelect
              value={rightDocSelect}
              onValueChange={(val) => handleSelectSavedDoc('right', val)}
              aria-label={isEn ? 'Pick saved document for B' : 'Chọn văn bản đã lưu cho Bản B'}
            >
              <option value="">
                {isEn ? 'Or choose a saved document / version...' : 'Hoặc chọn văn bản / phiên bản đã lưu...'}
              </option>
              {savedDocOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          )}
          {rightSheets.length > 0 && (
            <AppSelect
              value={rightSelectedSheet}
              onValueChange={(val) => handleChangeSheet('right', val)}
              aria-label={isEn ? 'Select Excel sheet for B' : 'Chọn sheet Excel cho Bản B'}
            >
              {rightSheets.map((s) => (
                <option key={s} value={s}>
                  Sheet: {s}
                </option>
              ))}
            </AppSelect>
          )}
          <TextArea
            value={rightText}
            onChange={(e) => setRightText(e.target.value)}
            rows={7}
            maxLength={200000}
            placeholder={
              isEn
                ? 'Paste revised text or upload a .docx / .pdf file above...'
                : 'Dán nội dung bản mới hoặc bấm "Nạp .docx / .pdf" ở góc trên...'
            }
          />
        </BentoCard>
      </div>

      {/* Diff Results & Controls */}
      <BentoCard
        title={isEn ? 'Comparison Result' : 'Kết quả Đối chiếu Chi tiết'}
        subtitle={
          isEn
            ? `Similarity ${diffResult.stats.similarityPercent}% · ${diffResult.stats.totalChanges} changes (+${diffResult.stats.addedLines} added · -${diffResult.stats.removedLines} removed · ~${diffResult.stats.modifiedLines} modified)`
            : `Độ tương đồng ${diffResult.stats.similarityPercent}% · ${diffResult.stats.totalChanges} điểm khác biệt (+${diffResult.stats.addedLines} thêm · -${diffResult.stats.removedLines} xóa · ~${diffResult.stats.modifiedLines} sửa)`
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <CompactButton
              type="button"
              variant="secondary"
              size="sm"
              disabled={diffResult.rows.length === 0 || exportingFormat !== null}
              onClick={() => handleExportReport('html')}
            >
              {exportingFormat === 'html' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <FileCode2 className="h-3 w-3" />
              )}
              <span>{isEn ? 'Export HTML' : 'Xuất HTML'}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              disabled={diffResult.rows.length === 0 || exportingFormat !== null}
              onClick={() => handleExportReport('docx')}
            >
              {exportingFormat === 'docx' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              <span>{isEn ? 'Export Word (.docx)' : 'Xuất biên bản .docx'}</span>
            </CompactButton>
          </div>
        }
        bodyClassName="space-y-3"
      >
        {/* Clean Unboxed Stats Strip + Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 dark:border-white/[0.06] pb-3">
          {/* View Mode + Change Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-0.5 rounded-md bg-slate-200/70 dark:bg-slate-800/80 p-0.5">
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-normal transition-colors whitespace-nowrap ${
                  viewMode === 'split'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Columns2 className="h-3.5 w-3.5" />
                <span>{isEn ? 'Side-by-Side' : '2 cột song song'}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('unified')}
                className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-normal transition-colors whitespace-nowrap ${
                  viewMode === 'unified'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Rows3 className="h-3.5 w-3.5" />
                <span>{isEn ? 'Unified' : 'Gộp dòng'}</span>
              </button>
            </div>

            {changedRowIds.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => jumpToChange('prev')}
                  title={isEn ? 'Previous change' : 'Điểm khác biệt trước'}
                  className="btn-glass h-7 px-2"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <span className="font-mono-tabular text-[11px] text-slate-600 dark:text-slate-300 px-1">
                  {Math.min(activeChangeCursor + 1, changedRowIds.length)}/{changedRowIds.length}
                </span>
                <button
                  type="button"
                  onClick={() => jumpToChange('next')}
                  title={isEn ? 'Next change' : 'Điểm khác biệt tiếp theo'}
                  className="btn-glass h-7 px-2"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Comparison Options */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={onlyChanges}
                onChange={(e) => setOnlyChanges(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>{isEn ? 'Only changes' : 'Chỉ hiện điểm khác biệt'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.ignoreCase}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, ignoreCase: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>{isEn ? 'Ignore case' : 'Bỏ qua hoa/thường'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.ignoreWhitespace}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, ignoreWhitespace: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>{isEn ? 'Ignore extra spaces' : 'Bỏ qua khoảng trắng'}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={options.ignoreBlankLines}
                onChange={(e) =>
                  setOptions((prev) => ({ ...prev, ignoreBlankLines: e.target.checked }))
                }
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600"
              />
              <span>{isEn ? 'Ignore blank lines' : 'Bỏ qua dòng trống'}</span>
            </label>
          </div>
        </div>

        {/* Summary Metrics Row (Tabular Numerals, No Pill Enclosures) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Similarity' : 'Độ tương đồng'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-medium text-slate-900 dark:text-slate-100">
              {diffResult.stats.similarityPercent}%
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Added lines' : 'Dòng thêm mới'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-medium text-emerald-700 dark:text-emerald-400">
              +{diffResult.stats.addedLines}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Removed lines' : 'Dòng bị xóa'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-medium text-red-700 dark:text-red-400">
              -{diffResult.stats.removedLines}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Modified lines' : 'Dòng chỉnh sửa'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-medium text-amber-700 dark:text-amber-400">
              ~{diffResult.stats.modifiedLines}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Unchanged' : 'Giữ nguyên'}
            </p>
            <p className="mt-0.5 font-mono-tabular text-sm font-medium text-slate-700 dark:text-slate-300">
              {diffResult.stats.unchangedLines}
            </p>
          </div>
        </div>

        {/* Diff Viewer Table */}
        {visibleRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-700 py-10 px-4 text-center space-y-2">
            <FileText className="h-6 w-6 mx-auto text-slate-400" />
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {leftText.trim() || rightText.trim()
                ? isEn
                  ? 'Both documents are 100% identical under the current comparison rules.'
                  : 'Hai văn bản giống nhau hoàn toàn theo quy tắc so sánh hiện tại.'
                : isEn
                ? 'Paste content or upload two files above to compare.'
                : 'Hãy dán văn bản hoặc tải lên 2 tệp ở phía trên để bắt đầu đối chiếu.'}
            </p>
          </div>
        ) : viewMode === 'split' ? (
          <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] overflow-x-auto max-h-[540px] overflow-y-auto bg-white dark:bg-slate-950/70">
            <table className="w-full border-collapse table-fixed text-xs">
              <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="w-10 px-2 py-2 text-right font-mono-tabular text-[10px] font-medium text-slate-500 border-r border-slate-200 dark:border-slate-800">
                    #A
                  </th>
                  <th className="w-1/2 px-3 py-2 text-left text-[11px] font-medium text-slate-700 dark:text-slate-200 border-r border-slate-200 dark:border-slate-800 truncate">
                    {leftLabel}
                  </th>
                  <th className="w-10 px-2 py-2 text-right font-mono-tabular text-[10px] font-medium text-slate-500 border-r border-slate-200 dark:border-slate-800">
                    #B
                  </th>
                  <th className="w-1/2 px-3 py-2 text-left text-[11px] font-medium text-slate-700 dark:text-slate-200 truncate">
                    {rightLabel}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleRows.map((row) => {
                  const isFocused = changedRowIds[activeChangeCursor] === row.id;
                  const leftBg =
                    row.type === 'removed'
                      ? 'bg-red-50/85 dark:bg-red-950/35 text-red-950 dark:text-red-100'
                      : row.type === 'modified'
                      ? 'bg-amber-50/55 dark:bg-amber-950/20 text-slate-900 dark:text-slate-100'
                      : 'text-slate-700 dark:text-slate-300';
                  const rightBg =
                    row.type === 'added'
                      ? 'bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-100'
                      : row.type === 'modified'
                      ? 'bg-amber-50/55 dark:bg-amber-950/20 text-slate-900 dark:text-slate-100'
                      : 'text-slate-700 dark:text-slate-300';

                  return (
                    <tr
                      key={row.id}
                      id={`diff-row-${row.id}`}
                      className={`border-b border-slate-200/60 dark:border-slate-800/70 last:border-0 ${
                        isFocused ? 'ring-1 ring-inset ring-blue-500/70' : ''
                      }`}
                    >
                      <td className="px-2 py-1.5 text-right align-top font-mono-tabular text-[10px] text-slate-400 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200/70 dark:border-slate-800 select-none">
                        {row.leftLineNum ?? ''}
                      </td>
                      <td
                        className={`px-3 py-1.5 align-top whitespace-pre-wrap break-words leading-relaxed border-r border-slate-200/70 dark:border-slate-800 ${leftBg}`}
                      >
                        {row.type === 'modified' ? (
                          renderInlineTokens(row.leftTokens, row.leftText)
                        ) : row.type === 'removed' ? (
                          <del className="line-through">{row.leftText || '\u00A0'}</del>
                        ) : (
                          row.leftText || '\u00A0'
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-right align-top font-mono-tabular text-[10px] text-slate-400 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200/70 dark:border-slate-800 select-none">
                        {row.rightLineNum ?? ''}
                      </td>
                      <td
                        className={`px-3 py-1.5 align-top whitespace-pre-wrap break-words leading-relaxed ${rightBg}`}
                      >
                        {row.type === 'modified'
                          ? renderInlineTokens(row.rightTokens, row.rightText)
                          : row.rightText || '\u00A0'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          /* Unified View */
          <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] overflow-x-auto max-h-[540px] overflow-y-auto bg-white dark:bg-slate-950/70">
            <table className="w-full border-collapse text-xs">
              <tbody>
                {visibleRows.map((row) => {
                  const isFocused = changedRowIds[activeChangeCursor] === row.id;
                  if (row.type === 'modified') {
                    return (
                      <tr
                        key={row.id}
                        id={`diff-row-${row.id}`}
                        className={`border-b border-slate-200/60 dark:border-slate-800/70 last:border-0 ${
                          isFocused ? 'ring-1 ring-inset ring-blue-500/70' : ''
                        }`}
                      >
                        <td className="w-10 px-2 py-1.5 text-right align-top font-mono-tabular text-[10px] text-slate-400 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200/70 dark:border-slate-800">
                          {row.leftLineNum}→{row.rightLineNum}
                        </td>
                        <td className="px-3 py-1.5 align-top whitespace-pre-wrap break-words leading-relaxed space-y-1 bg-amber-50/40 dark:bg-amber-950/15">
                          <div className="text-red-900 dark:text-red-200">
                            <span className="font-mono mr-1.5 text-red-600 dark:text-red-400">-</span>
                            {renderInlineTokens(row.leftTokens, row.leftText)}
                          </div>
                          <div className="text-emerald-900 dark:text-emerald-200">
                            <span className="font-mono mr-1.5 text-emerald-600 dark:text-emerald-400">+</span>
                            {renderInlineTokens(row.rightTokens, row.rightText)}
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  const rowCls =
                    row.type === 'added'
                      ? 'bg-emerald-50/85 dark:bg-emerald-950/35 text-emerald-950 dark:text-emerald-100'
                      : row.type === 'removed'
                      ? 'bg-red-50/85 dark:bg-red-950/35 text-red-950 dark:text-red-100'
                      : 'text-slate-700 dark:text-slate-300';
                  const marker = row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' ';

                  return (
                    <tr
                      key={row.id}
                      id={`diff-row-${row.id}`}
                      className={`border-b border-slate-200/60 dark:border-slate-800/70 last:border-0 ${
                        isFocused ? 'ring-1 ring-inset ring-blue-500/70' : ''
                      }`}
                    >
                      <td className="w-16 px-2 py-1.5 text-right align-top font-mono-tabular text-[10px] text-slate-400 bg-slate-50/80 dark:bg-slate-900/60 border-r border-slate-200/70 dark:border-slate-800 whitespace-nowrap">
                        {row.leftLineNum ?? '·'} / {row.rightLineNum ?? '·'}
                      </td>
                      <td
                        className={`px-3 py-1.5 align-top whitespace-pre-wrap break-words leading-relaxed ${rowCls}`}
                      >
                        <span className="font-mono mr-2 select-none opacity-70">{marker}</span>
                        {row.type === 'removed' ? (
                          <del className="line-through">{row.leftText || '\u00A0'}</del>
                        ) : (
                          (row.type === 'added' ? row.rightText : row.leftText) || '\u00A0'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </BentoCard>
    </BasePage>
  );
}
