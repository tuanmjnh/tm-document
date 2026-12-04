'use client';

import {
  checkChromeLocalAIStatus,
  checkSystemHealth,
  downloadChromeLocalModels,
  ensureModelReady,
  extractJSON,
  generateText,
  proofread,
  rewrite,
  streamText,
  summarize,
  toChromeAIError,
  translateObject,
  write,
  type ChromeAIDownloadProgress,
  type ChromeAILanguageCode,
  type ChromeAITaskType,
  type ChromeLocalAIStatus,
  type ChromeLocalPipelinePhase,
  type ProofreadResult,
  type RewriterTone,
  type SummarizerLength,
  type SummarizerType,
  type SystemHealthReport,
  type TranslateObjectProgress,
} from '@tuanmjnh/tm-chrome-ai';
import {
  createChromeLocalAIClient,
  type ChromeLocalAIClient,
  type CompatibleAIMessage,
} from '@tuanmjnh/tm-chrome-ai/ai-client';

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

export function formatChromeAiError(err: unknown): string {
  const chromeErr = toChromeAIError(err);
  switch (chromeErr.code) {
    case 'chrome-ai.unsupported':
    case 'chrome-ai.unavailable':
      return 'Trình duyệt hiện tại chưa hỗ trợ Chrome Built-in AI (Gemini Nano). Hãy dùng Chrome Desktop 138+ hoặc chuyển sang Gemini/Ollama.';
    case 'chrome-ai.needs-download':
      return 'Model Chrome Built-in AI chưa được tải về thiết bị. Hãy vào mục "Nhà cung cấp AI" và bấm "Tải model Chrome AI" trước.';
    case 'chrome-ai.downloading':
      return 'Model Chrome Built-in AI đang được tải xuống nền. Vui lòng đợi hoàn tất rồi thử lại.';
    case 'chrome-ai.quota-exceeded':
      return 'Nội dung vượt quá giới hạn ngữ cảnh của Gemini Nano cục bộ. Hãy rút gọn văn bản hoặc chuyển sang model Cloud.';
    case 'chrome-ai.aborted':
      return 'Đã dừng tác vụ Chrome Built-in AI theo yêu cầu.';
    default:
      return chromeErr.message || 'Không thể chạy tác vụ Chrome Built-in AI trên thiết bị.';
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
  if (!clean) throw new Error('Chưa có văn bản để tóm tắt.');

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
  if (!clean) throw new Error('Chưa có văn bản để viết lại.');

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
  if (!clean) throw new Error('Vui lòng nhập yêu cầu soạn thảo.');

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
  if (!clean) throw new Error('Chưa có văn bản để soát lỗi.');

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
    const translated = await translateObject(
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
  if (!clean) throw new Error('Vui lòng dán văn bản nguồn để trích xuất.');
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

export type {
  ChromeAIDownloadProgress,
  ChromeAITaskType,
  ChromeLocalAIStatus,
  SystemHealthReport,
  TranslateObjectProgress,
};
