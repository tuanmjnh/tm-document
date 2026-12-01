'use client';

import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  ScanText,
  ShieldAlert,
  Sparkles,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { pdfToImages } from '@/shared/engine/pdf-tools';
import { buildXlsxFromSheets } from '@/shared/templates/template-engine';
import {
  executeAiPrompt,
  fileToAiImageInput,
  type AiImageInput,
} from '@/lib/ai/execute-ai-prompt';
import type { UserAiProvider } from '@/shared/providers/catalog';
import { saveJob, saveLibraryFile } from '@/lib/cache/offline-db';
import { dispatchSmartNotification } from '@/lib/pwa/notifications';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { TextInput } from '@/components/ui/FormControls';
import { AppSelect } from '@/components/ui/select';

interface OcrToExcelPanelProps {
  aiProviders: UserAiProvider[];
  selectedProviderId?: string;
  selectedModel?: string;
  isOnline: boolean;
  onDataChanged: () => Promise<void>;
}

interface ExtractedTable {
  sheetName: string;
  headers: string[];
  rows: string[][];
  modelUsed: string;
}

type SchemaPresetId = 'auto' | 'invoice' | 'contacts' | 'pricelist';

function parseStructuredTableFromAi(rawOutput: string, fallbackSheetName: string): {
  sheetName: string;
  headers: string[];
  rows: string[][];
} {
  const cleaned = rawOutput.trim();

  // 1. Try JSON extraction (fenced ```json ... ``` or raw JSON object)
  const jsonCandidates: string[] = [];
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) jsonCandidates.push(fenced[1].trim());
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    jsonCandidates.push(cleaned.slice(firstBrace, lastBrace + 1));
  }

  for (const candidate of jsonCandidates) {
    try {
      const parsed = JSON.parse(candidate) as {
        sheetName?: string;
        headers?: unknown[];
        rows?: unknown[][];
      };
      if (Array.isArray(parsed.headers) && parsed.headers.length > 0 && Array.isArray(parsed.rows)) {
        const headers = parsed.headers.map((h) => String(h ?? '').trim() || 'Cột');
        const rows = parsed.rows
          .filter((r) => Array.isArray(r))
          .map((r) => headers.map((_, idx) => String(r[idx] ?? '').trim()));
        return {
          sheetName: (parsed.sheetName || fallbackSheetName).slice(0, 31),
          headers,
          rows,
        };
      }
    } catch {
      // continue to fallback parser
    }
  }

  // 2. Fallback: Markdown pipe table or TSV/CSV lines
  const lines = cleaned
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('```'));

  const pipeLines = lines.filter(
    (l) => l.includes('|') && !/^\|?[\s:-]+\|[\s|:-]*$/.test(l)
  );
  if (pipeLines.length >= 2) {
    const parsePipeRow = (line: string) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    const headers = parsePipeRow(pipeLines[0]);
    const rows = pipeLines
      .slice(1)
      .map(parsePipeRow)
      .map((r) => headers.map((_, idx) => r[idx] || ''));
    return { sheetName: fallbackSheetName, headers, rows };
  }

  const delim = lines[0]?.includes('\t') ? '\t' : ',';
  const splitRows = lines.map((l) => l.split(delim).map((c) => c.trim()));
  const headers = splitRows[0] || ['Nội dung trích xuất'];
  const rows = splitRows
    .slice(1)
    .map((r) => headers.map((_, idx) => r[idx] || ''));
  return {
    sheetName: fallbackSheetName,
    headers,
    rows: rows.length > 0 ? rows : [[cleaned]],
  };
}

function escapeCsvCell(val: string): string {
  if (/[",\n\r]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

export function OcrToExcelPanel({
  aiProviders,
  selectedProviderId,
  selectedModel,
  isOnline,
  onDataChanged,
}: OcrToExcelPanelProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [files, setFiles] = useState<File[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [schemaPreset, setSchemaPreset] = useState<SchemaPresetId>('auto');
  const [pdfPageRange, setPdfPageRange] = useState('1-3');
  const [customNote, setCustomNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusStep, setStatusStep] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [table, setTable] = useState<ExtractedTable | null>(null);
  const [copiedTsv, setCopiedTsv] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const hasPdfInput = files.some(
    (f) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)
  );

  const handleAddFiles = (picked: File[]) => {
    const valid = picked.filter(
      (f) =>
        f.type.startsWith('image/') ||
        f.type === 'application/pdf' ||
        /\.(png|jpe?g|webp|pdf)$/i.test(f.name)
    );
    if (valid.length > 0) {
      setFiles((prev) => [...prev, ...valid].slice(0, 8));
      setError(null);
    }
  };

  const handleExtract = async () => {
    if (files.length === 0 || busy) return;
    setBusy(true);
    setError(null);
    setStatusStep(
      isEn ? 'Preparing scan images...' : 'Đang chuẩn bị ảnh scan đầu vào...'
    );

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const images: AiImageInput[] = [];
      for (const file of files) {
        if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
          setStatusStep(
            isEn
              ? `Rendering PDF pages from ${file.name}...`
              : `Đang chuyển các trang PDF scan (${file.name}) sang ảnh...`
          );
          const rendered = await pdfToImages(file, {
            format: 'jpeg',
            scale: 1.8,
            quality: 0.88,
            rangeStr: pdfPageRange.trim() || '1-3',
          });
          for (const pageImg of rendered.images.slice(0, 6)) {
            images.push(await fileToAiImageInput(pageImg.blob, pageImg.filename));
          }
        } else {
          images.push(await fileToAiImageInput(file, file.name));
        }
      }

      if (images.length === 0) {
        throw new Error(
          isEn ? 'No valid scan pages found.' : 'Không có trang ảnh hợp lệ nào để nhận diện.'
        );
      }

      const presetInstruction: Record<SchemaPresetId, string> = {
        auto: isEn
          ? 'Auto-detect all table columns and rows faithfully in the original language.'
          : 'Tự động nhận diện đầy đủ các cột và dòng bảng dữ liệu đúng chính tả tiếng Việt.',
        invoice: isEn
          ? 'Extract invoice / receipt line items with columns: ["No.", "Item Description", "Unit", "Quantity", "Unit Price", "Amount", "Notes"].'
          : 'Trích xuất chi tiết hóa đơn/chứng từ với các cột: ["STT", "Tên hàng hóa / Dịch vụ", "ĐVT", "Số lượng", "Đơn giá", "Thành tiền", "Ghi chú"].',
        contacts: isEn
          ? 'Extract directory / contact rows with columns: ["Full Name", "Role", "Organization", "Phone", "Email", "Notes"].'
          : 'Trích xuất danh sách nhân sự / khách hàng với các cột: ["Họ và tên", "Chức vụ", "Đơn vị", "Số điện thoại", "Email", "Ghi chú"].',
        pricelist: isEn
          ? 'Extract product price list rows with columns: ["SKU", "Product Name", "Specification", "Unit", "Price", "Notes"].'
          : 'Trích xuất bảng báo giá sản phẩm với các cột: ["Mã SP", "Tên sản phẩm", "Quy cách", "ĐVT", "Đơn giá", "Ghi chú"].',
      };

      const prompt = [
        'Bạn là công cụ OCR trích xuất bảng dữ liệu chính xác từ ảnh chụp và PDF scan.',
        presetInstruction[schemaPreset],
        customNote.trim() ? `Yêu cầu bổ sung: ${customNote.trim()}` : null,
        'CHỈ trả về một JSON object duy nhất đúng định dạng sau (không kèm giải thích thừa):',
        '{"sheetName":"DuLieuOCR","headers":["Cột 1","Cột 2"],"rows":[["Giá trị 1","Giá trị 2"]]}',
        'Giữ nguyên số liệu, định dạng tiền tệ/ngày tháng chính xác theo bản gốc; ô trống điền "".',
      ]
        .filter(Boolean)
        .join('\n');

      setStatusStep(
        isEn
          ? `Running Vision AI OCR on ${images.length} page(s)...`
          : `Đang nhận diện OCR bằng AI trên ${images.length} trang ảnh...`
      );

      const res = await executeAiPrompt({
        aiProviders,
        providerId: selectedProviderId,
        model: selectedModel,
        task: 'ai-extract',
        prompt,
        images: images.slice(0, 8),
        outputFormat: 'json',
        isOnline,
        jobLabel: isEn ? 'OCR Scan → Excel Table' : 'OCR Ảnh/PDF Scan → Bảng Excel',
        inputSummary: `${files.length} tệp (${images.length} trang)`,
        signal: controller.signal,
        onDataChanged,
      });

      const parsed = parseStructuredTableFromAi(res.outputText, 'DuLieuOCR');
      setTable({
        sheetName: parsed.sheetName,
        headers: parsed.headers,
        rows: parsed.rows,
        modelUsed: res.modelUsed,
      });
    } catch (err) {
      if (controller.signal.aborted) {
        setError(isEn ? 'Extraction stopped.' : 'Đã dừng quá trình nhận diện OCR.');
      } else {
        setError(
          err instanceof Error
            ? err.message
            : isEn
            ? 'OCR extraction failed. Ensure your selected AI provider supports Vision/Images.'
            : 'Không thể nhận diện OCR. Hãy chọn mô hình AI có hỗ trợ đọc ảnh (Vision).'
        );
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setStatusStep('');
    }
  };

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    setTable((prev) => {
      if (!prev) return prev;
      const nextRows = prev.rows.map((r, rI) =>
        rI === rowIdx ? r.map((c, cI) => (cI === colIdx ? val : c)) : r
      );
      return { ...prev, rows: nextRows };
    });
  };

  const updateHeader = (colIdx: number, val: string) => {
    setTable((prev) => {
      if (!prev) return prev;
      const nextHeaders = prev.headers.map((h, i) => (i === colIdx ? val : h));
      return { ...prev, headers: nextHeaders };
    });
  };

  const addEmptyRow = () => {
    setTable((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: [...prev.rows, prev.headers.map(() => '')] };
    });
  };

  const deleteRow = (rowIdx: number) => {
    setTable((prev) => {
      if (!prev) return prev;
      return { ...prev, rows: prev.rows.filter((_, idx) => idx !== rowIdx) };
    });
  };

  const handleExportXlsx = async () => {
    if (!table) return;
    const allRows = [table.headers, ...table.rows];
    const bytes = await buildXlsxFromSheets([
      { name: table.sheetName || 'DuLieuOCR', rows: allRows },
    ]);
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const filename = `tm-ocr-table-${Date.now()}.xlsx`;
    const saved = await saveLibraryFile({
      root: 'output',
      folder: 'OCR Excel',
      name: filename,
      mime: blob.type,
      size: blob.size,
      format: 'xlsx',
      blob,
    });
    await saveJob({
      id: `job-ocr-xlsx-${Date.now()}`,
      opId: 'ai.ocr-excel',
      label: isEn ? 'Export OCR → Excel (.xlsx)' : 'Xuất bảng OCR sang Excel (.xlsx)',
      runtime: 'browser',
      status: 'completed',
      progress: 100,
      inputSummary: `${table.rows.length} dòng × ${table.headers.length} cột`,
      outputSummary: filename,
      artifactFileId: saved.id,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });
    await onDataChanged();
    await dispatchSmartNotification({
      title: isEn ? 'Excel exported' : 'Đã xuất bảng Excel từ OCR',
      body: isEn
        ? `Saved ${filename} (${table.rows.length} rows) to Library.`
        : `Đã xuất ${filename} (${table.rows.length} dòng) và lưu vào Thư viện.`,
      category: 'job',
      targetView: 'library',
    });

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleExportCsv = () => {
    if (!table) return;
    const csvLines = [table.headers, ...table.rows]
      .map((r) => r.map(escapeCsvCell).join(','))
      .join('\r\n');
    const blob = new Blob(['\uFEFF' + csvLines], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tm-ocr-table-${Date.now()}.csv`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const handleCopyTsv = async () => {
    if (!table) return;
    const tsv = [table.headers, ...table.rows].map((r) => r.join('\t')).join('\n');
    try {
      await navigator.clipboard.writeText(tsv);
      setCopiedTsv(true);
      window.setTimeout(() => setCopiedTsv(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Upload Scan Input */}
        <div className="lg:col-span-7 glass-surface rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <ScanText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn
                ? 'Upload Scanned Images or PDF'
                : 'Nạp ảnh chụp hóa đơn, bảng giá hoặc PDF Scan'}
            </h2>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              handleAddFiles(Array.from(e.dataTransfer.files || []));
            }}
            className={`flex flex-col items-center justify-center rounded-lg border border-dashed p-6 text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                : 'border-slate-300 dark:border-slate-700 bg-slate-100/50 dark:bg-slate-950/40 hover:border-blue-500'
            }`}
          >
            <Upload className="h-6 w-6 text-blue-600 dark:text-blue-400 mb-2" />
            <span className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              {isEn
                ? 'Drop JPG, PNG, WebP images or scanned PDFs (up to 8 files)'
                : 'Kéo thả ảnh JPG, PNG, WebP hoặc tệp PDF scan (tối đa 8 tệp)'}
            </span>
            <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {isEn
                ? 'AI Vision extracts Vietnamese/English tables directly into editable Excel.'
                : 'AI Vision nhận diện tiếng Việt & bảng biểu, cho phép sửa trực tiếp trước khi xuất Excel.'}
            </span>
            <input
              type="file"
              multiple
              accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
              className="sr-only"
              onChange={(e) => {
                handleAddFiles(Array.from(e.target.files || []));
                e.target.value = '';
              }}
            />
          </label>

          {files.length > 0 && (
            <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-white/50 dark:bg-slate-950/40">
              {files.map((f, idx) => (
                <div
                  key={`${f.name}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                    {idx + 1}. {f.name}{' '}
                    <span className="font-mono-tabular font-normal text-slate-400">
                      ({(f.size / 1024).toFixed(1)} KB)
                    </span>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                    className="btn-glass-ghost h-6 w-6 p-0 text-slate-400 hover:text-red-500"
                    aria-label={isEn ? 'Remove' : 'Xóa'}
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Extraction Options */}
        <div className="lg:col-span-5 glass-surface rounded-xl p-4 sm:p-5 space-y-3.5">
          <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
            {isEn ? 'Extraction Schema' : 'Cấu trúc bảng cần trích xuất'}
          </h2>

          <div>
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              {isEn ? 'Table Template' : 'Mẫu cột dữ liệu'}
            </label>
            <AppSelect
              value={schemaPreset}
              onChange={(e) => setSchemaPreset(e.target.value as SchemaPresetId)}
            >
              <option value="auto">
                {isEn ? 'Auto-detect columns' : 'Tự động nhận diện cột & bảng'}
              </option>
              <option value="invoice">
                {isEn
                  ? 'Invoice / Receipt (Item, Qty, Price, Total)'
                  : 'Hóa đơn / Chứng từ (Tên hàng, ĐVT, SL, Đơn giá, Thành tiền)'}
              </option>
              <option value="pricelist">
                {isEn
                  ? 'Price List (SKU, Product, Spec, Price)'
                  : 'Bảng báo giá sản phẩm (Mã SP, Tên, Quy cách, Đơn giá)'}
              </option>
              <option value="contacts">
                {isEn
                  ? 'Contacts / Staff List (Name, Role, Phone, Email)'
                  : 'Danh sách nhân sự / Khách hàng (Họ tên, Chức vụ, SĐT, Email)'}
              </option>
            </AppSelect>
          </div>

          {hasPdfInput && (
            <TextInput
              label={isEn ? 'PDF Page Range (max 6 pages)' : 'Trang PDF cần OCR (tối đa 6 trang)'}
              value={pdfPageRange}
              onChange={(e) => setPdfPageRange(e.target.value)}
              maxLength={24}
              placeholder="1-3"
              className="font-mono-tabular"
            />
          )}

          <TextInput
            label={isEn ? 'Extra Hint (optional)' : 'Ghi chú thêm cho AI (tùy chọn)'}
            value={customNote}
            onChange={(e) => setCustomNote(e.target.value)}
            maxLength={140}
            placeholder={
              isEn
                ? 'e.g. Ignore footer notes, keep VND numbers plain'
                : 'VD: Bỏ qua dòng tổng cộng, chuẩn hóa ngày dd/mm/yyyy...'
            }
          />

          <div className="flex items-center gap-2 pt-1">
            {busy ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="btn-glass-danger h-8 flex-1 justify-center"
              >
                <Square className="h-3.5 w-3.5" />
                <span>{statusStep || (isEn ? 'Stop' : 'Dừng xử lý')}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={files.length === 0}
                onClick={handleExtract}
                className="btn-glass-primary h-8 flex-1 justify-center disabled:opacity-50"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {isEn ? 'Extract Table with AI' : 'Trích xuất bảng bằng AI'}
                </span>
              </button>
            )}
          </div>

          {busy && (
            <p className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              <Loader2 className="h-3 w-3 animate-spin text-blue-600" />
              <span>{statusStep}</span>
            </p>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-red-200 dark:border-red-900 bg-red-50/90 dark:bg-red-950/40 p-2.5 text-xs text-red-700 dark:text-red-300">
              <ShieldAlert className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span className="break-words">{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Editable Extracted Table & Export Actions */}
      {table && (
        <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>
                  {isEn ? 'Editable Extracted Table' : 'Bảng dữ liệu đã nhận diện (có thể chỉnh sửa trực tiếp)'}
                </span>
              </h3>
              <p className="mt-0.5 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                {table.rows.length} {isEn ? 'rows' : 'dòng'} × {table.headers.length}{' '}
                {isEn ? 'columns' : 'cột'} · {table.modelUsed}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={addEmptyRow}
                className="btn-glass h-7 px-2.5 text-[11px]"
              >
                <Plus className="h-3 w-3" />
                <span>{isEn ? 'Add row' : 'Thêm dòng'}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyTsv}
                className="btn-glass h-7 px-2.5 text-[11px]"
              >
                {copiedTsv ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedTsv ? (isEn ? 'Copied' : 'Đã sao chép') : 'Copy Sheets'}</span>
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="btn-glass h-7 px-2.5 text-[11px]"
              >
                <Download className="h-3 w-3" />
                <span>CSV</span>
              </button>
              <button
                type="button"
                onClick={handleExportXlsx}
                className="btn-glass-primary h-7 px-3 text-[11px]"
              >
                <FileSpreadsheet className="h-3 w-3" />
                <span>{isEn ? 'Download .xlsx' : 'Tải Excel (.xlsx)'}</span>
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-md border border-slate-200/80 dark:border-white/[0.08] max-h-[420px]">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-100/95 dark:bg-slate-900/95 z-10">
                <tr>
                  <th className="w-9 border-b border-r border-slate-200/80 dark:border-white/[0.08] px-2 py-1.5 text-center font-mono-tabular text-[11px] text-slate-400">
                    #
                  </th>
                  {table.headers.map((h, cIdx) => (
                    <th
                      key={cIdx}
                      className="border-b border-r border-slate-200/80 dark:border-white/[0.08] p-1 min-w-[120px]"
                    >
                      <input
                        type="text"
                        value={h}
                        onChange={(e) => updateHeader(cIdx, e.target.value)}
                        className="w-full rounded bg-transparent px-1.5 py-1 text-xs font-medium text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-950 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </th>
                  ))}
                  <th className="w-8 border-b border-slate-200/80 dark:border-white/[0.08]" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/60 dark:divide-white/[0.06] bg-white/70 dark:bg-slate-950/50">
                {table.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/80 dark:hover:bg-slate-900/40">
                    <td className="border-r border-slate-200/70 dark:border-white/[0.06] px-2 py-1 text-center font-mono-tabular text-[11px] text-slate-400">
                      {rIdx + 1}
                    </td>
                    {table.headers.map((_, cIdx) => (
                      <td
                        key={cIdx}
                        className="border-r border-slate-200/70 dark:border-white/[0.06] p-1"
                      >
                        <input
                          type="text"
                          value={row[cIdx] ?? ''}
                          onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                          className="w-full rounded bg-transparent px-1.5 py-1 text-xs text-slate-800 dark:text-slate-200 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                        />
                      </td>
                    ))}
                    <td className="px-1 py-1 text-center">
                      <button
                        type="button"
                        onClick={() => deleteRow(rIdx)}
                        className="rounded p-1 text-slate-400 hover:text-red-500"
                        aria-label={isEn ? 'Delete row' : 'Xóa dòng'}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
