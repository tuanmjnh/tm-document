'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  Columns,
  Download,
  Edit3,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Italic,
  List,
  ListOrdered,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  Printer,
  RotateCw,
  Save,
  ShieldCheck,
  Trash2,
  Underline,
  Upload,
  ZoomIn,
  ZoomOut,
  AlertCircle,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import type { SpreadsheetTemplateSheet } from '@/shared/templates/template-engine';
import { saveJob, saveLibraryFile, type LibraryFileRecord } from '@/lib/cache/offline-db';
import { consumePendingViewerFile } from '@/lib/viewer/viewer-handoff';
import { useI18n } from '@/lib/i18n/I18nProvider';

const PdfDirectSignViewer = dynamic(
  () =>
    import('@/components/studio/viewer/PdfDirectSignViewer').then(
      (m) => m.PdfDirectSignViewer
    ),
  {
    ssr: false,
    loading: () => (
      <div className="glass-surface rounded-xl p-6 text-xs text-slate-500">
        Đang khởi tạo trình xem &amp; ký số PDF...
      </div>
    ),
  }
);

export type ViewerKind = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'html' | 'md' | 'json' | 'xml' | 'txt' | 'image';

interface UniversalFileViewerStudioProps {
  libraryFiles: LibraryFileRecord[];
  onDataChanged: () => Promise<void>;
}

function detectViewerKind(filename: string, mime = ''): ViewerKind {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (
    lower.endsWith('.docx') ||
    lower.endsWith('.doc') ||
    mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    mime === 'application/msword'
  ) {
    return 'docx';
  }
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.xml')) return 'xml';
  if (/\.(png|jpe?g|webp|svg|bmp|gif)$/i.test(lower) || mime.startsWith('image/')) return 'image';
  return 'txt';
}

function colIndexToLetter(colIdx: number): string {
  let n = colIdx + 1;
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function parseCellRef(ref: string): { row: number; col: number } | null {
  const m = ref.trim().toUpperCase().match(/^([A-Z]+)(\d+)$/);
  if (!m) return null;
  let col = 0;
  for (let i = 0; i < m[1].length; i++) {
    col = col * 26 + (m[1].charCodeAt(i) - 64);
  }
  return { row: parseInt(m[2], 10) - 1, col: col - 1 };
}

function evaluateSpreadsheetFormula(rawValue: string, grid: string[][]): string {
  const trimmed = rawValue.trim();
  if (!trimmed.startsWith('=')) return rawValue;
  const expr = trimmed.slice(1).trim().toUpperCase();

  const fnMatch = expr.match(/^(SUM|AVERAGE|AVG|COUNT|MIN|MAX)\(([^)]+)\)$/);
  if (!fnMatch) return rawValue;
  const fn = fnMatch[1];
  const arg = fnMatch[2];

  const nums: number[] = [];
  const parts = arg.split(',').map((p) => p.trim());
  for (const part of parts) {
    if (part.includes(':')) {
      const [startStr, endStr] = part.split(':');
      const s = parseCellRef(startStr);
      const e = parseCellRef(endStr);
      if (s && e) {
        const rMin = Math.min(s.row, e.row);
        const rMax = Math.max(s.row, e.row);
        const cMin = Math.min(s.col, e.col);
        const cMax = Math.max(s.col, e.col);
        for (let r = rMin; r <= rMax; r++) {
          for (let c = cMin; c <= cMax; c++) {
            const v = Number(String(grid[r]?.[c] ?? '').replace(/[,\s]/g, ''));
            if (Number.isFinite(v) && String(grid[r]?.[c] ?? '').trim() !== '') {
              nums.push(v);
            }
          }
        }
      }
    } else {
      const cell = parseCellRef(part);
      if (cell) {
        const v = Number(String(grid[cell.row]?.[cell.col] ?? '').replace(/[,\s]/g, ''));
        if (Number.isFinite(v)) nums.push(v);
      } else {
        const direct = Number(part);
        if (Number.isFinite(direct)) nums.push(direct);
      }
    }
  }

  if (nums.length === 0) return '0';
  if (fn === 'SUM') return String(nums.reduce((a, b) => a + b, 0));
  if (fn === 'AVERAGE' || fn === 'AVG')
    return String(Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)));
  if (fn === 'COUNT') return String(nums.length);
  if (fn === 'MIN') return String(Math.min(...nums));
  if (fn === 'MAX') return String(Math.max(...nums));
  return rawValue;
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UniversalFileViewerStudio({
  libraryFiles,
  onDataChanged,
}: UniversalFileViewerStudioProps) {
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const [activeFile, setActiveFile] = useState<File | null>(null);
  const [kind, setKind] = useState<ViewerKind>('pdf');
  const [mode, setMode] = useState<'view' | 'edit'>('view');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Word (.docx) state
  const docxStageRef = useRef<HTMLDivElement | null>(null);
  const docxPreviewRef = useRef<HTMLDivElement | null>(null);
  const richEditRef = useRef<HTMLDivElement | null>(null);
  const [docxEditableHtml, setDocxEditableHtml] = useState<string>('');
  const [docxPrintHtml, setDocxPrintHtml] = useState<string>('');
  const [docxPreviewFallback, setDocxPreviewFallback] = useState(false);
  const [docxNaturalSize, setDocxNaturalSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [docxPageCount, setDocxPageCount] = useState<number>(0);
  const [docxFitMode, setDocxFitMode] = useState<'fit' | 'manual'>('fit');
  const docxFitModeRef = useRef<'fit' | 'manual'>('fit');
  const [docxZoom, setDocxZoom] = useState<number>(1);
  const [docxZoomInput, setDocxZoomInput] = useState<string>('100');

  const applyDocxZoom = useCallback((nextZoom: number, nextFitMode: 'fit' | 'manual' = 'manual') => {
    const clamped = Math.max(0.35, Math.min(2, Number(nextZoom.toFixed(2))));
    docxFitModeRef.current = nextFitMode;
    setDocxFitMode(nextFitMode);
    setDocxZoom(clamped);
    setDocxZoomInput(String(Math.round(clamped * 100)));
  }, []);

  const measureDocxAndFit = useCallback((forceFit?: boolean) => {
    const container = docxPreviewRef.current;
    const stage = docxStageRef.current;
    if (!container) return;
    const wrapper = container.querySelector('.tm-docx-viewer-wrapper') as HTMLElement | null;
    const sections = Array.from(container.querySelectorAll('section.tm-docx-viewer')) as HTMLElement[];
    const maxSectionW = sections.reduce((acc, s) => Math.max(acc, s.offsetWidth, s.scrollWidth), 0);
    const naturalW = Math.max(
      maxSectionW,
      wrapper ? wrapper.scrollWidth : container.scrollWidth
    );
    const naturalH = wrapper ? wrapper.scrollHeight : container.scrollHeight;
    if (naturalW > 0 && naturalH > 0) {
      setDocxNaturalSize((prev) =>
        Math.abs(prev.w - naturalW) > 1 || Math.abs(prev.h - naturalH) > 1
          ? { w: naturalW, h: naturalH }
          : prev
      );
    }
    if (sections.length > 0) {
      setDocxPageCount(sections.length);
    }
    const useFit = forceFit ?? docxFitModeRef.current === 'fit';
    if (useFit && stage && naturalW > 0) {
      const availW = Math.max(280, stage.clientWidth - 40);
      const fitScale = Math.min(1, Math.max(0.35, Number((availW / naturalW).toFixed(2))));
      setDocxZoom(fitScale);
      setDocxZoomInput(String(Math.round(fitScale * 100)));
    }
  }, []);

  // ESC key exits fullscreen cleanly
  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen]);

  // Excel / CSV state
  const [xlsxPrintHtml, setXlsxPrintHtml] = useState<string>('');
  const [sheets, setSheets] = useState<SpreadsheetTemplateSheet[]>([]);
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [selectedCell, setSelectedCell] = useState<{ row: number; col: number }>({
    row: 0,
    col: 0,
  });

  // Text / Code / Markdown / HTML state
  const [textContent, setTextContent] = useState<string>('');
  const [renderedPreviewHtml, setRenderedPreviewHtml] = useState<string>('');
  const [jsonValidMsg, setJsonValidMsg] = useState<string | null>(null);

  // Image state
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imageRotate, setImageRotate] = useState<number>(0);
  const [imageFlipX, setImageFlipX] = useState<boolean>(false);
  const [imageZoom, setImageZoom] = useState<number>(1);

  const recentOpenableFiles = useMemo(
    () => libraryFiles.filter((f) => Boolean(f.blob)).slice(0, 8),
    [libraryFiles]
  );

  const loadFileIntoViewer = useCallback(async (file: File) => {
    setActiveFile(file);
    const detected = detectViewerKind(file.name, file.type);
    setKind(detected);
    setMode(detected === 'txt' || detected === 'json' || detected === 'xml' || detected === 'md' ? 'edit' : 'view');
    setNotice(null);
    setError(null);
    setLoading(true);
    setImageRotate(0);
    setImageFlipX(false);
    setImageZoom(1);

    try {
      if (detected === 'pdf') {
        // PdfDirectSignViewer handles its own rendering
        return;
      }

      if (detected === 'docx') {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        setDocxPrintHtml('');
        setDocxPreviewFallback(false);
        setDocxNaturalSize({ w: 0, h: 0 });
        setDocxPageCount(0);
        docxFitModeRef.current = 'fit';
        setDocxFitMode('fit');

        // Check ZIP signature PK (OOXML .docx)
        const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
        // Check legacy OLE2 binary (.doc Word 97-2003: D0 CF 11 E0)
        const isOle2 =
          bytes.length >= 4 &&
          bytes[0] === 0xd0 &&
          bytes[1] === 0xcf &&
          bytes[2] === 0x11 &&
          bytes[3] === 0xe0;

        if (!isZip) {
          if (isOle2) {
            setDocxEditableHtml('');
            setError(
              'Tệp .doc (định dạng Word 97–2003 nhị phân cũ) chưa hỗ trợ mở trực tiếp trên trình duyệt. Hãy mở bằng Microsoft Word / Google Docs / LibreOffice và lưu lại dưới dạng .docx để xem chuẩn In gốc và sửa trực tiếp.'
            );
            return;
          }

          // Many .doc exports from web portals / accounting tools are actually HTML or plain text
          const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes).trim();
          if (/<(html|body|table|p|div|meta|!doctype)/i.test(decoded.slice(0, 600))) {
            const DOMPurify = (await import('dompurify')).default;
            setDocxEditableHtml(DOMPurify.sanitize(decoded));
            setDocxPreviewFallback(true);
            return;
          }

          setDocxEditableHtml('');
          setError(
            'Không nhận diện được cấu trúc Word (.docx) hợp lệ trong tệp này. Vui lòng lưu lại dưới dạng .docx chuẩn OOXML và thử mở lại.'
          );
          return;
        }

        // Extract editable HTML via mammoth (non-blocking if mammoth encounters unusual OOXML)
        try {
          const mammothMod = await import('mammoth');
          const convertToHtml = mammothMod.convertToHtml ?? mammothMod.default?.convertToHtml;
          if (typeof convertToHtml === 'function') {
            const extracted = await convertToHtml({ arrayBuffer: buf.slice(0) });
            const DOMPurify = (await import('dompurify')).default;
            setDocxEditableHtml(DOMPurify.sanitize(extracted.value || '<p></p>'));
          } else {
            setDocxEditableHtml('<p></p>');
          }
        } catch {
          setDocxEditableHtml('<p></p>');
        }
        return;
      }

      if (detected === 'xlsx') {
        const [{ renderXlsxToPrintHtml }, { readXlsxSheets }] = await Promise.all([
          import('@/shared/excel/xlsx-print-html'),
          import('@/shared/excel/excel-tools'),
        ]);
        const buf = await file.arrayBuffer();
        const rendered = await renderXlsxToPrintHtml(buf.slice(0), file.name);
        setXlsxPrintHtml(rendered.fullHtml);
        const parsedSheets = await readXlsxSheets(new Uint8Array(buf));
        setSheets(
          parsedSheets.length > 0
            ? parsedSheets
            : [{ name: 'Sheet1', rows: [['Cột 1', 'Cột 2', 'Cột 3'], ['', '', '']] }]
        );
        setActiveSheetIdx(0);
        setSelectedCell({ row: 0, col: 0 });
        return;
      }

      if (detected === 'csv') {
        const [{ parseCsvRows }, { buildPrintFidelityHtmlForSource }] = await Promise.all([
          import('@/shared/excel/excel-tools'),
          import('@/lib/convert/print-fidelity-engine'),
        ]);
        const txt = await file.text();
        setTextContent(txt);
        const rows = parseCsvRows(txt);
        const safeRows = rows.length > 0 ? rows : [['Cột 1', 'Cột 2', 'Cột 3'], ['', '', '']];
        setSheets([{ name: file.name.replace(/\.csv$/i, '') || 'CSV', rows: safeRows }]);
        setActiveSheetIdx(0);
        setSelectedCell({ row: 0, col: 0 });
        const printRes = await buildPrintFidelityHtmlForSource({
          file,
          text: txt,
          format: 'csv',
          title: file.name,
        });
        setXlsxPrintHtml(printRes.html);
        return;
      }

      if (detected === 'image') {
        const url = URL.createObjectURL(file);
        setImageUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
        return;
      }

      // Text / Markdown / HTML / JSON / XML
      const txt = await file.text();
      setTextContent(txt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở tệp này để xem trực tiếp.');
    } finally {
      setLoading(false);
    }
  }, []);

  // Render exact Word Print-Fidelity DOM with docx-preview AFTER loading completes & ref is mounted
  useEffect(() => {
    if (loading || !activeFile || kind !== 'docx' || mode !== 'view' || docxPreviewFallback) return;
    let cancelled = false;
    (async () => {
      const container = docxPreviewRef.current;
      if (!container) return;
      container.innerHTML = '';
      try {
        const buf = await activeFile.arrayBuffer();
        if (cancelled) return;
        const bytes = new Uint8Array(buf);
        if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
          return;
        }
        const docxPreviewMod = await import('docx-preview');
        const renderAsync =
          docxPreviewMod.renderAsync ??
          (docxPreviewMod as unknown as { default?: { renderAsync?: typeof docxPreviewMod.renderAsync } })
            .default?.renderAsync;
        if (typeof renderAsync !== 'function') {
          throw new Error('docx-preview renderAsync unavailable');
        }
        await renderAsync(buf, container, undefined, {
          className: 'tm-docx-viewer',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          useBase64URL: true,
        });
        if (!cancelled) {
          // Inject unlayered CSS override AFTER docx-preview's unlayered <style>
          // (Tailwind @layer utilities loses cascade priority to unlayered <style> tags)
          const overrideStyle = document.createElement('style');
          overrideStyle.setAttribute('data-tm-docx-override', '1');
          overrideStyle.textContent = `
            .tm-docx-viewer-wrapper {
              background: transparent !important;
              padding: 0 !important;
              width: max-content !important;
              display: flex !important;
              flex-direction: column !important;
              align-items: center !important;
              gap: 24px !important;
            }
            .tm-docx-viewer-wrapper > section.tm-docx-viewer {
              background: #ffffff !important;
              box-shadow: 0 6px 24px rgba(15, 23, 42, 0.16) !important;
              margin-bottom: 0 !important;
              height: auto !important;
              overflow: visible !important;
              box-sizing: border-box !important;
            }
            section.tm-docx-viewer table {
              max-width: 100% !important;
              box-sizing: border-box !important;
            }
            section.tm-docx-viewer td,
            section.tm-docx-viewer th {
              overflow-wrap: break-word !important;
              word-break: break-word !important;
              min-width: 0 !important;
            }
            section.tm-docx-viewer img {
              max-width: 100% !important;
              height: auto !important;
            }
          `;
          container.appendChild(overrideStyle);

          // Fit any overflowing Word tables cleanly inside their page's printable margins
          const sections = Array.from(
            container.querySelectorAll('section.tm-docx-viewer')
          ) as HTMLElement[];
          for (const sec of sections) {
            const secCs = window.getComputedStyle(sec);
            const padL = parseFloat(secCs.paddingLeft) || 0;
            const padR = parseFloat(secCs.paddingRight) || 0;
            const printableW = Math.max(200, sec.clientWidth - padL - padR);
            const secRightEdge = sec.getBoundingClientRect().right - padR;

            const tables = Array.from(sec.querySelectorAll('table')) as HTMLTableElement[];
            for (const tbl of tables) {
              if (tbl.parentElement?.closest('table')) continue;
              const tblCs = window.getComputedStyle(tbl);
              const tblMarginLeft = parseFloat(tblCs.marginLeft) || 0;
              const tblRect = tbl.getBoundingClientRect();
              const overflowsRight =
                tbl.scrollWidth > printableW + 2 ||
                tblRect.width > printableW + 2 ||
                tblRect.right > secRightEdge + 2 ||
                tblMarginLeft < -1;

              if (overflowsRight) {
                if (tblMarginLeft < 0) tbl.style.marginLeft = '0px';
                const cols = Array.from(tbl.querySelectorAll(':scope > colgroup > col')) as HTMLElement[];
                if (cols.length > 0) {
                  const rawWidths = cols.map((c) => {
                    const rectW = c.getBoundingClientRect().width;
                    const inlineW = parseFloat(c.style.width) || 0;
                    return rectW > 4 ? rectW : inlineW > 0 ? inlineW : 60;
                  });
                  const sumW = rawWidths.reduce((a, b) => a + b, 0);
                  if (sumW > 0) {
                    cols.forEach((c, idx) => {
                      c.style.width = `${((rawWidths[idx] / sumW) * 100).toFixed(2)}%`;
                    });
                  }
                }
                const cells = Array.from(tbl.querySelectorAll('td, th')) as HTMLElement[];
                for (const cell of cells) {
                  cell.style.width = 'auto';
                  cell.style.minWidth = '0';
                }
                tbl.style.width = '100%';
                tbl.style.maxWidth = '100%';
                tbl.style.tableLayout = 'fixed';

                // Secondary safety pass for very dense multi-column tables
                if (tbl.scrollWidth > printableW + 2) {
                  const ratio = printableW / tbl.scrollWidth;
                  tbl.style.fontSize = `${Math.max(72, Math.floor(ratio * 96))}%`;
                }
              }
            }
          }

          const hasVisibleDom =
            (container.textContent?.trim().length ?? 0) > 0 ||
            container.querySelectorAll('img,svg,table,canvas').length > 0;
          if (!hasVisibleDom && docxEditableHtml && docxEditableHtml !== '<p></p>') {
            setDocxPreviewFallback(true);
          } else {
            setDocxPreviewFallback(false);
            docxFitModeRef.current = 'fit';
            setDocxFitMode('fit');
            window.requestAnimationFrame(() => {
              if (!cancelled) measureDocxAndFit(true);
            });
            window.setTimeout(() => {
              if (!cancelled) measureDocxAndFit(true);
            }, 180);
          }
        }
      } catch {
        if (!cancelled) {
          // Graceful fallback to clean HTML preview so Word document is still readable immediately
          setDocxPreviewFallback(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeFile, kind, mode, loading, docxPreviewFallback, docxEditableHtml, measureDocxAndFit]);

  // Re-measure & re-fit DOCX pages on container resize or fullscreen toggle
  useEffect(() => {
    if (loading || kind !== 'docx' || mode !== 'view' || docxPreviewFallback) return;
    const stage = docxStageRef.current;
    const preview = docxPreviewRef.current;
    if (!stage || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => {
      measureDocxAndFit();
    });
    ro.observe(stage);
    if (preview) ro.observe(preview);
    return () => ro.disconnect();
  }, [loading, kind, mode, docxPreviewFallback, isFullscreen, measureDocxAndFit]);

  // Sync rich HTML into contentEditable when switching Word into edit mode
  useEffect(() => {
    if (!loading && kind === 'docx' && mode === 'edit' && richEditRef.current) {
      richEditRef.current.innerHTML = docxEditableHtml || '<p></p>';
    }
  }, [kind, mode, docxEditableHtml, loading]);

  // Auto-load any staged file handed off from Bidding Tracker or other workspace modules
  useEffect(() => {
    let active = true;
    consumePendingViewerFile()
      .then((staged) => {
        if (!active || !staged) return;
        void loadFileIntoViewer(staged.file);
        if (staged.sourceLabel) {
          setNotice(
            isEn
              ? `Opened "${staged.sourceLabel}" for viewing / signing.`
              : `Đã mở "${staged.sourceLabel}" để xem và ký số.`
          );
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isEn, loadFileIntoViewer]);

  // Live preview for Markdown / HTML / JSON
  useEffect(() => {
    if (kind !== 'md' && kind !== 'html' && kind !== 'json') return;
    let cancelled = false;
    (async () => {
      try {
        if (kind === 'md') {
          const { marked } = await import('marked');
          const DOMPurify = (await import('dompurify')).default;
          const html = await marked.parse(textContent || '', { gfm: true, breaks: true });
          if (!cancelled) setRenderedPreviewHtml(DOMPurify.sanitize(String(html)));
        } else if (kind === 'html') {
          const DOMPurify = (await import('dompurify')).default;
          if (!cancelled) setRenderedPreviewHtml(DOMPurify.sanitize(textContent || ''));
        } else if (kind === 'json') {
          try {
            JSON.parse(textContent);
            if (!cancelled) setJsonValidMsg('JSON hợp lệ');
          } catch (e) {
            if (!cancelled)
              setJsonValidMsg(e instanceof Error ? `Lỗi JSON: ${e.message}` : 'JSON chưa hợp lệ');
          }
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind, textContent]);

  // Cleanup image object URL on unmount
  useEffect(() => {
    return () => {
      if (imageUrl) URL.revokeObjectURL(imageUrl);
    };
  }, [imageUrl]);

  const activeSheet = sheets[activeSheetIdx];

  // Build rectangular grid for spreadsheet editing
  const activeGrid: string[][] = useMemo(() => {
    if (!activeSheet) return [];
    const colCount = Math.max(...activeSheet.rows.map((r) => r.length), 1);
    const padRow = (r: string[]) =>
      Array.from({ length: colCount }, (_, idx) => String(r[idx] ?? ''));
    return activeSheet.rows.map(padRow);
  }, [activeSheet]);

  const updateSheetCell = (gridRow: number, colIdx: number, value: string) => {
    setSheets((prev) =>
      prev.map((sh, idx) => {
        if (idx !== activeSheetIdx) return sh;
        const nextRows = sh.rows.map((r) => [...r]);
        while (nextRows.length <= gridRow) nextRows.push([]);
        while (nextRows[gridRow].length <= colIdx) nextRows[gridRow].push('');
        nextRows[gridRow][colIdx] = value;
        return { ...sh, rows: nextRows };
      })
    );
  };

  const addSheetRow = () => {
    setSheets((prev) =>
      prev.map((sh, idx) => {
        if (idx !== activeSheetIdx) return sh;
        const cols = Math.max(...sh.rows.map((r) => r.length), 1);
        return { ...sh, rows: [...sh.rows, Array(cols).fill('')] };
      })
    );
  };

  const addSheetColumn = () => {
    setSheets((prev) =>
      prev.map((sh, idx) => {
        if (idx !== activeSheetIdx) return sh;
        const cols = Math.max(...sh.rows.map((r) => r.length), 1);
        const nextRows = sh.rows.map((r, rIdx) => {
          const padded = Array.from({ length: cols }, (_, c) => String(r[c] ?? ''));
          return [...padded, rIdx === 0 ? `Cột ${cols + 1}` : ''];
        });
        return { ...sh, rows: nextRows };
      })
    );
  };

  const deleteSelectedRow = () => {
    if (selectedCell.row === 0) return; // keep header row
    setSheets((prev) =>
      prev.map((sh, idx) =>
        idx !== activeSheetIdx
          ? sh
          : { ...sh, rows: sh.rows.filter((_, rIdx) => rIdx !== selectedCell.row) }
      )
    );
    setSelectedCell((c) => ({ ...c, row: Math.max(0, c.row - 1) }));
  };

  const saveBlobToLibraryAndDownload = async (
    blob: Blob,
    filename: string,
    format: string,
    label: string
  ) => {
    const saved = await saveLibraryFile({
      root: 'output',
      folder: 'Viewer Edited',
      name: filename,
      mime: blob.type || 'application/octet-stream',
      size: blob.size,
      format,
      blob,
    });
    await saveJob({
      id: `job-viewer-${Date.now()}`,
      opId: 'viewer.save',
      label,
      runtime: 'browser',
      status: 'completed',
      progress: 100,
      inputSummary: activeFile?.name || filename,
      outputSummary: filename,
      artifactFileId: saved.id,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });
    await onDataChanged();
    triggerDownload(blob, filename);
  };

  // Save edited Word (.docx)
  const handleSaveEditedDocx = async () => {
    if (!activeFile) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const [{ parseTextToDocModel }, { renderDocModel }] = await Promise.all([
        import('@/shared/engine/parsers'),
        import('@/shared/engine/renderers'),
      ]);
      const currentHtml = richEditRef.current?.innerHTML ?? docxEditableHtml;
      setDocxEditableHtml(currentHtml);
      const model = await parseTextToDocModel(currentHtml, 'html', activeFile.name);
      const rendered = await renderDocModel(model, 'docx');
      const outName = activeFile.name.replace(/\.docx$/i, '') + '-edited.docx';
      await saveBlobToLibraryAndDownload(rendered.blob, outName, 'docx', `Sửa trực tiếp Word: ${outName}`);
      setActiveFile(new File([rendered.blob], outName, { type: rendered.mime }));
      setNotice(`Đã lưu tệp Word "${outName}" vào Thư viện và tải xuống.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu tệp Word.');
    } finally {
      setSaving(false);
    }
  };

  // Save edited Excel (.xlsx) or CSV
  const handleSaveEditedSpreadsheet = async (outKind: 'xlsx' | 'csv') => {
    if (!activeFile || sheets.length === 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const base = activeFile.name.replace(/\.(xlsx|csv)$/i, '');
      // Evaluate formulas cleanly before saving values
      const evaluatedSheets: SpreadsheetTemplateSheet[] = sheets.map((sh) => ({
        ...sh,
        rows: sh.rows.map((row) =>
          row.map((cell) =>
            cell.trim().startsWith('=') ? evaluateSpreadsheetFormula(cell, sh.rows) : cell
          )
        ),
      }));

      if (outKind === 'xlsx') {
        const [{ exportSheetsToXlsx }, { renderXlsxToPrintHtml }] = await Promise.all([
          import('@/shared/excel/excel-tools'),
          import('@/shared/excel/xlsx-print-html'),
        ]);
        const blob = await exportSheetsToXlsx(evaluatedSheets);
        const outName = `${base}-edited.xlsx`;
        await saveBlobToLibraryAndDownload(blob, outName, 'xlsx', `Sửa trực tiếp Excel: ${outName}`);
        const buf = await blob.arrayBuffer();
        const refreshed = await renderXlsxToPrintHtml(buf, outName);
        setXlsxPrintHtml(refreshed.fullHtml);
        setActiveFile(new File([blob], outName, { type: blob.type }));
        setNotice(`Đã lưu bảng tính "${outName}" vào Thư viện và tải xuống.`);
      } else {
        const { exportSheetToCsv } = await import('@/shared/excel/excel-tools');
        const blob = exportSheetToCsv(evaluatedSheets[activeSheetIdx] || evaluatedSheets[0]);
        const outName = `${base}-edited.csv`;
        await saveBlobToLibraryAndDownload(blob, outName, 'csv', `Xuất CSV: ${outName}`);
        setNotice(`Đã lưu tệp CSV "${outName}" vào Thư viện và tải xuống.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu bảng tính.');
    } finally {
      setSaving(false);
    }
  };

  // Save edited Text / HTML / MD / JSON / XML
  const handleSaveTextFile = async () => {
    if (!activeFile) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const mimeMap: Record<string, string> = {
        html: 'text/html;charset=utf-8',
        md: 'text/markdown;charset=utf-8',
        json: 'application/json;charset=utf-8',
        xml: 'application/xml;charset=utf-8',
        txt: 'text/plain;charset=utf-8',
      };
      const blob = new Blob([textContent], { type: mimeMap[kind] || 'text/plain;charset=utf-8' });
      const outName = activeFile.name;
      await saveBlobToLibraryAndDownload(blob, outName, kind, `Sửa trực tiếp ${kind.toUpperCase()}: ${outName}`);
      setActiveFile(new File([blob], outName, { type: blob.type }));
      setNotice(`Đã lưu tệp "${outName}" vào Thư viện và tải xuống.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu tệp văn bản.');
    } finally {
      setSaving(false);
    }
  };

  // Export current file to Print-Fidelity PDF
  const handleExportCurrentToPdf = async () => {
    if (!activeFile) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      if (kind === 'image') {
        const { imagesToPdf } = await import('@/shared/engine/pdf-tools');
        const res = await imagesToPdf([activeFile], 'portrait');
        const outName = activeFile.name.replace(/\.[^.]+$/, '') + '.pdf';
        await saveBlobToLibraryAndDownload(res.blob, outName, 'pdf', `Xuất PDF từ ảnh: ${outName}`);
        setNotice(`Đã xuất "${outName}" chuẩn in và lưu vào Thư viện.`);
        return;
      }
      const { convertFileToPdfPrintFidelity, renderHtmlToPrintFidelityPdf } = await import(
        '@/lib/convert/print-fidelity-engine'
      );
      if (kind === 'docx' && mode === 'edit' && richEditRef.current) {
        const pdfBlob = await renderHtmlToPrintFidelityPdf(
          richEditRef.current.innerHTML,
          activeFile.name
        );
        const outName = activeFile.name.replace(/\.docx$/i, '') + '.pdf';
        await saveBlobToLibraryAndDownload(pdfBlob, outName, 'pdf', `Xuất PDF từ Word: ${outName}`);
        setNotice(`Đã xuất "${outName}" chuẩn In gốc.`);
        return;
      }
      if (kind === 'html' || kind === 'md' || kind === 'json' || kind === 'xml' || kind === 'txt') {
        const updatedFile = new File([textContent], activeFile.name, { type: activeFile.type });
        const rendered = await convertFileToPdfPrintFidelity(updatedFile);
        await saveBlobToLibraryAndDownload(
          rendered.blob,
          rendered.filename,
          'pdf',
          `Xuất PDF chuẩn In gốc: ${rendered.filename}`
        );
        setNotice(`Đã xuất "${rendered.filename}" chuẩn In gốc.`);
        return;
      }
      const rendered = await convertFileToPdfPrintFidelity(activeFile);
      await saveBlobToLibraryAndDownload(
        rendered.blob,
        rendered.filename,
        'pdf',
        `Xuất PDF chuẩn In gốc: ${rendered.filename}`
      );
      setNotice(`Đã xuất "${rendered.filename}" chuẩn In gốc và lưu vào Thư viện.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xuất PDF.');
    } finally {
      setSaving(false);
    }
  };

  const handleNativePrint = async () => {
    if (!activeFile) return;
    try {
      const { buildPrintFidelityHtmlForSource, openNativePrintDialogForHtml } = await import(
        '@/lib/convert/print-fidelity-engine'
      );
      if (kind === 'docx' && docxPrintHtml) {
        openNativePrintDialogForHtml(docxPrintHtml);
        return;
      }
      if ((kind === 'xlsx' || kind === 'csv') && xlsxPrintHtml) {
        openNativePrintDialogForHtml(xlsxPrintHtml);
        return;
      }
      const printRes = await buildPrintFidelityHtmlForSource(
        kind === 'html' || kind === 'md' || kind === 'json' || kind === 'xml' || kind === 'txt'
          ? { text: textContent, format: kind, title: activeFile.name }
          : { file: activeFile, format: kind === 'image' ? 'txt' : kind, title: activeFile.name }
      );
      openNativePrintDialogForHtml(printRes.html);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở hộp thoại in.');
    }
  };

  const handleDownloadTransformedImage = async () => {
    if (!activeFile || !imageUrl) return;
    const img = new window.Image();
    img.src = imageUrl;
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Không thể đọc ảnh.'));
    });
    const rad = (imageRotate * Math.PI) / 180;
    const swap = imageRotate % 180 !== 0;
    const canvas = document.createElement('canvas');
    canvas.width = swap ? img.naturalHeight : img.naturalWidth;
    canvas.height = swap ? img.naturalWidth : img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.scale(imageFlipX ? -1 : 1, 1);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
    if (blob) {
      const outName = activeFile.name.replace(/\.[^.]+$/, '') + '-edited.png';
      await saveBlobToLibraryAndDownload(blob, outName, 'png', `Chỉnh sửa ảnh: ${outName}`);
      setNotice(`Đã lưu ảnh "${outName}".`);
    }
  };

  const execRichCmd = (cmd: string, value?: string) => {
    richEditRef.current?.focus();
    document.execCommand(cmd, false, value);
  };

  return (
    <div
      className={
        isFullscreen
          ? 'fixed inset-0 z-50 bg-slate-100/95 dark:bg-slate-950/95 backdrop-blur-md p-3 sm:p-4 overflow-auto flex flex-col gap-3'
          : 'space-y-4'
      }
    >
      {/* Header Strip (hidden in fullscreen when a file is open to maximize workspace) */}
      {(!isFullscreen || !activeFile) && (
        <div className="glass-surface rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2">
              <Eye className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <h1 className="text-sm sm:text-base font-medium text-slate-900 dark:text-slate-100 truncate">
                {isEn
                  ? 'Direct Multi-Format Viewer, Live Editor & PDF Digital Signer'
                  : 'Trình Xem, Sửa Trực Tiếp & Ký Số PDF (USB Token / .p12)'}
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isEn
                ? 'Open PDF, Word, Excel, CSV, HTML, Markdown, JSON, XML, TXT or Images directly — edit inline and sign PDFs locally.'
                : 'Mở trực tiếp PDF, Word (.docx), Excel (.xlsx), CSV, HTML, Markdown, JSON, XML, TXT và Ảnh — hỗ trợ sửa trực tiếp, xuất PDF chuẩn In gốc và ký số USB Token / chứng thư .p12.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="btn-glass-primary h-8 px-3 cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>{activeFile ? 'Mở tệp khác' : 'Chọn tệp từ máy'}</span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xlsx,.csv,.html,.htm,.md,.markdown,.json,.xml,.txt,.png,.jpg,.jpeg,.webp,.svg,.bmp"
                className="sr-only"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) void loadFileIntoViewer(picked);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      )}

      {/* Empty Dropzone + Quick Open From Library */}
      {!activeFile && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragOver(true);
            }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragOver(false);
              const f = e.dataTransfer.files?.[0];
              if (f) void loadFileIntoViewer(f);
            }}
            className={`lg:col-span-7 glass-surface rounded-xl border-2 border-dashed p-10 flex flex-col items-center justify-center text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                : 'border-slate-300/80 dark:border-slate-700 hover:border-blue-500'
            }`}
          >
            <Upload className="h-8 w-8 text-blue-600 dark:text-blue-400 mb-3" />
            <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
              Kéo thả bất kỳ tệp tài liệu nào vào đây để xem &amp; sửa trực tiếp
            </h2>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 max-w-md">
              Hỗ trợ <strong>PDF</strong> (xem trực tiếp + ký số USB Token / .p12 + chèn sửa),{' '}
              <strong>Word (.docx)</strong>, <strong>Excel (.xlsx / .csv)</strong>,{' '}
              <strong>HTML / Markdown / JSON / XML / TXT</strong> và <strong>Ảnh</strong>. 100% xử lý cục bộ trên máy bạn.
            </p>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.xlsx,.csv,.html,.htm,.md,.markdown,.json,.xml,.txt,.png,.jpg,.jpeg,.webp,.svg,.bmp"
              className="sr-only"
              onChange={(e) => {
                const picked = e.target.files?.[0];
                if (picked) void loadFileIntoViewer(picked);
                e.target.value = '';
              }}
            />
          </label>

          <div className="lg:col-span-5 glass-surface rounded-xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100">
                Mở nhanh từ Thư viện đã lưu
              </h2>
            </div>

            {recentOpenableFiles.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
                Chưa có tệp nào trong Thư viện cục bộ. Hãy kéo thả tệp ở khung bên trái để bắt đầu.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] max-h-64 overflow-y-auto">
                {recentOpenableFiles.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (!item.blob) return;
                      const f = new File([item.blob], item.name, { type: item.mime });
                      void loadFileIntoViewer(f);
                    }}
                    className="w-full py-2 px-2 flex items-center justify-between gap-2 text-left hover:bg-slate-100/80 dark:hover:bg-slate-800/50 rounded-md transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs text-slate-800 dark:text-slate-200 truncate">
                        {item.name}
                      </p>
                      <p className="font-mono-tabular text-[11px] text-slate-500">
                        {item.format.toUpperCase()} · {formatBytes(item.size)}
                      </p>
                    </div>
                    <span className="btn-glass h-7 px-2 text-[11px] shrink-0">Mở</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Active File Action Bar */}
      {activeFile && (
        <div className="glass-surface rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {kind === 'pdf' ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : kind === 'xlsx' || kind === 'csv' ? (
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : kind === 'image' ? (
              <ImageIcon className="h-4 w-4 text-blue-600 shrink-0" />
            ) : kind === 'docx' ? (
              <FileText className="h-4 w-4 text-blue-600 shrink-0" />
            ) : (
              <FileCode2 className="h-4 w-4 text-indigo-600 shrink-0" />
            )}
            <span className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate max-w-[260px] sm:max-w-[420px]">
              {activeFile.name}
            </span>
            <span className="font-mono-tabular text-[11px] text-slate-500">
              {kind.toUpperCase()} · {formatBytes(activeFile.size)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(kind === 'docx' || kind === 'xlsx' || kind === 'csv') && (
              <div className="inline-flex rounded-md border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-100/70 dark:bg-slate-900/70">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className={`h-7 px-2.5 rounded text-xs font-normal inline-flex items-center gap-1 transition-colors ${
                    mode === 'view'
                      ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>Xem chuẩn In gốc</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  className={`h-7 px-2.5 rounded text-xs font-normal inline-flex items-center gap-1 transition-colors ${
                    mode === 'edit'
                      ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Sửa trực tiếp</span>
                </button>
              </div>
            )}

            {kind !== 'pdf' && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleNativePrint}
                  className="btn-glass h-7 px-2.5"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>In</span>
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleExportCurrentToPdf}
                  className="btn-glass h-7 px-2.5"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>Xuất PDF</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="btn-glass h-7 px-2.5"
              title={isFullscreen ? 'Thu nhỏ màn hình (ESC)' : 'Mở chế độ Toàn màn hình'}
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="h-3.5 w-3.5" />
                  <span>Thoát toàn màn hình</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3.5 w-3.5" />
                  <span>Toàn màn hình</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveFile(null);
                setIsFullscreen(false);
                setNotice(null);
                setError(null);
              }}
              className="btn-glass-ghost h-7 px-2 text-slate-500"
            >
              Đóng tệp
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-50/80 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="rounded-md border border-red-500/30 bg-red-50/80 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
          <span>{error}</span>
        </div>
      )}

      {loading && (
        <div className="glass-surface rounded-xl p-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Đang nạp tệp tài liệu...
        </div>
      )}

      {/* 1. PDF DIRECT VIEWER & DIGITAL SIGNER */}
      {!loading && activeFile && kind === 'pdf' && (
        <PdfDirectSignViewer
          file={activeFile}
          fullscreen={isFullscreen}
          onFileUpdated={(nextFile) => setActiveFile(nextFile)}
          onDataChanged={onDataChanged}
        />
      )}

      {/* 2. WORD (.DOCX) PRINT-FIDELITY VIEWER & DIRECT RICH EDITOR */}
      {!loading && activeFile && kind === 'docx' && (
        <div className="glass-surface rounded-xl overflow-hidden">
          {mode === 'view' ? (
            <div>
              {/* Word Full-Page Zoom Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                  <span className="font-mono-tabular">
                    {docxPageCount > 0 ? `${docxPageCount} trang` : 'Bản xem chuẩn trang in Word'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyDocxZoom(docxZoom - 0.1, 'manual')}
                    className="btn-glass h-7 w-7 p-0"
                    aria-label="Thu nhỏ trang Word"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="range"
                    min={40}
                    max={200}
                    step={5}
                    value={Math.round(docxZoom * 100)}
                    onChange={(e) => applyDocxZoom(Number(e.target.value) / 100, 'manual')}
                    aria-label="Thanh kéo thu phóng Word"
                    className="w-20 sm:w-28 accent-blue-600 cursor-pointer"
                  />
                  <div className="inline-flex items-center rounded-md border border-slate-200/90 dark:border-white/[0.1] bg-white/85 dark:bg-slate-950/75 px-1.5 h-7">
                    <input
                      type="number"
                      min={35}
                      max={200}
                      value={docxZoomInput}
                      onChange={(e) => {
                        setDocxZoomInput(e.target.value);
                        const num = Number(e.target.value);
                        if (Number.isFinite(num) && num >= 35 && num <= 200) {
                          docxFitModeRef.current = 'manual';
                          setDocxFitMode('manual');
                          setDocxZoom(Number((num / 100).toFixed(2)));
                        }
                      }}
                      onBlur={() => {
                        const num = Number(docxZoomInput);
                        if (!Number.isFinite(num) || num < 35 || num > 200) {
                          setDocxZoomInput(String(Math.round(docxZoom * 100)));
                        } else {
                          applyDocxZoom(num / 100, 'manual');
                        }
                      }}
                      aria-label="Nhập phần trăm thu phóng Word"
                      className="w-10 bg-transparent text-right font-mono-tabular text-xs text-slate-800 dark:text-slate-100 outline-none"
                    />
                    <span className="text-[11px] text-slate-400 ml-0.5">%</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => applyDocxZoom(docxZoom + 0.1, 'manual')}
                    className="btn-glass h-7 w-7 p-0"
                    aria-label="Phóng to trang Word"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      docxFitModeRef.current = 'fit';
                      setDocxFitMode('fit');
                      measureDocxAndFit(true);
                    }}
                    className={`btn-glass h-7 px-2 text-[11px] ${
                      docxFitMode === 'fit'
                        ? 'border-blue-500/45 text-blue-700 dark:text-blue-300'
                        : ''
                    }`}
                  >
                    Vừa trang
                  </button>
                  <button
                    type="button"
                    onClick={() => applyDocxZoom(1, 'manual')}
                    className={`btn-glass h-7 px-2 text-[11px] ${
                      docxFitMode === 'manual' && Math.round(docxZoom * 100) === 100
                        ? 'border-blue-500/45 text-blue-700 dark:text-blue-300'
                        : ''
                    }`}
                  >
                    100%
                  </button>
                </div>
              </div>

              <div
                ref={docxStageRef}
                className={`bg-slate-200/75 dark:bg-slate-950/75 p-4 sm:p-6 overflow-auto ${
                  isFullscreen ? 'h-[calc(100vh-185px)]' : 'h-[76vh]'
                }`}
              >
                {docxPreviewFallback ? (
                  <div
                    className="mx-auto max-w-[210mm] min-h-[260mm] bg-white text-slate-900 shadow-lg p-8 sm:p-12 prose prose-sm max-w-none [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5"
                    dangerouslySetInnerHTML={{ __html: docxEditableHtml }}
                  />
                ) : (
                  <div
                    style={{
                      width:
                        docxNaturalSize.w > 0
                          ? `${Math.ceil(docxNaturalSize.w * docxZoom)}px`
                          : 'auto',
                      height:
                        docxNaturalSize.h > 0
                          ? `${Math.ceil(docxNaturalSize.h * docxZoom)}px`
                          : 'auto',
                    }}
                    className="mx-auto relative"
                  >
                    <div
                      ref={docxPreviewRef}
                      style={{
                        transform: docxZoom !== 1 ? `scale(${docxZoom})` : undefined,
                        transformOrigin: 'top left',
                        width: docxNaturalSize.w > 0 ? `${docxNaturalSize.w}px` : 'max-content',
                      }}
                      className="text-slate-900 [&_.tm-docx-viewer-wrapper]:bg-transparent [&_.tm-docx-viewer-wrapper]:p-0 [&_.tm-docx-viewer-wrapper]:w-max [&_.tm-docx-viewer-wrapper]:items-center [&_.tm-docx-viewer-wrapper>section]:shadow-lg [&_.tm-docx-viewer-wrapper>section]:overflow-visible [&_.tm-docx-viewer-wrapper>section]:h-auto"
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div>
              {/* Rich Text Formatting Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => execRichCmd('bold')}
                    className="btn-glass h-7 w-7 p-0"
                    title="In đậm"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('italic')}
                    className="btn-glass h-7 w-7 p-0"
                    title="In nghiêng"
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('underline')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Gạch chân"
                  >
                    <Underline className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-1" />
                  <button
                    type="button"
                    onClick={() => execRichCmd('justifyLeft')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Căn trái"
                  >
                    <AlignLeft className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('justifyCenter')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Căn giữa"
                  >
                    <AlignCenter className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('justifyRight')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Căn phải"
                  >
                    <AlignRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('justifyFull')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Căn đều"
                  >
                    <AlignJustify className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-px h-4 bg-slate-300 dark:bg-slate-700 mx-1" />
                  <button
                    type="button"
                    onClick={() => execRichCmd('insertUnorderedList')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Danh sách chấm"
                  >
                    <List className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => execRichCmd('insertOrderedList')}
                    className="btn-glass h-7 w-7 p-0"
                    title="Danh sách số"
                  >
                    <ListOrdered className="h-3.5 w-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveEditedDocx}
                  className="btn-glass-primary h-7 px-3"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>Lưu tệp .docx mới</span>
                </button>
              </div>

              <div
                className={`bg-slate-100/80 dark:bg-slate-950/60 p-4 sm:p-6 overflow-auto ${
                  isFullscreen ? 'h-[calc(100vh-185px)]' : 'max-h-[72vh]'
                }`}
              >
                <div
                  ref={richEditRef}
                  contentEditable
                  suppressContentEditableWarning
                  className="mx-auto max-w-[210mm] min-h-[260mm] bg-white text-slate-900 shadow-md p-8 sm:p-12 outline-none prose prose-sm max-w-none [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-300 [&_th]:p-1.5"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. EXCEL / CSV PRINT-FIDELITY VIEWER & LIVE SPREADSHEET EDITOR */}
      {!loading && activeFile && (kind === 'xlsx' || kind === 'csv') && (
        <div className="glass-surface rounded-xl overflow-hidden">
          {mode === 'view' ? (
            <iframe
              title="Xem trước bảng tính chuẩn In gốc"
              sandbox="allow-same-origin"
              srcDoc={xlsxPrintHtml}
              className={`w-full bg-white border-0 ${
                isFullscreen ? 'h-[calc(100vh-140px)]' : 'h-[74vh]'
              }`}
            />
          ) : (
            <div className="flex flex-col">
              {/* Spreadsheet Toolbar & Formula Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={addSheetRow} className="btn-glass h-7 px-2">
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm hàng</span>
                  </button>
                  <button type="button" onClick={addSheetColumn} className="btn-glass h-7 px-2">
                    <Columns className="h-3.5 w-3.5" />
                    <span>Thêm cột</span>
                  </button>
                  <button
                    type="button"
                    disabled={selectedCell.row === 0}
                    onClick={deleteSelectedRow}
                    className="btn-glass h-7 px-2 text-red-600 dark:text-red-400 disabled:opacity-40"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Xóa hàng</span>
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveEditedSpreadsheet('csv')}
                    className="btn-glass h-7 px-2.5"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Lưu .csv</span>
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSaveEditedSpreadsheet('xlsx')}
                    className="btn-glass-primary h-7 px-3"
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    <span>Lưu .xlsx</span>
                  </button>
                </div>
              </div>

              {/* Formula Bar */}
              <div className="flex items-center gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-1.5 bg-white dark:bg-slate-950/70">
                <span className="font-mono-tabular text-xs px-2 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 min-w-[48px] text-center">
                  {colIndexToLetter(selectedCell.col)}
                  {selectedCell.row + 1}
                </span>
                <span className="text-xs text-slate-400 font-mono-tabular">fx</span>
                <input
                  type="text"
                  value={activeGrid[selectedCell.row]?.[selectedCell.col] ?? ''}
                  onChange={(e) =>
                    updateSheetCell(selectedCell.row, selectedCell.col, e.target.value)
                  }
                  placeholder="Nhập giá trị hoặc công thức (=SUM(C2:C10), =AVERAGE(...), =MIN(...), =MAX(...))"
                  className="flex-1 bg-transparent text-xs text-slate-900 dark:text-slate-100 outline-none font-mono-tabular"
                />
              </div>

              {/* Live Grid */}
              <div
                className={`overflow-auto bg-white dark:bg-slate-950 ${
                  isFullscreen ? 'h-[calc(100vh-250px)]' : 'max-h-[60vh]'
                }`}
              >
                <table className="border-collapse text-xs w-max min-w-full">
                  <thead>
                    <tr className="bg-slate-100 dark:bg-slate-900 sticky top-0 z-10">
                      <th className="w-10 border border-slate-200 dark:border-slate-800 text-center font-mono-tabular text-[10px] text-slate-500 py-1">
                        #
                      </th>
                      {(activeGrid[0] || []).map((_, cIdx) => (
                        <th
                          key={cIdx}
                          className="min-w-[120px] border border-slate-200 dark:border-slate-800 text-center font-mono-tabular text-[11px] font-medium text-slate-600 dark:text-slate-300 py-1"
                        >
                          {colIndexToLetter(cIdx)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {activeGrid.map((row, rIdx) => (
                      <tr
                        key={rIdx}
                        className={rIdx === 0 ? 'bg-blue-50/50 dark:bg-blue-950/20 font-medium' : ''}
                      >
                        <td className="border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-center font-mono-tabular text-[10px] text-slate-500 px-1">
                          {rIdx + 1}
                        </td>
                        {row.map((cell, cIdx) => {
                          const isSelected =
                            selectedCell.row === rIdx && selectedCell.col === cIdx;
                          const displayVal =
                            !isSelected && cell.trim().startsWith('=')
                              ? evaluateSpreadsheetFormula(cell, activeGrid)
                              : cell;
                          return (
                            <td
                              key={cIdx}
                              onClick={() => setSelectedCell({ row: rIdx, col: cIdx })}
                              className={`border border-slate-200 dark:border-slate-800 p-0 ${
                                isSelected ? 'ring-2 ring-inset ring-blue-500' : ''
                              }`}
                            >
                              <input
                                type="text"
                                value={isSelected ? cell : displayVal}
                                onFocus={() => setSelectedCell({ row: rIdx, col: cIdx })}
                                onChange={(e) => updateSheetCell(rIdx, cIdx, e.target.value)}
                                className="w-full h-7 px-2 bg-transparent text-xs text-slate-900 dark:text-slate-100 outline-none"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Sheet Tabs */}
              {sheets.length > 0 && (
                <div className="flex items-center gap-1 border-t border-slate-200/80 dark:border-white/[0.08] px-3 py-1.5 bg-slate-50/80 dark:bg-slate-900/60 overflow-x-auto">
                  {sheets.map((sh, idx) => (
                    <button
                      key={`${sh.name}-${idx}`}
                      type="button"
                      onClick={() => {
                        setActiveSheetIdx(idx);
                        setSelectedCell({ row: 0, col: 0 });
                      }}
                      className={`h-7 px-2.5 rounded text-xs font-normal border transition-colors ${
                        idx === activeSheetIdx
                          ? 'bg-white dark:bg-slate-800 border-blue-500/40 text-blue-700 dark:text-blue-300'
                          : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-200/50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      {sh.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 4. MARKDOWN / HTML / JSON / XML / TXT SPLIT VIEWER & LIVE EDITOR */}
      {!loading &&
        activeFile &&
        (kind === 'md' || kind === 'html' || kind === 'json' || kind === 'xml' || kind === 'txt') && (
          <div className="glass-surface rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
              <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                <span className="font-mono-tabular">
                  {textContent.length.toLocaleString('vi-VN')} ký tự ·{' '}
                  {textContent.split(/\r?\n/).length} dòng
                </span>
                {kind === 'json' && jsonValidMsg && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] ${
                      jsonValidMsg === 'JSON hợp lệ'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-red-500/15 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {jsonValidMsg}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {kind === 'json' && (
                  <button
                    type="button"
                    onClick={() => {
                      try {
                        setTextContent(JSON.stringify(JSON.parse(textContent), null, 2));
                      } catch {
                        // ignore invalid json
                      }
                    }}
                    className="btn-glass h-7 px-2.5"
                  >
                    Định dạng JSON
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveTextFile}
                  className="btn-glass-primary h-7 px-3"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>Lưu tệp {kind.toUpperCase()}</span>
                </button>
              </div>
            </div>

            <div
              className={`grid grid-cols-1 ${
                kind === 'md' || kind === 'html' ? 'lg:grid-cols-2' : ''
              } divide-y lg:divide-y-0 lg:divide-x divide-slate-200/80 dark:divide-white/[0.08]`}
            >
              <textarea
                value={textContent}
                onChange={(e) => setTextContent(e.target.value)}
                spellCheck={false}
                className={`w-full p-4 bg-white dark:bg-slate-950/70 text-xs font-mono-tabular leading-relaxed text-slate-900 dark:text-slate-100 outline-none resize-none ${
                  isFullscreen ? 'h-[calc(100vh-185px)]' : 'h-[68vh]'
                }`}
              />
              {(kind === 'md' || kind === 'html') && (
                <div
                  className={`overflow-auto bg-white p-5 ${
                    isFullscreen ? 'h-[calc(100vh-185px)]' : 'h-[68vh]'
                  }`}
                >
                  <div
                    className="prose prose-sm max-w-none text-slate-900"
                    dangerouslySetInnerHTML={{ __html: renderedPreviewHtml }}
                  />
                </div>
              )}
            </div>
          </div>
        )}

      {/* 5. IMAGE DIRECT VIEWER & QUICK TRANSFORM */}
      {!loading && activeFile && kind === 'image' && (
        <div className="glass-surface rounded-xl overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-white/[0.08] px-3 py-2 bg-slate-50/80 dark:bg-slate-900/60">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setImageRotate((r) => (r + 90) % 360)}
                className="btn-glass h-7 px-2.5"
              >
                <RotateCw className="h-3.5 w-3.5" />
                <span>Xoay 90°</span>
              </button>
              <button
                type="button"
                onClick={() => setImageFlipX((f) => !f)}
                className="btn-glass h-7 px-2.5"
              >
                Lật ngang
              </button>
              <button
                type="button"
                onClick={() => setImageZoom((z) => Math.max(0.4, Number((z - 0.2).toFixed(2))))}
                className="btn-glass h-7 px-2"
              >
                -
              </button>
              <span className="font-mono-tabular text-xs text-slate-600 dark:text-slate-300 w-10 text-center">
                {Math.round(imageZoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setImageZoom((z) => Math.min(2.5, Number((z + 0.2).toFixed(2))))}
                className="btn-glass h-7 px-2"
              >
                +
              </button>
            </div>
            <button
              type="button"
              disabled={saving}
              onClick={handleDownloadTransformedImage}
              className="btn-glass-primary h-7 px-3"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Lưu ảnh PNG</span>
            </button>
          </div>
          <div
            className={`bg-slate-200/70 dark:bg-slate-950/70 p-6 overflow-auto flex items-center justify-center ${
              isFullscreen ? 'h-[calc(100vh-185px)]' : 'max-h-[70vh]'
            }`}
          >
            {imageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imageUrl}
                alt={activeFile.name}
                style={{
                  transform: `scale(${imageZoom}) rotate(${imageRotate}deg) scaleX(${
                    imageFlipX ? -1 : 1
                  })`,
                  transition: 'transform 150ms ease',
                }}
                className={`max-w-full object-contain shadow-md rounded ${
                  isFullscreen ? 'max-h-[calc(100vh-240px)]' : 'max-h-[62vh]'
                }`}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
