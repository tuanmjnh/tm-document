'use client';

import { useMemo, useRef, useState } from 'react';
import {
  FileSpreadsheet,
  Upload,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Table2,
  FileJson,
  FileText,
  Scale,
} from 'lucide-react';
import {
  createDemoSpreadsheets,
  DEFAULT_EXCEL_CLEAN_OPTIONS,
  exportSheetsToXlsx,
  exportSheetToCsv,
  exportSheetToJson,
  mergeAndCleanSpreadsheets,
  parseSpreadsheetFile,
  type ExcelCleanOptions,
  type LoadedSpreadsheet,
} from '@/shared/excel/excel-tools';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { AppSelect } from '@/components/ui/select';
import { BidPriceComparePanel } from '@/components/studio/excel/BidPriceComparePanel';

interface ExcelToolsViewProps {
  onDataChanged: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ExcelToolsView({ onDataChanged }: ExcelToolsViewProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [sources, setSources] = useState<LoadedSpreadsheet[]>([]);
  const [options, setOptions] = useState<ExcelCleanOptions>(DEFAULT_EXCEL_CLEAN_OPTIONS);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [isDragOver, setIsDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [excelMode, setExcelMode] = useState<'merge' | 'bid-compare'>('merge');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const result = useMemo(
    () => mergeAndCleanSpreadsheets(sources, options),
    [sources, options]
  );

  const safeSheetIdx = Math.min(activeSheetIdx, Math.max(0, result.sheets.length - 1));
  const currentSheet = result.sheets[safeSheetIdx] ?? null;

  const handleAddFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) =>
      /\.(xlsx|csv|tsv)$/i.test(f.name)
    );
    if (incoming.length === 0) {
      setError(
        isEn
          ? 'Please select .xlsx, .csv, or .tsv spreadsheet files.'
          : 'Vui lòng chọn tệp bảng tính .xlsx, .csv hoặc .tsv.'
      );
      return;
    }

    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const parsed: LoadedSpreadsheet[] = [];
      for (const f of incoming) {
        const loaded = await parseSpreadsheetFile(f);
        parsed.push(loaded);
      }
      setSources((prev) => [...prev, ...parsed]);
      setActiveSheetIdx(0);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể đọc tệp bảng tính.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const demo = await createDemoSpreadsheets();
      setSources(demo);
      setOptions({
        ...DEFAULT_EXCEL_CLEAN_OPTIONS,
        dedupeColumnName: 'Mã KH',
      });
      setActiveSheetIdx(0);
      setStatusMessage(
        isEn
          ? 'Loaded 2 demo spreadsheets with duplicates, +84 phone numbers, mixed dates, and VNĐ currency.'
          : 'Đã nạp 2 tệp Excel ví dụ chứa dòng trùng, SĐT +84, ngày lẫn lộn và chuỗi tiền VNĐ để xem kết quả chuẩn hóa ngay.'
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể tạo dữ liệu ví dụ.');
    } finally {
      setBusy(false);
    }
  };

  const moveSource = (idx: number, dir: -1 | 1) => {
    const next = idx + dir;
    if (next < 0 || next >= sources.length) return;
    setSources((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return copy;
    });
  };

  const removeSource = (id: string) => {
    setSources((prev) => prev.filter((s) => s.id !== id));
    setActiveSheetIdx(0);
  };

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleExport = async (format: 'xlsx' | 'csv' | 'json') => {
    if (result.sheets.length === 0) return;
    setBusy(true);
    setError(null);
    setStatusMessage(null);

    try {
      const stamp = new Date().toISOString().slice(0, 10);
      let blob: Blob;
      let fileName: string;
      let mime: string;

      if (format === 'xlsx') {
        blob = await exportSheetsToXlsx(result.sheets);
        fileName = `tm-excel-sach-${stamp}.xlsx`;
        mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      } else if (format === 'csv') {
        const sheet = currentSheet || result.sheets[0];
        blob = exportSheetToCsv(sheet);
        fileName = `${sheet.name.toLowerCase()}-${stamp}.csv`;
        mime = 'text/csv;charset=utf-8';
      } else {
        const sheet = currentSheet || result.sheets[0];
        blob = exportSheetToJson(sheet);
        fileName = `${sheet.name.toLowerCase()}-${stamp}.json`;
        mime = 'application/json;charset=utf-8';
      }

      triggerDownload(blob, fileName);

      const savedFile = await saveLibraryFile({
        root: 'output',
        folder: 'excel-cleaner',
        name: fileName,
        mime,
        size: blob.size,
        format,
        blob,
      });

      const nowIso = new Date().toISOString();
      await saveJob({
        id: `job-excel-${crypto.randomUUID()}`,
        opId: 'sheet.merge-clean',
        label: `Gộp & Chuẩn hóa Excel (${sources.length} tệp → ${result.stats.finalDataRows} dòng)`,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${sources.length} tệp (${result.stats.originalDataRows} dòng)`,
        outputSummary: `${fileName} • lọc ${result.stats.removedDuplicateRows} trùng, chuẩn hóa ${result.stats.normalizedPhones} SĐT, ${result.stats.normalizedDates} ngày, ${result.stats.normalizedCurrencies} tiền tệ`,
        artifactFileId: savedFile.id,
        createdAt: nowIso,
        finishedAt: nowIso,
      });

      await onDataChanged();
      setStatusMessage(
        isEn
          ? `Exported ${fileName} and saved to your local Library.`
          : `Đã xuất ${fileName} (${formatBytes(blob.size)}) và lưu vào Thư viện nội bộ.`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Xuất tệp thất bại.');
    } finally {
      setBusy(false);
    }
  };

  const toggleOption = (key: keyof ExcelCleanOptions) => {
    setOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const previewRows = currentSheet ? currentSheet.rows.slice(0, 61) : [];
  const totalPreviewHidden =
    currentSheet && currentSheet.rows.length > 61 ? currentSheet.rows.length - 61 : 0;

  return (
    <div className="space-y-5 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100">
            {isEn
              ? 'Excel Merger & Vietnamese Data Cleaner'
              : 'Gộp file Excel & Chuẩn hóa dữ liệu VN'}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isEn
              ? 'Combine multiple .xlsx / .csv files locally, deduplicate rows, and normalize Vietnamese phone numbers, dates, and currency.'
              : 'Gộp nhiều tệp .xlsx / .csv hoàn toàn trên máy, lọc dòng trùng, chuẩn hóa SĐT (+84 → 0), ngày DD/MM/YYYY và tiền tệ về số.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-100/70 dark:bg-slate-900/60 p-0.5">
            <button
              type="button"
              onClick={() => setExcelMode('merge')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-normal whitespace-nowrap transition-colors ${
                excelMode === 'merge'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span>{isEn ? 'Merge & Clean' : 'Gộp & Chuẩn hóa VN'}</span>
            </button>
            <button
              type="button"
              onClick={() => setExcelMode('bid-compare')}
              className={`inline-flex items-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-normal whitespace-nowrap transition-colors ${
                excelMode === 'bid-compare'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Scale className="h-3.5 w-3.5" />
              <span>{isEn ? 'Bid Price Compare' : 'Đối chiếu E-HSMT / E-HSDT'}</span>
            </button>
          </div>
          {excelMode === 'merge' && (
            <>
              <CompactButton onClick={handleLoadDemo} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5" />
                <span>{isEn ? 'Load 2 demo files' : 'Nạp 2 file ví dụ'}</span>
              </CompactButton>
              {sources.length > 0 && (
                <CompactButton
                  variant="ghost"
                  onClick={() => {
                    setSources([]);
                    setStatusMessage(null);
                    setError(null);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Clear all' : 'Xóa tất cả'}</span>
                </CompactButton>
              )}
            </>
          )}
        </div>
      </div>

      {excelMode === 'bid-compare' ? (
        <BidPriceComparePanel isEn={isEn} onDataChanged={onDataChanged} />
      ) : (
        <>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/90 dark:bg-rose-950/35 px-4 py-3 text-xs text-rose-800 dark:text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {statusMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/90 dark:bg-emerald-950/35 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
          <span>{statusMessage}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left column: Upload + Merge & Cleaner Settings */}
        <div className="lg:col-span-5 space-y-5 min-w-0">
          <BentoCard
            title={isEn ? '1. Source Spreadsheets' : '1. Danh sách tệp nguồn (.xlsx / .csv)'}
            subtitle={
              sources.length > 0
                ? `${sources.length} ${isEn ? 'files loaded' : 'tệp đã nạp'}`
                : isEn
                ? '100% local processing in browser'
                : 'Xử lý trực tiếp trên trình duyệt, không gửi dữ liệu lên máy chủ'
            }
            bodyClassName="flex flex-col gap-3"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".xlsx,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  void handleAddFiles(e.target.files);
                  e.target.value = '';
                }
              }}
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragOver(true);
              }}
              onDragLeave={() => setIsDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragOver(false);
                if (e.dataTransfer.files?.length) {
                  void handleAddFiles(e.dataTransfer.files);
                }
              }}
              className={`w-full flex flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors ${
                isDragOver
                  ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 hover:border-slate-400 dark:hover:border-slate-600 bg-slate-50/60 dark:bg-slate-900/40'
              }`}
            >
              <Upload className="h-5 w-5 text-slate-500 dark:text-slate-400 mb-2" />
              <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                {isEn
                  ? 'Drop Excel / CSV files here or click to browse'
                  : 'Kéo thả nhiều tệp Excel / CSV vào đây hoặc bấm chọn tệp'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                .xlsx, .csv, .tsv
              </p>
            </button>

            {sources.length > 0 && (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-0.5">
                {sources.map((src, idx) => {
                  const rowCount = src.sheets.reduce(
                    (acc, sh) => acc + Math.max(0, sh.rows.length - 1),
                    0
                  );
                  return (
                    <div
                      key={src.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 px-3 py-2"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                            {src.fileName}
                          </p>
                          <p className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                            {src.sheets.length} sheet • {rowCount}{' '}
                            {isEn ? 'rows' : 'dòng'} • {formatBytes(src.sizeBytes)}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <CompactButton
                          variant="ghost"
                          onClick={() => moveSource(idx, -1)}
                          disabled={idx === 0}
                          aria-label="Lên trên"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </CompactButton>
                        <CompactButton
                          variant="ghost"
                          onClick={() => moveSource(idx, 1)}
                          disabled={idx === sources.length - 1}
                          aria-label="Xuống dưới"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </CompactButton>
                        <CompactButton
                          variant="ghost"
                          onClick={() => removeSource(src.id)}
                          aria-label="Xóa tệp"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                        </CompactButton>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </BentoCard>

          <BentoCard
            title={isEn ? '2. Merge & Vietnamese Data Cleaner' : '2. Chế độ gộp & Bộ chuẩn hóa VN'}
            bodyClassName="flex flex-col gap-4"
          >
            {/* Merge mode */}
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Merge mode' : 'Chế độ gộp tệp'}
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setOptions((prev) => ({ ...prev, mode: 'append' }));
                    setActiveSheetIdx(0);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md border px-3 h-8 text-xs font-normal transition-colors ${
                    options.mode === 'append'
                      ? 'border-blue-500/80 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <Table2 className="h-3.5 w-3.5" />
                  <span>{isEn ? '1 Master Sheet' : 'Gộp 1 bảng tổng hợp'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOptions((prev) => ({ ...prev, mode: 'multi-sheet' }));
                    setActiveSheetIdx(0);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md border px-3 h-8 text-xs font-normal transition-colors ${
                    options.mode === 'multi-sheet'
                      ? 'border-blue-500/80 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-900'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Multi-Sheet' : 'Gom nhiều Sheet'}</span>
                </button>
              </div>
            </div>

            {/* Checkboxes */}
            <div className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
              {options.mode === 'append' && (
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.includeSourceColumn}
                    onChange={() => toggleOption('includeSourceColumn')}
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    {isEn
                      ? 'Add "Nguồn tệp" column to trace source file'
                      : 'Thêm cột "Nguồn tệp" để truy vết nguồn từng dòng'}
                  </span>
                </label>
              )}

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.trimWhitespace}
                  onChange={() => toggleOption('trimWhitespace')}
                  className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span>
                  {isEn
                    ? 'Trim leading/trailing & repeated spaces'
                    : 'Cắt khoảng trắng thừa đầu/cuối và dấu cách kép'}
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.removeEmptyRows}
                  onChange={() => toggleOption('removeEmptyRows')}
                  className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span>
                  {isEn ? 'Remove completely blank rows' : 'Xóa bỏ các dòng trống hoàn toàn'}
                </span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={options.deduplicate}
                  onChange={() => toggleOption('deduplicate')}
                  className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                />
                <span>
                  {isEn ? 'Deduplicate identical rows' : 'Lọc bỏ dòng trùng lặp'}
                </span>
              </label>

              {options.deduplicate && result.availableHeaders.length > 0 && (
                <div className="pl-6 space-y-1">
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400">
                    {isEn ? 'Deduplicate key column' : 'So trùng theo cột'}
                  </label>
                  <AppSelect
                    value={options.dedupeColumnName}
                    onValueChange={(val) =>
                      setOptions((prev) => ({ ...prev, dedupeColumnName: val }))
                    }
                    aria-label="Cột lọc trùng"
                  >
                    <option value="">
                      {isEn ? 'Entire row (all columns)' : 'Toàn bộ dòng (tất cả cột)'}
                    </option>
                    {result.availableHeaders.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </AppSelect>
                </div>
              )}

              <div className="border-t border-slate-200/80 dark:border-slate-800 pt-2.5 space-y-2.5">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {isEn ? 'Vietnamese Data Normalizers' : 'Chuẩn hóa dữ liệu đặc thù Việt Nam'}
                </p>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.normalizeVnPhone}
                    onChange={() => toggleOption('normalizeVnPhone')}
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    {isEn
                      ? 'Normalize VN phones (+84 / 84 / dots → 0xxxxxxxxx)'
                      : 'Chuẩn hóa SĐT Việt Nam (+84 912.345.678 → 0912345678)'}
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.normalizeVnDate}
                    onChange={() => toggleOption('normalizeVnDate')}
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    {isEn
                      ? 'Normalize dates (YYYY-MM-DD / DD-MM-YYYY → DD/MM/YYYY)'
                      : 'Chuẩn hóa ngày tháng (YYYY-MM-DD → DD/MM/YYYY)'}
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={options.normalizeCurrency}
                    onChange={() => toggleOption('normalizeCurrency')}
                    className="h-3.5 w-3.5 rounded border-slate-300 dark:border-slate-700"
                  />
                  <span>
                    {isEn
                      ? 'Normalize VNĐ money strings to pure numbers for SUM()'
                      : 'Chuẩn hóa tiền tệ về số thuần (18.500.000 đ → 18500000)'}
                  </span>
                </label>
              </div>
            </div>
          </BentoCard>
        </div>

        {/* Right column: Stats + Live Table Preview + Export */}
        <div className="lg:col-span-7 space-y-5 min-w-0">
          {/* Live Stats Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="glass-surface rounded-xl px-3.5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? 'Clean rows' : 'Dòng sau gộp'}
              </p>
              <p className="text-base font-medium font-mono-tabular text-slate-900 dark:text-slate-100 mt-0.5">
                {result.stats.finalDataRows}
                <span className="text-[11px] font-normal text-slate-400 ml-1">
                  / {result.stats.originalDataRows}
                </span>
              </p>
            </div>
            <div className="glass-surface rounded-xl px-3.5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? 'Removed dupes / empty' : 'Đã lọc trùng / trống'}
              </p>
              <p className="text-base font-medium font-mono-tabular text-amber-600 dark:text-amber-400 mt-0.5">
                {result.stats.removedDuplicateRows + result.stats.removedEmptyRows}
              </p>
            </div>
            <div className="glass-surface rounded-xl px-3.5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? 'Phones & Dates fixed' : 'SĐT & Ngày chuẩn hóa'}
              </p>
              <p className="text-base font-medium font-mono-tabular text-blue-600 dark:text-blue-400 mt-0.5">
                {result.stats.normalizedPhones + result.stats.normalizedDates}
              </p>
            </div>
            <div className="glass-surface rounded-xl px-3.5 py-3">
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {isEn ? 'Money & Spaces fixed' : 'Tiền tệ & Khoảng trắng'}
              </p>
              <p className="text-base font-medium font-mono-tabular text-emerald-600 dark:text-emerald-400 mt-0.5">
                {result.stats.normalizedCurrencies + result.stats.trimmedCells}
              </p>
            </div>
          </div>

          <BentoCard
            title={isEn ? '3. Live Result Preview & Export' : '3. Xem trước bảng kết quả & Xuất tệp'}
            subtitle={
              currentSheet
                ? `${result.sheets.length} sheet • ${Math.max(0, currentSheet.rows.length - 1)} ${
                    isEn ? 'rows' : 'dòng dữ liệu'
                  }`
                : isEn
                ? 'Upload files or load demo to preview'
                : 'Tải lên tệp hoặc bấm "Nạp 2 file ví dụ" để xem kết quả'
            }
            actions={
              <div className="flex flex-wrap items-center gap-1.5">
                <CompactButton
                  variant="primary"
                  onClick={() => void handleExport('xlsx')}
                  disabled={busy || result.sheets.length === 0}
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Xuất .xlsx</span>
                </CompactButton>
                <CompactButton
                  onClick={() => void handleExport('csv')}
                  disabled={busy || !currentSheet}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>.csv</span>
                </CompactButton>
                <CompactButton
                  onClick={() => void handleExport('json')}
                  disabled={busy || !currentSheet}
                >
                  <FileJson className="h-3.5 w-3.5" />
                  <span>.json</span>
                </CompactButton>
              </div>
            }
            bodyClassName="flex flex-col gap-3"
          >
            {result.sheets.length > 1 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {result.sheets.map((sh, idx) => (
                  <button
                    key={`${sh.name}-${idx}`}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`shrink-0 rounded-md px-2.5 h-7 text-xs font-normal transition-colors ${
                      safeSheetIdx === idx
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
              </div>
            )}

            {!currentSheet || previewRows.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 py-14 text-center space-y-2">
                <FileSpreadsheet className="h-7 w-7 text-slate-300 dark:text-slate-700 mx-auto" />
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isEn
                    ? 'No spreadsheet data yet. Upload .xlsx / .csv files or try the 2-file demo.'
                    : 'Chưa có dữ liệu bảng tính. Hãy chọn tệp .xlsx / .csv hoặc bấm "Nạp 2 file ví dụ".'}
                </p>
              </div>
            ) : (
              <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
                <div className="overflow-x-auto max-h-[440px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800">
                      <tr>
                        <th className="px-2.5 py-2 font-medium text-slate-400 font-mono-tabular w-10 text-right">
                          #
                        </th>
                        {previewRows[0].map((col, cIdx) => (
                          <th
                            key={`h-${cIdx}`}
                            className="px-3 py-2 font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap"
                          >
                            {col || `Cột ${cIdx + 1}`}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70 bg-white/75 dark:bg-slate-950/50">
                      {previewRows.slice(1).map((row, rIdx) => (
                        <tr
                          key={`r-${rIdx}`}
                          className="hover:bg-slate-50/90 dark:hover:bg-slate-900/60"
                        >
                          <td className="px-2.5 py-1.5 font-mono-tabular text-[11px] text-slate-400 text-right">
                            {rIdx + 1}
                          </td>
                          {row.map((cell, cIdx) => (
                            <td
                              key={`c-${rIdx}-${cIdx}`}
                              className="px-3 py-1.5 text-slate-700 dark:text-slate-300 whitespace-nowrap max-w-[240px] truncate font-mono-tabular"
                              title={cell}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {totalPreviewHidden > 0 && (
                  <div className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 bg-slate-50/90 dark:bg-slate-900/70 border-t border-slate-200/80 dark:border-slate-800">
                    {isEn
                      ? `Showing first 60 rows (${totalPreviewHidden} more rows will be included in export).`
                      : `Đang hiển thị 60 dòng đầu tiên (còn ${totalPreviewHidden} dòng nữa sẽ được xuất đầy đủ khi tải tệp).`}
                  </div>
                )}
              </div>
            )}
          </BentoCard>
        </div>
      </div>
        </>
      )}
    </div>
  );
}
