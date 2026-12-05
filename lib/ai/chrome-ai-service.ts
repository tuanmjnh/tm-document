'use client';

import {
  CHROME_AI_ERROR_CODES,
  CHROME_SYSTEM_RESERVED_MODELS,
  CHROME_TASK_MODEL_CATALOG,
  ChromeAIError,
  ChromeAIModelNotReadyError,
  ChromeAIUnsupportedError,
  checkChromeLocalAIStatus,
  checkSystemHealth,
  detectLanguage,
  downloadChromeLocalModels,
  downloadModelById,
  ensureModelReady,
  extractJSON,
  generateText,
  getAllModelsStatus,
  proofread,
  rewrite,
  smartRouter,
  streamText,
  summarize,
  toChromeAIError,
  translateJSON,
  translateObject,
  write,
  type AllModelsStatusReport,
  type ChromeAIAvailability,
  type ChromeAIDownloadProgress,
  type ChromeAIDownloadStage,
  type ChromeAIErrorCode,
  type ChromeAILanguageCode,
  type ChromeAITaskType,
  type ChromeLocalAIStatus,
  type ChromeLocalOverallStatus,
  type ChromeLocalPipelinePhase,
  type ChromeModelCategory,
  type ChromeTaskCatalogEntry,
  type LanguageDetectionResult,
  type ModelStatusEntry,
  type ProofreadResult,
  type RewriterTone,
  type SummarizerLength,
  type SummarizerType,
  type SystemHealthReport,
  type SystemReservedModelInfo,
  type TranslateObjectProgress,
} from '@tuanmjnh/tm-chrome-ai';
import {
  createChromeLocalAIClient,
  type ChromeLocalAIClient,
  type CompatibleAIMessage,
} from '@tuanmjnh/tm-chrome-ai/ai-client';

export type ChromeAiLocale = 'vi' | 'en';

export const CHROME_AI_MODEL_IDS = [
  'gemini-nano',
  'summarizer',
  'translator',
  'language-detector',
  'writer',
  'rewriter',
  'proofreader',
] as const;

let singletonClient: ChromeLocalAIClient | null = null;

function getSharedChromeClient(): ChromeLocalAIClient {
  if (!singletonClient) {
    singletonClient = createChromeLocalAIClient({
      defaultOutputLanguage: 'vi',
      autoDetectVietnamese: true,
    });
  }
  return singletonClient;
}

export function resolveChromeAiLocale(explicitLocale?: ChromeAiLocale): ChromeAiLocale {
  if (explicitLocale === 'en' || explicitLocale === 'vi') return explicitLocale;
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem('tm_doc_lang');
      if (saved === 'en' || saved === 'vi') return saved;
    } catch {
      // Ignore storage access errors in restricted contexts
    }
    const htmlLang = document.documentElement?.lang?.toLowerCase();
    if (htmlLang?.startsWith('en')) return 'en';
  }
  return 'vi';
}

export interface LocalizedChromeModelMeta {
  id: ChromeAITaskType;
  modelId: string;
  title: string;
  shortDesc: string;
  note: string;
  categoryLabel: string;
  internalModelName: string;
  estimatedSize: string;
  supportedLanguages: readonly string[];
  modelCategory: Exclude<ChromeModelCategory, 'system-reserved'>;
}

const MODEL_I18N_MAP: Record<
  ChromeAITaskType,
  {
    modelId: string;
    vi: { title: string; shortDesc: string; note: string };
    en: { title: string; shortDesc: string; note: string };
  }
> = {
  'language-model': {
    modelId: 'gemini-nano',
    vi: {
      title: 'Gemini Nano (Prompt API)',
      shortDesc: 'Chat, hỏi đáp & trích xuất JSON',
      note: 'Mô hình nền tảng đa năng cho chat tự do, lên ý tưởng, phân loại và trích xuất JSON có cấu trúc. Tiêu tốn RAM/VRAM lớn nhất (~4 GB); nên ưu tiên các mô hình chuyên biệt nhỏ bên dưới khi tóm tắt, dịch hoặc soát lỗi.',
    },
    en: {
      title: 'Gemini Nano (Prompt API)',
      shortDesc: 'Chat, reasoning & structured JSON',
      note: 'General-purpose foundation model for free-form chat, ideation, classification, and structured JSON extraction (~4 GB). Prefer lightweight Small Expert Models below for summarization, translation, or proofreading.',
    },
  },
  translator: {
    modelId: 'translator',
    vi: {
      title: 'Translator (TranslateKit)',
      shortDesc: 'Dịch vi ↔ en & bảo toàn {{biến}}',
      note: 'Gói dịch hai chiều siêu nhẹ (~30-50 MB/cặp ngôn ngữ), hỗ trợ tốt tiếng Việt vi ↔ en, dùng để dịch trực tiếp văn bản/hợp đồng và tạo cầu nối tiếng Việt cho Gemini Nano.',
    },
    en: {
      title: 'Translator (TranslateKit)',
      shortDesc: 'Bidirectional vi ↔ en & {{var}} safe',
      note: 'Lightweight bidirectional translation packs (~30-50 MB per pair) with strong Vietnamese vi ↔ en support for direct document/i18n translation without loading the 4 GB foundation model.',
    },
  },
  'language-detector': {
    modelId: 'language-detector',
    vi: {
      title: 'Language Detector',
      shortDesc: 'Nhận diện ngôn ngữ tự động',
      note: 'Mô hình nhận diện ngôn ngữ siêu nhẹ (~20-40 MB) trả về danh sách mã ngôn ngữ và độ tin cậy, dùng để tự động định tuyến văn bản sang Translator hoặc LanguageModel.',
    },
    en: {
      title: 'Language Detector',
      shortDesc: 'Automatic language detection',
      note: 'Lightweight language identification model (~20-40 MB) returning ranked language codes and confidence scores for routing text to Translator or LanguageModel.',
    },
  },
  summarizer: {
    modelId: 'summarizer',
    vi: {
      title: 'Summarizer Expert',
      shortDesc: 'Tóm tắt nhanh (ý chính / TL;DR)',
      note: 'Mô hình chuyên biệt nhỏ (~30-80 MB) tối ưu cho tóm tắt bài viết, văn bản, email thành gạch đầu dòng, tóm lược hoặc tiêu đề. Nhanh và nhẹ hơn nhiều so với LanguageModel 4 GB.',
    },
    en: {
      title: 'Summarizer Expert',
      shortDesc: 'Fast summaries (key-points / TL;DR)',
      note: 'Lightweight Small Expert Model (~30-80 MB) specialized in summarizing articles, documents, and emails into key-points, TL;DR, teaser, or headline—much faster than the 4 GB LanguageModel.',
    },
  },
  writer: {
    modelId: 'writer',
    vi: {
      title: 'Writer LoRA',
      shortDesc: 'Soạn thảo nháp theo văn phong',
      note: 'Bộ adapter LoRA gọn nhẹ (~100-300 MB: laya_en_wint8 cho tiếng Anh, laya_ml_wint8 đa ngôn ngữ) giúp soạn thảo bản nháp nhanh với tùy chọn giọng điệu, định dạng và độ dài.',
    },
    en: {
      title: 'Writer LoRA',
      shortDesc: 'Fast drafting with tone & length',
      note: 'Lightweight LoRA writer adapter (~100-300 MB: laya_en_wint8 for English, laya_ml_wint8 multilingual) for fast structured drafting with tone, format, and length controls.',
    },
  },
  rewriter: {
    modelId: 'rewriter',
    vi: {
      title: 'Rewriter LoRA',
      shortDesc: 'Viết lại, rút gọn & chỉnh trang trọng',
      note: 'Bộ adapter LoRA chuyên viết lại văn bản (~100-300 MB) giúp điều chỉnh giọng điệu (trang trọng hơn / tự nhiên hơn) hoặc độ dài (ngắn hơn / chi tiết hơn).',
    },
    en: {
      title: 'Rewriter LoRA',
      shortDesc: 'Rewrite tone & adjust length',
      note: 'Lightweight LoRA rewriter adapter (~100-300 MB) to refine tone (more-formal / more-casual) or adjust length (shorter / longer) while keeping core meaning.',
    },
  },
  proofreader: {
    modelId: 'proofreader',
    vi: {
      title: 'Proofreader Expert',
      shortDesc: 'Soát chính tả & ngữ pháp cục bộ',
      note: 'Mô hình chuyên biệt soát lỗi (~30-80 MB) phát hiện và gợi ý sửa lỗi chính tả, ngữ pháp, dấu câu (tối ưu nhất cho tiếng Anh) trong khi vẫn giữ giọng văn gốc.',
    },
    en: {
      title: 'Proofreader Expert',
      shortDesc: 'Local grammar & spellcheck',
      note: 'Lightweight proofreading expert (~30-80 MB) that corrects spelling, grammar, and punctuation (best for English) while preserving the author’s original voice.',
    },
  },
};

export function getChromeModelCatalogMeta(
  taskType: ChromeAITaskType,
  explicitLocale?: ChromeAiLocale
): LocalizedChromeModelMeta {
  const locale = resolveChromeAiLocale(explicitLocale);
  const catalogEntry = CHROME_TASK_MODEL_CATALOG[taskType];
  const copy = MODEL_I18N_MAP[taskType];
  const localized = copy[locale];
  const categoryLabel =
    catalogEntry.modelCategory === 'foundation'
      ? locale === 'en'
        ? 'Foundation'
        : 'Nền tảng'
      : locale === 'en'
      ? 'Small Expert'
      : 'Chuyên biệt nhỏ';

  return {
    id: taskType,
    modelId: copy.modelId,
    title: localized.title,
    shortDesc: localized.shortDesc,
    note: localized.note || catalogEntry.purpose,
    categoryLabel,
    internalModelName: catalogEntry.internalModelName,
    estimatedSize: catalogEntry.estimatedSize,
    supportedLanguages: catalogEntry.supportedLanguages,
    modelCategory: catalogEntry.modelCategory,
  };
}

export function getChromeSystemReservedNote(
  model: SystemReservedModelInfo,
  explicitLocale?: ChromeAiLocale
): { title: string; badge: string; note: string } {
  const locale = resolveChromeAiLocale(explicitLocale);
  if (model.id === 'gemma4_cpu_model') {
    return locale === 'en'
      ? {
          title: 'Gemma 4 CPU (Chrome System Reserved)',
          badge: 'System Reserved · No Public API',
          note: model.purpose,
        }
      : {
          title: 'Gemma 4 CPU (Dành riêng cho hệ thống Chrome)',
          badge: 'Nội bộ trình duyệt · Chưa mở API',
          note: 'Mô hình thế hệ mới được Chrome giữ riêng cho các tính năng bảo mật nội bộ của trình duyệt (chống lừa đảo, lịch sử thông minh). Hiện chưa có Web API hoặc Extension API công khai để ứng dụng gọi trực tiếp.',
        };
  }
  return {
    title: model.internalModelName,
    badge: locale === 'en' ? 'System Reserved' : 'Nội bộ trình duyệt',
    note: model.purpose,
  };
}

export function resolveChromeTaskTypeFromModelId(modelId?: string): ChromeAITaskType | null {
  const normalized = (modelId || '').trim().toLowerCase();
  if (!normalized || normalized === 'gemini-nano' || normalized === 'language-model' || normalized === 'nano_v3_cpu_model') {
    return 'language-model';
  }
  if (
    normalized === 'translator' ||
    normalized === 'language-detector' ||
    normalized === 'summarizer' ||
    normalized === 'writer' ||
    normalized === 'rewriter' ||
    normalized === 'proofreader'
  ) {
    return normalized;
  }
  return null;
}

export function formatChromeDownloadStageLabel(
  stage: ChromeAIDownloadStage,
  explicitLocale?: ChromeAiLocale
): string {
  const locale = resolveChromeAiLocale(explicitLocale);
  if (locale === 'en') {
    switch (stage) {
      case 'translator-vi-en':
        return 'Downloading Vietnamese → English translation pack...';
      case 'translator-en-vi':
        return 'Downloading English → Vietnamese translation pack...';
      case 'language-model':
        return 'Downloading Gemini Nano foundation model (~4 GB)...';
    }
  }
  switch (stage) {
    case 'translator-vi-en':
      return 'Đang tải gói dịch Tiếng Việt → Tiếng Anh (~30-50 MB)...';
    case 'translator-en-vi':
      return 'Đang tải gói dịch Tiếng Anh → Tiếng Việt (~30-50 MB)...';
    case 'language-model':
      return 'Đang tải mô hình nền tảng Gemini Nano (~4 GB)...';
  }
}

export function formatChromeAvailabilityLabel(
  availability: ChromeAIAvailability,
  explicitLocale?: ChromeAiLocale
): string {
  const locale = resolveChromeAiLocale(explicitLocale);
  if (locale === 'en') {
    switch (availability) {
      case 'available':
        return 'Ready';
      case 'downloadable':
        return 'Downloadable';
      case 'downloading':
        return 'Downloading';
      default:
        return 'Unavailable';
    }
  }
  switch (availability) {
    case 'available':
      return 'Sẵn sàng';
    case 'downloadable':
      return 'Có thể tải';
    case 'downloading':
      return 'Đang tải';
    default:
      return 'Chưa hỗ trợ';
  }
}

export function formatChromeOverallStatusReason(
  overallStatus: ChromeLocalOverallStatus,
  browserSupported: boolean,
  explicitLocale?: ChromeAiLocale
): string {
  const locale = resolveChromeAiLocale(explicitLocale);
  if (locale === 'en') {
    switch (overallStatus) {
      case 'READY':
        return 'Chrome Built-in AI is ready and available 100% offline.';
      case 'DOWNLOADING':
        return 'AI model or Vietnamese ↔ English translation pack is downloading in the background.';
      case 'NEEDS_DOWNLOAD':
        return 'Gemini Nano (~4 GB) or Vietnamese ↔ English translation packs need to be downloaded before use.';
      case 'UNSUPPORTED':
      default:
        return browserSupported
          ? 'Device does not meet hardware/RAM or free disk space (~22 GB) requirements for Chrome Built-in AI.'
          : 'Current browser does not support Chrome Built-in AI APIs (requires Chrome Desktop 138+).';
    }
  }
  switch (overallStatus) {
    case 'READY':
      return 'Chrome Built-in AI đã sẵn sàng chạy 100% ngoại tuyến trên thiết bị.';
    case 'DOWNLOADING':
      return 'Mô hình AI hoặc gói dịch Việt ↔ Anh đang được Chrome tải xuống nền.';
    case 'NEEDS_DOWNLOAD':
      return 'Cần tải Gemini Nano (~4 GB) hoặc gói dịch Việt ↔ Anh trước khi sử dụng (hoặc tải lẻ từng mô hình chuyên biệt nhỏ bên dưới).';
    case 'UNSUPPORTED':
    default:
      return browserSupported
        ? 'Thiết bị chưa đáp ứng yêu cầu phần cứng (GPU/RAM) hoặc dung lượng ổ đĩa trống (~22 GB) cho Chrome Built-in AI.'
        : 'Trình duyệt hiện tại chưa hỗ trợ Chrome Built-in AI (yêu cầu Chrome Desktop 138+).';
  }
}

/**
 * Maps every `@tuanmjnh/tm-chrome-ai@0.3.0` error code (`CHROME_AI_ERROR_CODES`)
 * and `messageParams` into localized Vietnamese or English copy.
 */
export function formatChromeAiError(err: unknown, explicitLocale?: ChromeAiLocale): string {
  const locale = resolveChromeAiLocale(explicitLocale);
  const chromeErr = toChromeAIError(err);
  const apiName = chromeErr.messageParams?.apiName
    ? String(chromeErr.messageParams.apiName)
    : undefined;
  const detail = chromeErr.messageParams?.detail
    ? String(chromeErr.messageParams.detail)
    : undefined;

  if (locale === 'en') {
    switch (chromeErr.code) {
      case CHROME_AI_ERROR_CODES.UNSUPPORTED:
        return apiName
          ? `Current browser does not support the Chrome Built-in AI ${apiName} API. Use Chrome Desktop 138+ or switch to Gemini/Ollama.`
          : 'Current browser does not support Chrome Built-in AI (Gemini Nano). Use Chrome Desktop 138+ or switch to Gemini/Ollama.';
      case CHROME_AI_ERROR_CODES.UNAVAILABLE:
        return apiName
          ? `Chrome Built-in AI ${apiName} is unavailable on this device (requires compatible GPU/RAM and ~22 GB free disk space). Switch to Gemini or Ollama.`
          : 'Chrome Built-in AI is unavailable on this device (requires compatible GPU/RAM and ~22 GB free disk space). Switch to Gemini or Ollama.';
      case CHROME_AI_ERROR_CODES.NEEDS_DOWNLOAD:
        return apiName
          ? `Chrome Built-in AI model (${apiName}) has not been downloaded yet. Open "AI Providers" and download it first.`
          : 'Chrome Built-in AI model has not been downloaded yet. Open "AI Providers" and click "Download Chrome AI" first.';
      case CHROME_AI_ERROR_CODES.DOWNLOADING:
        return apiName
          ? `Chrome Built-in AI model (${apiName}) is currently downloading in the background. Please wait and try again.`
          : 'Chrome Built-in AI model is currently downloading in the background. Please wait and try again.';
      case CHROME_AI_ERROR_CODES.ABORTED:
        return 'Chrome Built-in AI request was aborted.';
      case CHROME_AI_ERROR_CODES.QUOTA_EXCEEDED:
        return 'Input exceeds local Gemini Nano context window quota. Shorten the text or switch to a Cloud model.';
      case CHROME_AI_ERROR_CODES.TRANSLATION_FAILED:
        return 'On-device translation via Chrome Translator (TranslateKit) failed. Check your language packs or try again.';
      case CHROME_AI_ERROR_CODES.JSON_PARSE_FAILED:
        return 'Local Gemini Nano did not return valid JSON matching the requested schema. Retry or switch to a Cloud model.';
      case CHROME_AI_ERROR_CODES.EXTENSION_POPUP_BLOCKED:
        return 'Heavy model downloads or long AI tasks cannot run inside an ephemeral extension popup. Open a full tab or Side Panel.';
      case CHROME_AI_ERROR_CODES.INVALID_INPUT:
        return detail ? `Invalid input: ${detail}.` : 'Invalid input for Chrome Built-in AI.';
      case CHROME_AI_ERROR_CODES.UNKNOWN:
      default:
        return chromeErr.message || 'Could not run Chrome Built-in AI task on this device.';
    }
  }

  switch (chromeErr.code) {
    case CHROME_AI_ERROR_CODES.UNSUPPORTED:
      return apiName
        ? `Trình duyệt hiện tại chưa hỗ trợ ${apiName} API của Chrome Built-in AI. Hãy dùng Chrome Desktop 138+ hoặc chuyển sang Gemini/Ollama.`
        : 'Trình duyệt hiện tại chưa hỗ trợ Chrome Built-in AI (Gemini Nano). Hãy dùng Chrome Desktop 138+ hoặc chuyển sang Gemini/Ollama.';
    case CHROME_AI_ERROR_CODES.UNAVAILABLE:
      return apiName
        ? `${apiName} không khả dụng trên thiết bị này (cần GPU/RAM tương thích và ~22 GB dung lượng trống). Hãy chuyển sang Gemini hoặc Ollama.`
        : 'Chrome Built-in AI không khả dụng trên thiết bị này (cần GPU/RAM tương thích và ~22 GB dung lượng trống). Hãy chuyển sang Gemini hoặc Ollama.';
    case CHROME_AI_ERROR_CODES.NEEDS_DOWNLOAD:
      return apiName
        ? `Mô hình ${apiName} của Chrome Built-in AI chưa được tải về thiết bị. Hãy vào mục "Nhà cung cấp AI" và bấm tải mô hình tương ứng trước.`
        : 'Mô hình Chrome Built-in AI chưa được tải về thiết bị. Hãy vào mục "Nhà cung cấp AI" và bấm "Tải model Chrome AI" trước.';
    case CHROME_AI_ERROR_CODES.DOWNLOADING:
      return apiName
        ? `Mô hình ${apiName} của Chrome Built-in AI đang được tải xuống nền. Vui lòng đợi hoàn tất rồi thử lại.`
        : 'Mô hình Chrome Built-in AI đang được tải xuống nền. Vui lòng đợi hoàn tất rồi thử lại.';
    case CHROME_AI_ERROR_CODES.ABORTED:
      return 'Đã dừng tác vụ Chrome Built-in AI theo yêu cầu.';
    case CHROME_AI_ERROR_CODES.QUOTA_EXCEEDED:
      return 'Nội dung vượt quá giới hạn ngữ cảnh của Gemini Nano cục bộ. Hãy rút gọn văn bản hoặc chuyển sang model Cloud.';
    case CHROME_AI_ERROR_CODES.TRANSLATION_FAILED:
      return 'Dịch cục bộ qua Chrome Translator (TranslateKit) thất bại. Vui lòng kiểm tra gói ngôn ngữ vi ↔ en hoặc thử lại.';
    case CHROME_AI_ERROR_CODES.JSON_PARSE_FAILED:
      return 'Gemini Nano cục bộ không trả về JSON hợp lệ theo cấu trúc yêu cầu. Hãy thử lại hoặc chuyển sang model Cloud.';
    case CHROME_AI_ERROR_CODES.EXTENSION_POPUP_BLOCKED:
      return 'Không thể tải mô hình lớn hoặc chạy tác vụ dài bên trong cửa sổ popup tiện ích. Hãy mở trong tab toàn trang hoặc Side Panel.';
    case CHROME_AI_ERROR_CODES.INVALID_INPUT:
      return detail
        ? `Dữ liệu đầu vào không hợp lệ (${detail}).`
        : 'Dữ liệu đầu vào cho Chrome Built-in AI không hợp lệ.';
    case CHROME_AI_ERROR_CODES.UNKNOWN:
    default:
      return chromeErr.message
        ? `Lỗi Chrome Built-in AI: ${chromeErr.message}`
        : 'Không thể chạy tác vụ Chrome Built-in AI trên thiết bị.';
  }
}

export async function getChromeLocalStatus(
  requireVietnameseTranslators = true
): Promise<ChromeLocalAIStatus> {
  return checkChromeLocalAIStatus({ requireVietnameseTranslators });
}

export async function getChromeSystemHealth(): Promise<SystemHealthReport> {
  return checkSystemHealth();
}

export async function getChromeAllModelsStatus(): Promise<AllModelsStatusReport> {
  return getAllModelsStatus();
}

export async function downloadChromeModels(
  onProgress?: (progress: ChromeAIDownloadProgress) => void,
  signal?: AbortSignal
): Promise<ChromeLocalAIStatus> {
  return downloadChromeLocalModels({
    includeVietnameseTranslators: true,
    onProgress,
    signal,
  });
}

export async function downloadChromeModelById(
  modelId: ChromeAITaskType,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<ModelStatusEntry> {
  return downloadModelById(
    modelId,
    { signal },
    onProgress ? (pct) => onProgress(pct) : undefined
  );
}

export async function ensureChromeTaskReady(
  taskType: ChromeAITaskType,
  onProgress?: (percent: number) => void,
  signal?: AbortSignal
): Promise<'available'> {
  return ensureModelReady(
    taskType,
    { signal },
    onProgress ? (pct) => onProgress(pct) : undefined
  );
}

export async function chromeDetectLanguage(
  text: string,
  signal?: AbortSignal
): Promise<LanguageDetectionResult[]> {
  const clean = text.trim();
  if (!clean) return [];
  try {
    return await detectLanguage(clean.slice(0, 4_000), { signal });
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export interface RunChromeLocalChatParams {
  systemPrompt?: string;
  userPrompt: string;
  model?: string;
  outputLanguage?: ChromeAILanguageCode;
  temperature?: number;
  signal?: AbortSignal;
  onPhase?: (phase: ChromeLocalPipelinePhase) => void;
}

export interface RunChromeLocalChatResult {
  outputText: string;
  modelUsed: string;
  latencyMs: number;
  usedTranslationPipeline?: boolean;
}

export async function runChromeLocalChat(
  params: RunChromeLocalChatParams
): Promise<RunChromeLocalChatResult> {
  try {
    const client = getSharedChromeClient();
    const messages: CompatibleAIMessage[] = [];
    if (params.systemPrompt?.trim()) {
      messages.push({ role: 'system', content: params.systemPrompt.trim() });
    }
    messages.push({ role: 'user', content: params.userPrompt });

    const res = await client.chat({
      model: params.model || 'gemini-nano',
      messages,
      temperature: params.temperature,
      outputLanguage: params.outputLanguage || 'vi',
      signal: params.signal,
    });

    return {
      outputText: res.content.trim(),
      modelUsed: res.model || 'gemini-nano',
      latencyMs: res.latencyMs,
    };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

/**
 * Streams text locally from Chrome Built-in AI (`Gemini Nano`) with sentence-level Vietnamese streaming.
 */
export async function streamChromeLocalChat(params: {
  systemPrompt?: string;
  userPrompt: string;
  outputLanguage?: ChromeAILanguageCode;
  temperature?: number;
  signal?: AbortSignal;
  onChunk: (delta: string, accumulated: string) => void;
}): Promise<{ outputText: string; modelUsed: string }> {
  try {
    let accumulated = '';
    const full = await streamText(
      params.userPrompt,
      {
        systemPrompt: params.systemPrompt?.trim() || undefined,
        outputLanguage: params.outputLanguage || 'vi',
        autoDetectVietnamese: true,
        viStreamMode: 'sentence',
        temperature: params.temperature,
        signal: params.signal,
      },
      (delta) => {
        accumulated += delta;
        params.onChunk(delta, accumulated);
      }
    );
    return {
      outputText: (full || accumulated).trim(),
      modelUsed: 'gemini-nano (stream)',
    };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeSummarizeText(
  text: string,
  options?: {
    type?: SummarizerType;
    length?: SummarizerLength;
    outputLanguage?: ChromeAILanguageCode;
    context?: string;
    signal?: AbortSignal;
  }
): Promise<{ outputText: string; engine: 'summarizer-small-expert' | 'gemini-nano' }> {
  const clean = text.trim();
  if (!clean) {
    throw new Error(
      resolveChromeAiLocale() === 'en'
        ? 'No text provided to summarize.'
        : 'Chưa có văn bản để tóm tắt.'
    );
  }

  try {
    const health = await checkSystemHealth();
    if (health.tasks.summarizer?.ready && (!options?.outputLanguage || options.outputLanguage === 'en')) {
      const result = await summarize(clean.slice(0, 16_000), {
        type: options?.type || 'key-points',
        format: 'markdown',
        length: options?.length || 'medium',
        context: options?.context,
        signal: options?.signal,
      });
      return { outputText: result.trim(), engine: 'summarizer-small-expert' };
    }

    // For Vietnamese or when Summarizer expert model is not yet installed, use LanguageModel + vi<->en pipeline
    const res = await generateText(
      `Tóm tắt ngắn gọn, rõ ràng các điểm chính quan trọng nhất của văn bản sau:\n\n${clean.slice(0, 14_000)}`,
      {
        systemPrompt:
          options?.context ||
          'Bạn là chuyên viên tổng hợp văn bản hành chính & hợp đồng Việt Nam. Trình bày súc tích bằng gạch đầu dòng.',
        outputLanguage: options?.outputLanguage || 'vi',
        autoDetectVietnamese: true,
        signal: options?.signal,
      }
    );
    return { outputText: res.content.trim(), engine: 'gemini-nano' };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeRewriteText(
  text: string,
  options?: {
    tone?: RewriterTone;
    context?: string;
    outputLanguage?: ChromeAILanguageCode;
    signal?: AbortSignal;
  }
): Promise<{ outputText: string; engine: 'rewriter-small-expert' | 'gemini-nano' }> {
  const clean = text.trim();
  if (!clean) {
    throw new Error(
      resolveChromeAiLocale() === 'en'
        ? 'No text provided to rewrite.'
        : 'Chưa có văn bản để viết lại.'
    );
  }

  try {
    const health = await checkSystemHealth();
    if (health.tasks.rewriter?.ready && options?.outputLanguage === 'en') {
      const result = await rewrite(clean.slice(0, 12_000), {
        tone: options?.tone || 'more-formal',
        format: 'plain-text',
        context: options?.context,
        signal: options?.signal,
      });
      return { outputText: result.trim(), engine: 'rewriter-small-expert' };
    }

    const toneInstruction =
      options?.tone === 'more-casual'
        ? 'tự nhiên, thân thiện và dễ hiểu hơn'
        : options?.tone === 'as-is'
        ? 'mạch lạc, rõ ý hơn nhưng giữ nguyên giọng điệu'
        : 'trang trọng, chuẩn văn phong hành chính & pháp lý Việt Nam';

    const res = await generateText(
      `Viết lại đoạn văn bản sau theo văn phong ${toneInstruction}, giữ nguyên số liệu và ý chính:\n\n${clean.slice(0, 12_000)}`,
      {
        systemPrompt:
          options?.context ||
          'Chỉ trả về nội dung đã viết lại hoàn chỉnh, không giải thích dài dòng.',
        outputLanguage: options?.outputLanguage || 'vi',
        autoDetectVietnamese: true,
        signal: options?.signal,
      }
    );
    return { outputText: res.content.trim(), engine: 'gemini-nano' };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeDraftText(
  prompt: string,
  options?: {
    context?: string;
    outputLanguage?: ChromeAILanguageCode;
    signal?: AbortSignal;
  }
): Promise<{ outputText: string; engine: 'writer-small-expert' | 'gemini-nano' }> {
  const clean = prompt.trim();
  if (!clean) {
    throw new Error(
      resolveChromeAiLocale() === 'en'
        ? 'Please enter a drafting prompt.'
        : 'Vui lòng nhập yêu cầu soạn thảo.'
    );
  }

  try {
    const health = await checkSystemHealth();
    if (health.tasks.writer?.ready && options?.outputLanguage === 'en') {
      const result = await write(clean, {
        tone: 'formal',
        format: 'plain-text',
        context: options?.context,
        signal: options?.signal,
      });
      return { outputText: result.trim(), engine: 'writer-small-expert' };
    }

    const res = await generateText(clean, {
      systemPrompt: options?.context,
      outputLanguage: options?.outputLanguage || 'vi',
      autoDetectVietnamese: true,
      signal: options?.signal,
    });
    return { outputText: res.content.trim(), engine: 'gemini-nano' };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeProofreadText(
  text: string,
  signal?: AbortSignal
): Promise<{
  correctedText: string;
  corrections: ProofreadResult['corrections'];
  engine: 'proofreader-small-expert' | 'gemini-nano';
}> {
  const clean = text.trim();
  if (!clean) {
    throw new Error(
      resolveChromeAiLocale() === 'en'
        ? 'No text provided to proofread.'
        : 'Chưa có văn bản để soát lỗi.'
    );
  }

  try {
    const health = await checkSystemHealth();
    if (health.tasks.proofreader?.ready) {
      const res = await proofread(clean.slice(0, 12_000), { signal });
      return {
        correctedText: res.correctedInput,
        corrections: res.corrections || [],
        engine: 'proofreader-small-expert',
      };
    }

    const res = await generateText(
      `Soát và sửa lỗi chính tả, dấu câu, viết hoa cho văn bản sau. Chỉ trả về văn bản đã sửa hoàn chỉnh:\n\n${clean.slice(0, 12_000)}`,
      {
        systemPrompt: 'Bạn là biên tập viên rà soát chính tả và thể thức văn bản Việt Nam.',
        outputLanguage: 'vi',
        autoDetectVietnamese: true,
        signal,
      }
    );
    return {
      correctedText: res.content.trim(),
      corrections: [],
      engine: 'gemini-nano',
    };
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

/**
 * Translates plain text or a key-value map while preserving `{{placeholders}}` verbatim.
 */
export async function chromeTranslateText(
  text: string,
  sourceLang: 'vi' | 'en',
  targetLang: 'vi' | 'en',
  signal?: AbortSignal
): Promise<string> {
  const clean = text.trim();
  if (!clean || sourceLang === targetLang) return text;
  try {
    const translated = await translateJSON(
      { content: clean },
      sourceLang,
      targetLang,
      undefined,
      {
        signal,
        autoDownload: false,
        placeholderPatterns: [/\{\{[^}]+\}\}/g, /\{[a-zA-Z0-9_.-]+\}/g],
      }
    );
    return translated.content;
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeTranslateRecord<T extends Record<string, string>>(
  values: T,
  sourceLang: 'vi' | 'en',
  targetLang: 'vi' | 'en',
  onProgress?: (progress: TranslateObjectProgress) => void,
  signal?: AbortSignal
): Promise<T> {
  if (sourceLang === targetLang) return values;
  try {
    return await translateObject(values, sourceLang, targetLang, onProgress, {
      signal,
      autoDownload: false,
      placeholderPatterns: [/\{\{[^}]+\}\}/g, /\{[a-zA-Z0-9_.-]+\}/g],
    });
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export async function chromeExtractStructuredJson<T = Record<string, unknown>>(
  rawText: string,
  schemaDescription: string,
  responseSchema?: Record<string, unknown>,
  signal?: AbortSignal
): Promise<T> {
  const clean = rawText.trim();
  if (!clean) {
    throw new Error(
      resolveChromeAiLocale() === 'en'
        ? 'Please paste source text to extract.'
        : 'Vui lòng dán văn bản nguồn để trích xuất.'
    );
  }
  try {
    return await extractJSON<T>(clean.slice(0, 12_000), schemaDescription, {
      responseSchema,
      signal,
      temperature: 0.1,
    });
  } catch (err) {
    throw new Error(formatChromeAiError(err));
  }
}

export {
  CHROME_AI_ERROR_CODES,
  CHROME_SYSTEM_RESERVED_MODELS,
  CHROME_TASK_MODEL_CATALOG,
  ChromeAIError,
  ChromeAIModelNotReadyError,
  ChromeAIUnsupportedError,
  smartRouter,
  toChromeAIError,
};

export type {
  AllModelsStatusReport,
  ChromeAIAvailability,
  ChromeAIDownloadProgress,
  ChromeAIDownloadStage,
  ChromeAIErrorCode,
  ChromeAITaskType,
  ChromeLocalAIStatus,
  ChromeLocalOverallStatus,
  ChromeModelCategory,
  ChromeTaskCatalogEntry,
  LanguageDetectionResult,
  ModelStatusEntry,
  SystemHealthReport,
  SystemReservedModelInfo,
  TranslateObjectProgress,
};
