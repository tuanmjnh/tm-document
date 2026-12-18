'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { AppSelect } from '@/components/ui/select';
import { parseSpreadsheetFile, type LoadedSpreadsheet } from '@/shared/excel/excel-tools';
import {
  compareBidPriceSheets,
  createDemoBidComparisonSpreadsheets,
  exportBidComparisonToXlsx,
  type BidRowDiffStatus,
} from '@/shared/excel/bid-compare';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';

interface BidPriceComparePanelProps {
  isEn: boolean;
  onDataChanged: () => Promise<void>;
}

const STATUS_BADGE: Record<
  BidRowDiffStatus,
  { labelVi: string; labelEn: string; cls: string }
> = {
  MATCHED: {
    labelVi: 'Khớp',
    labelEn: 'Matched',
    cls: 'border-emerald-300/70 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-950/40 dark:text-emerald-300',
  },
  QTY_MISMATCH: {
    labelVi: 'Lệch KL',
    labelEn: 'Qty Diff',
    cls: 'border-amber-300/70 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-300',
  },
  MATH_ERROR: {
    labelVi: 'Sai số học',
    labelEn: 'Math Error',
    cls: 'border-rose-300/70 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300',
  },
  MISSING_IN_BID: {
    labelVi: 'Thiếu dòng',
    labelEn: 'Missing',
    cls: 'border-red-300/70 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-950/40 dark:text-red-300',
  },
  EXTRA_IN_BID: {
    labelVi: 'Phát sinh',
    labelEn: 'Extra',
    cls: 'border-blue-300/70 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-950/40 dark:text-blue-300',
  },
};

function formatVnd(n: number): string {
  return `${Math.round(n).toLocaleString('vi-VN')} đ`;
}

export function BidPriceComparePanel({
  isEn,
  onDataChanged,
}: BidPriceComparePanelProps) {
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const bidInputRef = useRef<HTMLInputElement | null>(null);

  const [refFile, setRefFile] = useState<LoadedSpreadsheet | null>(null);
  const [bidFile, setBidFile] = useState<LoadedSpreadsheet | null>(null);
  const [refSheetIdx, setRefSheetIdx] = useState(0);
  const [bidSheetIdx, setBidSheetIdx] = useState(0);
  const [statusFilter, setStatusFilter] = useState<'ALL' | BidRowDiffStatus>('ALL');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const refSheet = refFile?.sheets[refSheetIdx] ?? refFile?.sheets[0] ?? null;
  const bidSheet = bidFile?.sheets[bidSheetIdx] ?? bidFile?.sheets[0] ?? null;

  const result = useMemo(() => {
    if (!refSheet || !bidSheet) return null;
    return compareBidPriceSheets(refSheet, bidSheet);
  }, [refSheet, bidSheet]);

  const filteredRows = useMemo(() => {
    if (!result) return [];
    if (statusFilter === 'ALL') return result.rows;
    return result.rows.filter((r) => r.status === statusFilter);
  }, [result, statusFilter]);

  const handleLoadOne = async (target: 'ref' | 'bid', file: File) => {
    setBusy(true);
    setError(null);
    setStatusMessage(null);
    try {
      const loaded = await parseSpreadsheetFile(file);
      if (target === 'ref') {
        setRefFile(loaded);
        setRefSheetIdx(0);
      } else {
        setBidFile(loaded);
        setBidSheetIdx(0);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không đọc được tệp Excel.');
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDemo = async () => {
    setBusy(true);
    setError(null);
    try {
      const demo = await createDemoBidComparisonSpreadsheets();
      setRefFile(demo.ehsmt);
      setBidFile(demo.ehsdt);
      setRefSheetIdx(0);
      setBidSheetIdx(0);
      setStatusMessage(
        isEn
          ? 'Loaded sample E-HSMT BOQ and E-HSDT Bid Price sheets (with qty mismatch, math error, missing & extra items).'
          : 'Đã nạp cặp dữ liệu mẫu E-HSMT & E-HSDT (gồm lệch khối lượng, sai số học, thiếu dòng và phát sinh).'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportReport = async () => {
    if (!result) return;
    setBusy(true);
    setError(null);
    try {
      const blob = await exportBidComparisonToXlsx(result, {
        refLabel: refFile?.fileName,
        bidLabel: bidFile?.fileName,
      });
      const filename = `Doi-Chieu-Gia-Du-Thau-${new Date().toISOString().slice(0, 10)}.xlsx`;
      const saved = await saveLibraryFile({
        root: 'output',
        folder: 'Excel Studio',
        name: filename,
        mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        size: blob.size,
        format: 'xlsx',
        blob,
      });
      const now = new Date().toISOString();
      await saveJob({
        id: `job-bid-cmp-${Date.now()}`,
        opId: 'excel.bid-compare',
        label: 'Đối chiếu Bảng giá E-HSMT & E-HSDT',
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: `${refFile?.fileName || 'E-HSMT'} vs ${bidFile?.fileName || 'E-HSDT'}`,
        outputSummary: filename,
        artifactFileId: saved.id,
        createdAt: now,
        finishedAt: now,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2500);
      await onDataChanged();
      setStatusMessage(
        isEn ? `Exported ${filename}` : `Đã xuất báo cáo đối chiếu "${filename}".`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không thể xuất báo cáo đối chiếu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {isEn
            ? 'Cross-check Bid BOQ (E-HSMT) against Contractor Bid Price (E-HSDT) to spot quantity mismatches, missing lines, and arithmetic errors (Qty × Price ≠ Total).'
            : 'Kiểm tra chéo Tiên lượng mời thầu (E-HSMT) với Bảng giá dự thầu (E-HSDT) để phát hiện lệch khối lượng, thiếu dòng và sai số học (KL × ĐG ≠ Thành tiền).'}
        </p>
        <div className="flex items-center gap-2">
          <CompactButton onClick={() => void handleLoadDemo()} disabled={busy}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>{isEn ? 'Load Demo Pair' : 'Nạp cặp file ví dụ'}</span>
          </CompactButton>
          {result && (
            <CompactButton
              variant="primary"
              disabled={busy}
              onClick={() => void handleExportReport()}
            >
              <Download className="h-3.5 w-3.5" />
              <span>{isEn ? 'Export Report (.xlsx)' : 'Xuất báo cáo .xlsx'}</span>
            </CompactButton>
          )}
        </div>
      </div>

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

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <BentoCard
          title={isEn ? '1. Reference BOQ (E-HSMT)' : '1. Tiên lượng mời thầu (E-HSMT)'}
          subtitle={refFile ? refFile.fileName : isEn ? 'Upload .xlsx / .csv' : 'Chọn tệp .xlsx / .csv'}
          bodyClassName="gap-3"
        >
          <input
            ref={refInputRef}
            type="file"
            accept=".xlsx,.csv,.tsv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleLoadOne('ref', f);
            }}
          />
          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => refInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{refFile ? 'Đổi tệp E-HSMT' : 'Chọn tệp E-HSMT'}</span>
          </CompactButton>
          {refFile && refFile.sheets.length > 1 && (
            <AppSelect
              aria-label="Sheet E-HSMT"
              value={String(refSheetIdx)}
              onValueChange={(v) => setRefSheetIdx(Number(v))}
            >
              {refFile.sheets.map((s, idx) => (
                <option key={s.name} value={String(idx)}>
                  {s.name}
                </option>
              ))}
            </AppSelect>
          )}
        </BentoCard>

        <BentoCard
          title={isEn ? '2. Contractor Bid Price (E-HSDT)' : '2. Bảng giá dự thầu (E-HSDT)'}
          subtitle={bidFile ? bidFile.fileName : isEn ? 'Upload .xlsx / .csv' : 'Chọn tệp .xlsx / .csv'}
          bodyClassName="gap-3"
        >
          <input
            ref={bidInputRef}
            type="file"
            accept=".xlsx,.csv,.tsv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleLoadOne('bid', f);
            }}
          />
          <CompactButton
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => bidInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{bidFile ? 'Đổi tệp E-HSDT' : 'Chọn tệp E-HSDT'}</span>
          </CompactButton>
          {bidFile && bidFile.sheets.length > 1 && (
            <AppSelect
              aria-label="Sheet E-HSDT"
              value={String(bidSheetIdx)}
              onValueChange={(v) => setBidSheetIdx(Number(v))}
            >
              {bidFile.sheets.map((s, idx) => (
                <option key={s.name} value={String(idx)}>
                  {s.name}
                </option>
              ))}
            </AppSelect>
          )}
        </BentoCard>
      </div>

      {result ? (
        <>
          <BentoCard bodyClassName="gap-3">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'E-HSMT Reference Total' : 'Giá E-HSMT tham chiếu'}
                </p>
                <p className="mt-1 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
                  {formatVnd(result.summary.totalRefAmount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'E-HSDT Computed (Qty×Price)' : 'E-HSDT tính lại (KL×ĐG)'}
                </p>
                <p className="mt-1 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
                  {formatVnd(result.summary.totalBidComputedAmount)}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Variance vs Estimate' : 'Chênh lệch so dự toán'}
                </p>
                <p
                  className={`mt-1 text-sm font-medium font-mono-tabular ${
                    result.summary.varianceAmount <= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {result.summary.varianceAmount > 0 ? '+' : ''}
                  {formatVnd(result.summary.varianceAmount)} ({result.summary.variancePct}%)
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? 'Discrepancies Found' : 'Cảnh báo sai lệch'}
                </p>
                <p className="mt-1 text-xs font-mono-tabular text-slate-700 dark:text-slate-200">
                  {result.summary.qtyMismatchCount} lệch KL · {result.summary.mathErrorCount} sai số học · {result.summary.missingCount} thiếu · {result.summary.extraCount} thêm
                </p>
              </div>
            </div>
          </BentoCard>

          <BentoCard
            title={isEn ? 'Item-by-Item Comparison' : 'Chi tiết đối chiếu từng hạng mục'}
            actions={
              <div className="w-44">
                <AppSelect
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as 'ALL' | BidRowDiffStatus)}
                  aria-label="Lọc trạng thái đối chiếu"
                >
                  <option value="ALL">Tất cả ({result.rows.length})</option>
                  <option value="MATCHED">Khớp ({result.summary.matchedCount})</option>
                  <option value="QTY_MISMATCH">Lệch khối lượng ({result.summary.qtyMismatchCount})</option>
                  <option value="MATH_ERROR">Sai số học ({result.summary.mathErrorCount})</option>
                  <option value="MISSING_IN_BID">Thiếu trong E-HSDT ({result.summary.missingCount})</option>
                  <option value="EXTRA_IN_BID">Phát sinh thêm ({result.summary.extraCount})</option>
                </AppSelect>
              </div>
            }
            noPadding
          >
            <div className="overflow-x-auto max-h-[460px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="sticky top-0 z-10 bg-slate-100/95 dark:bg-slate-900/95 border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Mã hiệu</th>
                    <th className="py-2.5 px-3 font-medium">Tên hạng mục</th>
                    <th className="py-2.5 px-2 font-medium whitespace-nowrap">ĐVT</th>
                    <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">KL Mời</th>
                    <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">KL Thầu</th>
                    <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">Đơn giá thầu</th>
                    <th className="py-2.5 px-2 font-medium text-right whitespace-nowrap">Tính lại</th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap">Kết luận</th>
                    <th className="py-2.5 px-3 font-medium">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                  {filteredRows.map((row, idx) => {
                    const meta = STATUS_BADGE[row.status];
                    return (
                      <tr key={`${row.code}-${idx}`} className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40">
                        <td className="py-2 px-3 font-mono-tabular whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {row.code || '—'}
                        </td>
                        <td className="py-2 px-3 font-medium text-slate-900 dark:text-slate-100">
                          {row.name}
                        </td>
                        <td className="py-2 px-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {row.unit || '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular whitespace-nowrap">
                          {row.qtyRef}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular whitespace-nowrap">
                          {row.qtyBid}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular whitespace-nowrap">
                          {formatVnd(row.priceBid)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-tabular whitespace-nowrap">
                          {formatVnd(row.totalBidComputed)}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] ${meta.cls}`}>
                            {isEn ? meta.labelEn : meta.labelVi}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                          {row.notes.join('; ') || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </BentoCard>
        </>
      ) : (
        <BentoCard>
          <div className="py-12 text-center space-y-2">
            <FileSpreadsheet className="h-7 w-7 text-slate-300 dark:text-slate-700 mx-auto" />
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Select both E-HSMT and E-HSDT Excel/CSV files or click "Load Demo Pair" to begin comparing.'
                : 'Chọn cả 2 tệp Tiên lượng E-HSMT và Bảng giá dự thầu E-HSDT (hoặc bấm "Nạp cặp file ví dụ") để bắt đầu đối chiếu.'}
            </p>
          </div>
        </BentoCard>
      )}
    </div>
  );
}
