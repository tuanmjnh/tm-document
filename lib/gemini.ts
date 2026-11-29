import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || !apiKey.trim()) {
    throw new Error('GEMINI_API_KEY chưa được cấu hình trên máy chủ.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isTransientGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /503|UNAVAILABLE|high demand|overloaded|temporarily unavailable|ECONNRESET|ETIMEDOUT/i.test(
    msg
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function generateContentWithRetry(
  params: GenerateContentParameters,
  options?: { maxRetries?: number; fallbackModel?: string | null }
): Promise<{ response: GenerateContentResponse; modelUsed: string }> {
  const ai = getGeminiClient();
  const maxRetries = options?.maxRetries ?? 2;
  const fallbackModel =
    options?.fallbackModel === undefined ? FALLBACK_GEMINI_MODEL : options.fallbackModel;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const response = await ai.models.generateContent(params);
      return { response, modelUsed: params.model };
    } catch (err) {
      lastError = err;
      if (!isTransientGeminiError(err) || attempt === maxRetries) {
        break;
      }
      await sleep(700 * Math.pow(2, attempt));
    }
  }

  if (
    lastError &&
    isTransientGeminiError(lastError) &&
    fallbackModel &&
    fallbackModel !== params.model
  ) {
    try {
      const response = await ai.models.generateContent({
        ...params,
        model: fallbackModel,
      });
      return { response, modelUsed: fallbackModel };
    } catch (fallbackErr) {
      lastError = fallbackErr;
    }
  }

  throw lastError;
}
