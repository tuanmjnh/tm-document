'use client';

import type { DocModel } from '@/shared/docmodel/schema';
import { docModelToPlainText } from '@/shared/docmodel/schema';
import { parseTextToDocModel } from '@/shared/engine/parsers';
import type { PdfParseMeta } from '@/shared/engine/pdf-parser';
import { pdfToImages } from '@/shared/engine/pdf-tools';
import type { FormatId } from '@/shared/engine/registry';
import {
  executeAiPrompt,
  fileToAiImageInput,
  type AiImageInput,
} from '@/lib/ai/execute-ai-prompt';
import type { UserAiProvider } from '@/shared/providers/catalog';

export type HybridAiPresetId =
  | 'preserve-format'
  | 'fix-pdf-ocr'
  | 'extract-tables'
  | 'translate-vi-en'
  | 'custom';

export interface HybridAiEnhanceParams {
  /** Base DocModel extracted by the offline Code engine (keeps margins, orientation, font setup) */
  baseModel: DocModel;
  /** Original source file if uploaded (enables Vision AI on scanned/complex PDFs) */
  sourceFile?: File | null;
  sourceFormat: FormatId;
  targetFormat: FormatId;
  /** Optional scan/OCR quality metadata from parsePdfBuffer */
  pdfMeta?: PdfParseMeta;
  preset: HybridAiPresetId;
  customPrompt?: string;
  /** When true (or auto-triggered for scanned/garbled-OCR PDFs), renders PDF pages to images for Vision AI */
  useVisionForPdf?: boolean;
  pdfPageRange?: string;
  aiProviders: UserAiProvider[];
  providerId?: string;
  model?: string;
  isOnline: boolean;
  isEn: boolean;
  onDataChanged?: () => Promise<void>;
  onStatus?: (msg: string) => void;
}

export interface HybridAiEnhanceResult {
  model: DocModel;
  usedVision: boolean;
  aiModelUsed?: string;
  note: string;
}

function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:html|xml|markdown|md|json|csv)?\s*([\s\S]*?)```$/i);
  if (fenced?.[1]) return fenced[1].trim();
  const innerHtml = trimmed.match(/```html\s*([\s\S]*?)```/i);
  if (innerHtml?.[1]) return innerHtml[1].trim();
  return trimmed;
}

function buildHybridSystemInstruction(
  preset: HybridAiPresetId,
  targetFormat: FormatId,
  customPrompt: string | undefined,
  isEn: boolean,
  isVisionDirectScan: boolean
): string {
  const presetRules: Record<HybridAiPresetId, string> = {
    'preserve-format': isEn
      ? 'Reconstruct the ENTIRE document faithfully into clean semantic HTML preserving every heading, paragraph alignment (style="text-align:center|right|left|justify"), first-line indent (style="text-indent:10mm"), bold/italic formatting, bullet list, table structure (including colspan, thead/th, header shading style="background-color:#..."), commercial terms, and 2-column borderless header/signature blocks. NEVER drop any line, NEVER change any number, date, legal code, agency name, or signer name, and NEVER invent or duplicate headers (such as adding "Hà Nội" or today\'s date).'
      : 'Tái tạo TOÀN BỘ tài liệu sang HTML ngữ nghĩa sạch, giữ nguyên 100% bố cục giống bản gốc: bảng 2 cột không viền (<table border="0">) cho Quốc hiệu/Tiêu ngữ ở đầu trang và Nơi nhận/Chữ ký ở cuối trang; tiêu đề căn giữa in đậm; các dòng căn cứ in nghiêng thụt đầu dòng (style="text-align:justify;text-indent:10mm"); chữ đậm/nghiêng; bảng biểu đầy đủ (kể cả colspan, thead/th, màu nền tiêu đề style="background-color:#..."). TUYỆT ĐỐI không bỏ sót dòng nào, không làm sai lệch bất kỳ con số, số hiệu văn bản, ngày tháng hay tên người ký nào, và TUYỆT ĐỐI không tự bịa thêm địa danh "Hà Nội", ngày hiện tại hay lặp lại tiêu đề.',
    'fix-pdf-ocr': isEn
      ? 'Accurately transcribe and fix broken Vietnamese/English diacritics, merged/split words, and bad line breaks while preserving exact original layout, headings, tables, numbers, legal codes, dates, emails, phone numbers, and signer names in clean semantic HTML.'
      : 'Đọc chuẩn xác và sửa toàn bộ lỗi dấu tiếng Việt, lỗi dính/tách chữ, ngắt dòng sai từ PDF/Scan, đồng thời giữ nguyên cấu trúc tiêu đề, bảng biểu, số hiệu văn bản, ngày tháng, số tiền, số điện thoại và họ tên người ký bằng HTML ngữ nghĩa sạch.',
    'extract-tables': isEn
      ? 'Focus on extracting every table and structured section cleanly into semantic HTML <table> with exact column alignment, colspan for group/total rows, and complete surrounding header/footer metadata without truncating any row.'
      : 'Tập trung chuẩn hóa toàn bộ bảng biểu và các mục dữ liệu sang thẻ HTML <table> chuẩn cột, giữ nguyên các dòng nhóm/tổng cộng (colspan) và đầy đủ phần đầu trang/cuối trang, không cắt bớt bất kỳ dòng nào.',
    'translate-vi-en': isEn
      ? 'Translate the document cleanly between Vietnamese and English while preserving 100% of original layout, HTML tables, alignments, bold/italic styles, numbers, codes, and proper names.'
      : 'Dịch tài liệu mượt mà giữa tiếng Việt và tiếng Anh, giữ nguyên 100% bố cục bản gốc, cấu trúc bảng HTML, căn lề, chữ đậm/nghiêng, mã sản phẩm, số liệu và tên riêng.',
    custom: isEn
      ? 'Follow the user instruction accurately while returning clean semantic HTML preserving headings, paragraphs, alignments, and tables.'
      : 'Thực hiện chính xác yêu cầu tùy chỉnh của người dùng và trả về HTML ngữ nghĩa sạch giữ nguyên tiêu đề, đoạn văn, căn lề và bảng biểu.',
  };

  const visionAccuracyGuard = isVisionDirectScan
    ? isEn
      ? 'CRITICAL OCR ACCURACY RULES: Read EVERY SINGLE CHARACTER directly from the attached high-resolution page images. Carefully verify every digit in document numbers (e.g. 634/QĐ-UBND, 910/QĐ-UBND, 943/QĐ-UBND, 26/QĐ-VHXH, 98/2025/NĐ-CP), dates (day/month/year), monetary amounts, phone numbers, tax IDs, and full signer names (even when partially overlapped by a red rubber stamp or handwritten signature). Do NOT skip page numbers or confuse 6/0/8/9, 1/4/7, or 11/1. Keep exact location and date printed on the page.'
      : 'QUY TẮC ĐỌC ẢNH CHÍNH XÁC TUYỆT ĐỐI: Đọc TỪNG KÝ TỰ trực tiếp từ các ảnh trang độ phân giải cao đính kèm. Soát thật kỹ từng chữ số trong số hiệu văn bản (VD: Luật số, Nghị định số, Thông tư số, Quyết định số .../QĐ-UBND, .../QĐ-VHXH), ngày/tháng/năm, địa danh in trên văn bản, số tiền, mã số thuế, số điện thoại và đầy đủ họ tên người ký (kể cả khi nằm sát hoặc dưới con dấu đỏ / chữ ký tay). Không nhầm lẫn số 0/6/8/9, 1/4/7 hay tháng 8/11/1. Không chép số trang lẻ (1, 2, 3 ở đầu trang) thành nội dung văn bản.'
    : '';

  const targetHint =
    targetFormat === 'docx'
      ? 'Đích xuất là Word (.docx) giữ format bản gốc: dùng <table border="0"> cho bố cục 2 cột không viền (Quốc hiệu/Cơ quan ban hành ở đầu trang và Nơi nhận/Chữ ký ở cuối trang), <table border="1"> cho bảng dữ liệu có viền, <p style="text-align:center|right|justify;text-indent:10mm">, <strong>, <em>. KHÔNG bọc thêm tiêu đề giả hay lặp lại Quốc hiệu.'
      : targetFormat === 'xlsx' || targetFormat === 'csv'
      ? 'Đích xuất là bảng tính (Excel/CSV): đảm bảo mọi bảng có đúng số cột đồng nhất, không gộp sai dữ liệu số và giữ đủ thông tin đầu/cuối tài liệu.'
      : 'Trả về HTML ngữ nghĩa đầy đủ để hệ thống xuất chính xác sang định dạng đích.';

  return [
    'Bạn là chuyên gia OCR tài liệu hành chính & tái tạo cấu trúc văn bản giữ nguyên định dạng gốc.',
    presetRules[preset],
    visionAccuracyGuard,
    targetHint,
    customPrompt?.trim() ? `Yêu cầu bổ sung từ người dùng: ${customPrompt.trim()}` : null,
    'CHỈ trả về mã HTML sạch bên trong thẻ nội dung (không kèm markdown ```html, không kèm giải thích mở đầu/kết thúc, không kèm <script>/<style>).',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Enhances a Code-extracted DocModel using AI (Text or Vision AI for scanned/complex/garbled-OCR PDFs),
 * returning an upgraded DocModel that preserves page setup, margins, font, tables, and styles
 * ready to export cleanly into DOCX, XLSX, CSV, HTML, MD, JSON, XML, or TXT.
 */
export async function enhanceDocModelWithHybridAi(
  params: HybridAiEnhanceParams
): Promise<HybridAiEnhanceResult> {
  const {
    baseModel,
    sourceFile,
    sourceFormat,
    targetFormat,
    pdfMeta,
    preset,
    customPrompt,
    useVisionForPdf,
    pdfPageRange,
    aiProviders,
    providerId,
    model,
    isOnline,
    isEn,
    onDataChanged,
    onStatus,
  } = params;

  const images: AiImageInput[] = [];
  let usedVision = false;

  const isGarbledOrScanPdf = Boolean(
    pdfMeta?.isScannedLikely || pdfMeta?.isGarbledOcrLikely || pdfMeta?.hasInvisibleOcrLayer
  );

  // Render PDF pages to high-res images whenever Vision AI is enabled OR the PDF is scanned / has corrupted scanner OCR
  const shouldRunVision =
    sourceFormat === 'pdf' &&
    Boolean(sourceFile) &&
    (Boolean(useVisionForPdf) ||
      isGarbledOrScanPdf ||
      baseModel.body.length === 0 ||
      docModelToPlainText(baseModel).replace(/\s+/g, '').length < 60);

  if (shouldRunVision && sourceFile) {
    const maxVisionPages = 10;
    const effectiveRange = pdfPageRange?.trim() || `1-${maxVisionPages}`;
    const targetPageCount = Math.min(pdfMeta?.totalPages || maxVisionPages, maxVisionPages);
    // Use crisp 2.2x resolution (~160 DPI) for <= 6 pages so small legal numbers & dates are razor-sharp
    const renderScale = targetPageCount <= 6 ? 2.2 : 1.75;

    onStatus?.(
      isEn
        ? `Rendering crisp PDF page images (${effectiveRange}) for Vision AI layout & OCR...`
        : `Đang dựng ảnh trang PDF độ phân giải cao (${effectiveRange}) để Vision AI đọc chuẩn từng con số & format gốc...`
    );
    const rendered = await pdfToImages(sourceFile, {
      format: 'jpeg',
      scale: renderScale,
      quality: 0.92,
      rangeStr: effectiveRange,
    });
    for (const pageImg of rendered.images.slice(0, maxVisionPages)) {
      images.push(await fileToAiImageInput(pageImg.blob, pageImg.filename));
    }
    usedVision = images.length > 0;
  }

  const extractedText = docModelToPlainText(baseModel);
  const instruction = buildHybridSystemInstruction(
    preset,
    targetFormat,
    customPrompt,
    isEn,
    usedVision && isGarbledOrScanPdf
  );

  const promptParts = [instruction];
  // CRITICAL: Only pass Code-extracted text as grounding when the PDF text layer is CLEAN!
  // If the PDF has a garbled/invisible scanner OCR layer (like "OSltgO-UAlfO", "gAtZOZStUO-Cp"),
  // feeding that corrupted text poisons Vision AI and causes hallucinated numbers.
  const canTrustExtractedText =
    extractedText.trim().length > 0 &&
    !(usedVision && (pdfMeta?.isGarbledOcrLikely || pdfMeta?.hasInvisibleOcrLayer));

  if (canTrustExtractedText) {
    promptParts.push(
      '\n--- DỮ LIỆU THÔ TRÍCH XUẤT TỪ BỘ PHÂN TÍCH CODE (ĐỂ ĐỐI CHIẾU CHÍNH XÁC SỐ LIỆU & TÊN RIÊNG) ---\n' +
        extractedText.slice(0, 28000)
    );
  } else if (!usedVision && extractedText.trim().length > 0) {
    promptParts.push(
      '\n--- VĂN BẢN OCR TỪ PDF (CẦN KIỂM TRA & LÀM SẠCH LỖI CHÍNH TẢ/DẤU TIẾNG VIỆT) ---\n' +
        extractedText.slice(0, 28000)
    );
  }

  onStatus?.(
    usedVision
      ? isEn
        ? `Running Vision AI on ${images.length} PDF page(s) to preserve exact text & format...`
        : `Đang chạy Vision AI trên ${images.length} trang PDF để đọc chuẩn nội dung & tái tạo format gốc...`
      : isEn
      ? 'Running Hybrid AI enhancement & format cleanup...'
      : 'Đang chạy AI chuẩn hóa dữ liệu & giữ nguyên cấu trúc định dạng...'
  );

  const aiRes = await executeAiPrompt({
    aiProviders,
    providerId,
    model,
    task: usedVision ? 'ai-extract' : 'custom-prompt',
    prompt: promptParts.join('\n'),
    images: images.length > 0 ? images : undefined,
    isOnline,
    jobLabel: usedVision
      ? isEn
        ? 'Hybrid PDF Vision → Format-Preserving Doc'
        : 'AI Vision PDF → Tái tạo tài liệu chuẩn format'
      : isEn
      ? 'Hybrid Code + AI Conversion'
      : 'Chuyển đổi kết hợp Code + AI',
    onDataChanged,
  });

  const cleanOutput = stripMarkdownCodeFences(aiRes.outputText || '');
  if (!cleanOutput) {
    return {
      model: baseModel,
      usedVision,
      aiModelUsed: aiRes.modelUsed,
      note: 'AI trả về nội dung trống; giữ nguyên kết quả phân tích cục bộ.',
    };
  }

  // Detect whether AI returned HTML or Markdown and parse cleanly into DocModel
  const looksLikeHtml = /<(?:h[1-6]|p|table|tr|td|th|ul|ol|div|section|strong|b)\b/i.test(cleanOutput);
  const parsedAiModel = parseTextToDocModel(
    cleanOutput,
    looksLikeHtml ? 'html' : 'md',
    baseModel.meta.title
  );

  // Preserve exact page setup from original PDF/DOCX, and NEVER attach fabricated `meta.vn` headers
  // (the document's real Quốc hiệu / Địa danh / Ngày tháng is already inside `parsedAiModel.body`!)
  const mergedModel: DocModel = {
    ...parsedAiModel,
    meta: {
      ...parsedAiModel.meta,
      title: baseModel.meta.title || parsedAiModel.meta.title,
      vn: baseModel.meta.vn,
    },
    page: {
      ...baseModel.page,
    },
    provenance: [
      ...(baseModel.provenance || []),
      {
        blockIndex: 0,
        source: 'ai',
        confidence: usedVision ? 0.96 : 0.94,
        model: aiRes.modelUsed,
        note: usedVision
          ? isGarbledOrScanPdf
            ? `Vision AI (${aiRes.modelUsed}) đọc trực tiếp ${images.length} trang ảnh gốc (bỏ qua lớp OCR lỗi từ máy scan).`
            : `Tái tạo bố cục bằng Vision AI (${images.length} trang) kết hợp đối chiếu Code.`
          : `Chuẩn hóa dữ liệu & định dạng bằng Hybrid Code + AI (${preset}).`,
      },
    ],
  };

  // Fallback to baseModel if AI output produced zero blocks
  if (mergedModel.body.length === 0) {
    return {
      model: baseModel,
      usedVision,
      aiModelUsed: aiRes.modelUsed,
      note: 'Không phân tích được khối từ đầu ra AI; giữ nguyên kết quả Code.',
    };
  }

  return {
    model: mergedModel,
    usedVision,
    aiModelUsed: aiRes.modelUsed,
    note: usedVision
      ? isGarbledOrScanPdf
        ? `Vision AI (${aiRes.modelUsed}) đã đọc trực tiếp ${images.length} trang ảnh gốc (${mergedModel.body.length} khối, bỏ qua lớp OCR nhiễu).`
        : `Vision AI (${aiRes.modelUsed}) đã tái tạo ${mergedModel.body.length} khối giữ nguyên cấu trúc.`
      : `Hybrid AI (${aiRes.modelUsed}) đã chuẩn hóa ${mergedModel.body.length} khối.`,
  };
}
