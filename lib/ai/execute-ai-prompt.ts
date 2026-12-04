import {
  isChromeLocalProvider,
  isLoopbackUrl,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import {
  buildPresetSystemPrompt,
  type AiPresetOutputFormat,
  type AiPromptPreset,
} from '@/shared/ai/presets';
import { getChromeLocalStatus, runChromeLocalChat } from '@/lib/ai/chrome-ai-service';
import { saveAiProvider, saveJob } from '@/lib/cache/offline-db';
import { getSessionSecret } from '@/lib/providers/session-vault';

export interface AiImageInput {
  base64: string;
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  label?: string;
}

export interface ExecuteAiPromptParams {
  aiProviders: UserAiProvider[];
  providerId?: string;
  model?: string;
  task?: 'custom-prompt' | 'ai-extract';
  prompt: string;
  text?: string;
  images?: AiImageInput[];
  preset?: AiPromptPreset | null;
  outputFormat?: AiPresetOutputFormat;
  isOnline: boolean;
  jobLabel?: string;
  inputSummary?: string;
  signal?: AbortSignal;
  onDataChanged?: () => Promise<void>;
}

export interface ExecuteAiPromptResult {
  outputText: string;
  modelUsed: string;
  providerName: string;
  format: AiPresetOutputFormat;
  suggestedFilename?: string;
}

export function resolveActiveAiProvider(
  aiProviders: UserAiProvider[],
  preferredId?: string
): UserAiProvider | undefined {
  const active = aiProviders.filter((p) => p.isActive);
  const pool = active.length > 0 ? active : aiProviders;
  if (preferredId) {
    const found = pool.find((p) => p.id === preferredId);
    if (found) return found;
  }
  return pool.find((p) => p.isDefault) || pool[0];
}

export async function fileToAiImageInput(
  file: File | Blob,
  label?: string
): Promise<AiImageInput> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không đọc được dữ liệu ảnh.'));
    reader.readAsDataURL(file);
  });
  const [metaPart, base64] = dataUrl.split(',');
  const mimeMatch = metaPart.match(/data:(image\/[a-z0-9.+-]+);/i);
  const rawMime = (mimeMatch?.[1] || 'image/jpeg').toLowerCase();
  const mime: AiImageInput['mime'] =
    rawMime === 'image/png' || rawMime === 'image/webp' ? rawMime : 'image/jpeg';
  return { base64: base64 || '', mime, label };
}

function createRequestSignal(externalSignal?: AbortSignal, timeoutMs = 120_000): {
  signal: AbortSignal;
  cleanup: () => void;
} {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error('Yêu cầu AI quá thời gian chờ (timeout).'));
  }, timeoutMs);

  const onExternalAbort = () => {
    controller.abort(externalSignal?.reason || new Error('Đã dừng xử lý theo yêu cầu.'));
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExternalAbort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    },
  };
}

export async function executeAiPrompt(
  params: ExecuteAiPromptParams
): Promise<ExecuteAiPromptResult> {
  const provider = resolveActiveAiProvider(params.aiProviders, params.providerId);
  const chosenModel =
    params.model?.trim() ||
    provider?.selectedModel?.trim() ||
    provider?.models?.[0] ||
    'gemini-4-hydrogen';

  const effectiveFormat: AiPresetOutputFormat =
    params.outputFormat && params.outputFormat !== 'auto'
      ? params.outputFormat
      : params.preset?.outputFormat || 'auto';

  const cleanPrompt = params.prompt.trim();
  const cleanText = (params.text || '').trim();
  const images = (params.images || []).filter((img) => img.base64);

  if (!cleanPrompt && !params.preset?.description?.trim()) {
    throw new Error('Vui lòng nhập yêu cầu (prompt) hoặc chọn một preset có hướng dẫn.');
  }
  if (!cleanText && images.length === 0 && !cleanPrompt) {
    throw new Error('Chưa có nội dung đầu vào để xử lý với AI.');
  }

  // 0. Chrome Built-in AI (Gemini Nano — 100% on-device & offline capable)
  if (provider && isChromeLocalProvider(provider)) {
    const systemPrompt = buildPresetSystemPrompt({
      outputFormat: effectiveFormat,
      preset: params.preset,
    });
    const userText = [
      cleanPrompt || `Thực hiện xử lý theo cấu hình preset "${params.preset?.name || 'Mặc định'}".`,
      cleanText ? `\n--- DỮ LIỆU ĐẦU VÀO ---\n${cleanText.slice(0, 14000)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const { signal, cleanup } = createRequestSignal(params.signal, 120_000);
    let chromeRes: Awaited<ReturnType<typeof runChromeLocalChat>>;
    try {
      chromeRes = await runChromeLocalChat({
        systemPrompt,
        userPrompt: userText,
        model: chosenModel || 'gemini-nano',
        outputLanguage: 'vi',
        signal,
      });
    } finally {
      cleanup();
    }

    if (params.jobLabel) {
      await saveJob({
        id: `job-ai-${crypto.randomUUID()}`,
        opId: 'ai.prompt-preset',
        label: params.jobLabel,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: params.inputSummary || params.preset?.name || 'Custom Prompt',
        outputSummary: `${provider.name} · ${chromeRes.modelUsed}`,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      if (params.onDataChanged) await params.onDataChanged();
    }

    return {
      outputText: chromeRes.outputText,
      modelUsed: chromeRes.modelUsed,
      providerName: provider.name,
      format: effectiveFormat,
    };
  }

  // 1. Browser-local loopback provider (Ollama, LM Studio, local OpenAI-compatible)
  if (provider && (provider.mode === 'browser_local' || isLoopbackUrl(provider.baseUrl))) {
    const cleanBase = provider.baseUrl
      .trim()
      .replace(/\/chat\/completions\/?$/i, '')
      .replace(/\/+$/, '');
    const secret = getSessionSecret(provider.id);
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (secret) headers.Authorization = `Bearer ${secret}`;

    const systemPrompt = buildPresetSystemPrompt({
      outputFormat: effectiveFormat,
      preset: params.preset,
    });

    const userText = [
      cleanPrompt || `Thực hiện xử lý theo cấu hình preset "${params.preset?.name || 'Mặc định'}".`,
      cleanText ? `\n--- DỮ LIỆU ĐẦU VÀO ---\n${cleanText.slice(0, 24000)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const userContent: unknown =
      images.length > 0
        ? [
            { type: 'text', text: userText },
            ...images.slice(0, 6).map((img) => ({
              type: 'image_url',
              image_url: { url: `data:${img.mime};base64,${img.base64}` },
            })),
          ]
        : userText;

    const { signal, cleanup } = createRequestSignal(params.signal, 90_000);
    let resp: Response;
    try {
      resp = await fetch(`${cleanBase}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: chosenModel,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
        }),
        signal,
      });
    } finally {
      cleanup();
    }

    if (!resp.ok) {
      throw new Error(
        `${provider.name} trả lỗi HTTP ${resp.status}. Kiểm tra máy chủ cục bộ đã bật và hỗ trợ CORS.`
      );
    }
    const json = await resp.json().catch(() => ({}));
    const outputText = String(
      json?.choices?.[0]?.message?.content || json?.message?.content || ''
    ).trim();

    if (params.jobLabel) {
      await saveJob({
        id: `job-ai-${crypto.randomUUID()}`,
        opId: 'ai.prompt-preset',
        label: params.jobLabel,
        runtime: 'browser',
        status: 'completed',
        progress: 100,
        inputSummary: params.inputSummary || params.preset?.name || 'Custom Prompt',
        outputSummary: `${provider.name} · ${chosenModel}`,
        createdAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      });
      if (params.onDataChanged) await params.onDataChanged();
    }

    return {
      outputText,
      modelUsed: chosenModel,
      providerName: provider.name,
      format: effectiveFormat,
    };
  }

  // 2. Cloud / Server-side provider via /api/v1/ai/tasks (with automatic Chrome Built-in AI offline fallback)
  if (!params.isOnline) {
    if (images.length === 0) {
      try {
        const chromeStatus = await getChromeLocalStatus(true);
        if (chromeStatus.overallStatus === 'READY') {
          const systemPrompt = buildPresetSystemPrompt({
            outputFormat: effectiveFormat,
            preset: params.preset,
          });
          const userText = [
            cleanPrompt || `Thực hiện xử lý theo cấu hình preset "${params.preset?.name || 'Mặc định'}".`,
            cleanText ? `\n--- DỮ LIỆU ĐẦU VÀO ---\n${cleanText.slice(0, 14000)}` : '',
          ]
            .filter(Boolean)
            .join('\n');

          const { signal, cleanup } = createRequestSignal(params.signal, 120_000);
          try {
            const fallbackRes = await runChromeLocalChat({
              systemPrompt,
              userPrompt: userText,
              model: 'gemini-nano',
              outputLanguage: 'vi',
              signal,
            });

            if (params.jobLabel) {
              await saveJob({
                id: `job-ai-${crypto.randomUUID()}`,
                opId: 'ai.prompt-preset',
                label: params.jobLabel,
                runtime: 'browser',
                status: 'completed',
                progress: 100,
                inputSummary: params.inputSummary || params.preset?.name || 'Custom Prompt',
                outputSummary: `Chrome Built-in AI (Offline) · ${fallbackRes.modelUsed}`,
                createdAt: new Date().toISOString(),
                finishedAt: new Date().toISOString(),
              });
              if (params.onDataChanged) await params.onDataChanged();
            }

            return {
              outputText: fallbackRes.outputText,
              modelUsed: fallbackRes.modelUsed,
              providerName: 'Chrome Built-in AI (Offline Fallback)',
              format: effectiveFormat,
            };
          } finally {
            cleanup();
          }
        }
      } catch {
        // Fall through to offline guidance error below
      }
    }

    throw new Error(
      'Thiết bị đang ngoại tuyến. Vui lòng kết nối mạng, tải model Chrome Built-in AI (Gemini Nano), hoặc chuyển sang Ollama cục bộ.'
    );
  }

  const secret =
    provider && provider.adapterType !== 'google_gemini_server'
      ? getSessionSecret(provider.id)
      : undefined;

  const { signal, cleanup } = createRequestSignal(params.signal, 120_000);
  let resp: Response;
  try {
    resp = await fetch('/api/v1/ai/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        task: params.task || 'custom-prompt',
        text: cleanText || undefined,
        prompt: cleanPrompt || undefined,
        outputFormat: effectiveFormat,
        preset: params.preset
          ? {
              name: params.preset.name,
              description: params.preset.description,
              sample: params.preset.sample,
              outputFormat: params.preset.outputFormat,
              categoryMode: params.preset.categoryMode,
              categories: params.preset.categories,
            }
          : undefined,
        images: images.length > 0 ? images.slice(0, 6) : undefined,
        provider: provider
          ? {
              adapterType: provider.adapterType,
              baseUrl: provider.baseUrl,
              model: chosenModel,
              apiKey: secret,
            }
          : undefined,
      }),
      signal,
    });
  } finally {
    cleanup();
  }

  const json = await resp.json().catch(() => ({}));
  if (!resp.ok || !json?.ok) {
    if (provider && (resp.status === 429 || resp.status === 401 || resp.status === 403)) {
      await saveAiProvider({
        ...provider,
        health: {
          ...provider.health,
          status: resp.status === 429 ? 'quota_exceeded' : 'auth_error',
          message: json?.error?.message || `HTTP ${resp.status}`,
          checkedAt: new Date().toISOString(),
        },
      });
      if (params.onDataChanged) await params.onDataChanged();
    }
    throw new Error(json?.error?.message || `AI trả lỗi HTTP ${resp.status}`);
  }

  const modelUsed = String(json?.data?.provenance?.model || chosenModel);
  const outputText = String(json?.data?.result?.outputText || '').trim();

  if (params.jobLabel) {
    await saveJob({
      id: `job-ai-${crypto.randomUUID()}`,
      opId: 'ai.prompt-preset',
      label: params.jobLabel,
      runtime: 'server',
      status: 'completed',
      progress: 100,
      inputSummary: params.inputSummary || params.preset?.name || 'Custom Prompt',
      outputSummary: `${provider?.name || 'Gemini'} · ${modelUsed}`,
      createdAt: new Date().toISOString(),
      finishedAt: new Date().toISOString(),
    });
    if (params.onDataChanged) await params.onDataChanged();
  }

  return {
    outputText,
    modelUsed,
    providerName: provider?.name || 'Google Gemini',
    format: effectiveFormat,
  };
}
