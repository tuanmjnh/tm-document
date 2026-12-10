'use client';

import type { DocModel } from '@/shared/docmodel/schema';
import { docModelToPlainText } from '@/shared/docmodel/schema';
import { parseTextToDocModel } from '@/shared/engine/parsers';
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
  preset: HybridAiPresetId;
  customPrompt?: string;
  /** When true (or auto-triggered for scanned PDFs), renders PDF pages to images for Vision AI */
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
  isEn: boolean
): string {
  const presetRules: Record<HybridAiPresetId, string> = {
    'preserve-format': isEn
      ? 'Reconstruct the ENTIRE document faithfully into clean semantic HTML preserving every heading, paragraph alignment (style="text-align:center|right|left"), bold/italic formatting, bullet list, table structure (including colspan, thead/th, header shading style="background-color:#..."), commercial terms, and signature block. Fix broken PDF line wraps and spacing without dropping ANY data or changing numbers.'
      : 'Tái tạo TOÀN BỘ tài liệu sang HTML ngữ nghĩa sạch, giữ nguyên 100% bố cục giống bản gốc: tiêu đề, căn lề (style="text-align:center|right|left"), chữ đậm/nghiêng, danh sách, cấu trúc bảng biểu đầy đủ (kể cả colspan, thead/th, màu nền tiêu đề style="background-color:#..."), điều kiện thương mại và khối chữ ký. Tự động nối các dòng bị ngắt sai từ PDF nhưng TUYỆT ĐỐI không bỏ sót dòng nào và không thay đổi số liệu.',
    'fix-pdf-ocr': isEn
      ? 'Fix broken Vietnamese/English diacritics, merged/split words, and bad line breaks extracted from PDF/OCR while preserving exact original layout, headings, tables, numbers, dates, emails, and phone numbers in clean semantic HTML.'
      : 'Sửa lỗi chính tả, lỗi dấu tiếng Việt, lỗi dính/tách chữ và ngắt dòng sai khi trích xuất từ PDF/Scan, đồng thời giữ nguyên cấu trúc tiêu đề, bảng biểu, số liệu, ngày tháng, email và số điện thoại gốc bằng HTML ngữ nghĩa sạch.',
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

  const targetHint =
    targetFormat === 'docx'
      ? 'Đích xuất là Word (.docx) giữ format bản gốc: hãy dùng thẻ <h1>/<h2>, <p style="text-align:...">, <strong>, <em>, <table border="1"> (với <thead>, <th>, colspan, style="background-color:#...") và bảng 2 cột không viền (<table border="0">) cho quốc hiệu hoặc khối chữ ký.'
      : targetFormat === 'xlsx' || targetFormat === 'csv'
      ? 'Đích xuất là bảng tính (Excel/CSV): đảm bảo mọi bảng có đúng số cột đồng nhất, không gộp sai dữ liệu số và giữ đủ thông tin đầu/cuối tài liệu.'
      : 'Trả về HTML ngữ nghĩa đầy đủ để hệ thống xuất chính xác sang định dạng đích.';

  return [
    'Bạn là chuyên gia tái tạo và chuẩn hóa cấu trúc tài liệu giữ nguyên định dạng gốc.',
    presetRules[preset],
    targetHint,
    customPrompt?.trim() ? `Yêu cầu bổ sung từ người dùng: ${customPrompt.trim()}` : null,
    'CHỈ trả về mã HTML sạch bên trong thẻ nội dung (không kèm giải thích mở đầu/kết thúc, không kèm <script>/<style>).',
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Enhances a Code-extracted DocModel using AI (Text or Vision AI for scanned/complex PDFs),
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

  // Render PDF pages to images when Vision AI is enabled or PDF has little/no text layer (scanned)
  const shouldRunVision =
    sourceFormat === 'pdf' &&
    Boolean(sourceFile) &&
    (Boolean(useVisionForPdf) ||
      baseModel.body.length === 0 ||
      docModelToPlainText(baseModel).replace(/\s+/g, '').length < 60);

  if (shouldRunVision && sourceFile) {
    onStatus?.(
      isEn
        ? `Rendering PDF pages (${pdfPageRange || '1-6'}) for Vision AI layout reconstruction...`
        : `Đang dựng ảnh trang PDF (${pdfPageRange || '1-6'}) để Vision AI tái tạo đúng format gốc...`
    );
    const rendered = await pdfToImages(sourceFile, {
      format: 'jpeg',
      scale: 1.75,
      quality: 0.86,
      rangeStr: pdfPageRange?.trim() || '1-6',
    });
    for (const pageImg of rendered.images.slice(0, 6)) {
      images.push(await fileToAiImageInput(pageImg.blob, pageImg.filename));
    }
    usedVision = images.length > 0;
  }

  const extractedText = docModelToPlainText(baseModel);
  const instruction = buildHybridSystemInstruction(preset, targetFormat, customPrompt, isEn);

  const promptParts = [instruction];
  if (extractedText.trim()) {
    // Provide Code-extracted text as grounding so Vision/Text AI never hallucinates numbers or names!
    promptParts.push(
      '\n--- DỮ LIỆU THÔ TRÍCH XUẤT TỪ BỘ PHÂN TÍCH CODE (ĐỂ ĐỐI CHIẾU CHÍNH XÁC SỐ LIỆU & TÊN RIÊNG) ---\n' +
        extractedText.slice(0, 28000)
    );
  }

  onStatus?.(
    usedVision
      ? isEn
        ? `Running Vision AI on ${images.length} PDF page(s) to preserve original format...`
        : `Đang chạy Vision AI trên ${images.length} trang PDF để tái tạo format giống bản gốc...`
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

  // Preserve exact page setup (A4, orientation, margins, font family, default size) from original PDF/DOCX!
  const mergedModel: DocModel = {
    ...parsedAiModel,
    meta: {
      ...parsedAiModel.meta,
      title: baseModel.meta.title || parsedAiModel.meta.title,
      vn: baseModel.meta.vn || parsedAiModel.meta.vn,
    },
    page: {
      ...baseModel.page,
    },
    provenance: [
      ...(baseModel.provenance || []),
      {
        blockIndex: 0,
        source: 'ai',
        confidence: usedVision ? 0.94 : 0.96,
        model: aiRes.modelUsed,
        note: usedVision
          ? `Tái tạo bố cục bằng Vision AI (${images.length} trang) kết hợp đối chiếu Code.`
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
      ? `Vision AI (${aiRes.modelUsed}) đã tái tạo ${mergedModel.body.length} khối giữ nguyên cấu trúc.`
      : `Hybrid AI (${aiRes.modelUsed}) đã chuẩn hóa ${mergedModel.body.length} khối.`,
  };
}
