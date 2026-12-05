import {
  isChromeLocalProvider,
  isLoopbackUrl,
  type ProviderHealthStatus,
  type UserAiProvider,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import {
  CHROME_AI_MODEL_IDS,
  formatChromeAiError,
  formatChromeOverallStatusReason,
  getChromeAllModelsStatus,
  getChromeModelCatalogMeta,
  resolveChromeAiLocale,
  resolveChromeTaskTypeFromModelId,
} from '@/lib/ai/chrome-ai-service';
import { getProviderCredentials, getSessionSecret } from '@/lib/providers/session-vault';
import { getStorageQuotaEstimate } from '@/lib/cache/offline-db';

export interface ProviderTestOutput {
  status: ProviderHealthStatus;
  message: string;
  latencyMs: number;
  models?: string[];
  quotaRemaining?: string;
  usedMb?: number;
  checkedAt: string;
}

function stripLocalBase(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/models\/?$/i, '')
    .replace(/\/+$/, '');
}

/**
 * Fetch available model catalog from the provider without running a completion test.
 */
export async function fetchAiProviderModels(
  provider: UserAiProvider,
  overrideSecret?: string
): Promise<ProviderTestOutput> {
  const checkedAt = new Date().toISOString();
  const started = performance.now();

  if (isChromeLocalProvider(provider)) {
    const locale = resolveChromeAiLocale();
    const isEn = locale === 'en';
    const defaultChromeModels = [...CHROME_AI_MODEL_IDS];
    try {
      const report = await getChromeAllModelsStatus();
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const readyCount = report.models.filter((m) => m.ready).length;
      const totalCount = report.models.length;
      const browserSupported = report.models.some((m) => m.supported);
      const discoveredModels = report.models.map((m) =>
        m.id === 'language-model' ? 'gemini-nano' : m.id
      );
      const models = discoveredModels.length > 0 ? discoveredModels : defaultChromeModels;

      if (report.overallStatus === 'READY') {
        return {
          status: 'healthy',
          message: isEn
            ? `Chrome Built-in AI ready (${readyCount}/${totalCount} models available · 100% offline).`
            : `Chrome Built-in AI sẵn sàng (${readyCount}/${totalCount} mô hình khả dụng · 100% offline).`,
          latencyMs,
          models,
          checkedAt,
        };
      }
      if (report.overallStatus === 'NEEDS_DOWNLOAD' || report.overallStatus === 'DOWNLOADING') {
        return {
          status: 'idle',
          message: formatChromeOverallStatusReason(report.overallStatus, browserSupported, locale),
          latencyMs,
          models,
          checkedAt,
        };
      }
      return {
        status: 'error',
        message: formatChromeOverallStatusReason(report.overallStatus, browserSupported, locale),
        latencyMs,
        models,
        checkedAt,
      };
    } catch (err) {
      return {
        status: 'error',
        message: formatChromeAiError(err, locale),
        latencyMs: Math.round(performance.now() - started),
        models: defaultChromeModels,
        checkedAt,
      };
    }
  }

  if (provider.mode === 'browser_local' || isLoopbackUrl(provider.baseUrl)) {
    const cleanBase = stripLocalBase(provider.baseUrl);
    const secret = overrideSecret ?? getSessionSecret(provider.id);

    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (secret) headers.Authorization = `Bearer ${secret}`;

      const resp = await fetch(`${cleanBase}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(9000),
      });
      const latencyMs = Math.round(performance.now() - started);

      if (resp.status === 401 || resp.status === 403) {
        return {
          status: 'auth_error',
          message: `Từ chối xác thực (HTTP ${resp.status}). Kiểm tra token phiên.`,
          latencyMs,
          models: [],
          checkedAt,
        };
      }
      if (resp.ok) {
        const json = await resp.json().catch(() => ({}));
        const rawList = Array.isArray(json)
          ? json
          : Array.isArray(json?.data)
          ? json.data
          : Array.isArray(json?.models)
          ? json.models
          : [];
        const models: string[] = rawList
          .map((m: unknown) => {
            if (typeof m === 'string') return m;
            if (m && typeof m === 'object') {
              const rec = m as { id?: string; name?: string };
              return rec.id || rec.name || '';
            }
            return '';
          })
          .filter(Boolean)
          .slice(0, 250);
        return {
          status: 'healthy',
          message:
            models.length > 0
              ? `Tải thành công ${models.length} model cục bộ.`
              : 'Kết nối cục bộ thành công nhưng không có danh sách model.',
          latencyMs,
          models,
          checkedAt,
        };
      }
    } catch {
      // Fall through to Ollama native /api/tags
    }

    try {
      const ollamaRoot = cleanBase.replace(/\/v1$/, '');
      const resp = await fetch(`${ollamaRoot}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(9000),
      });
      const latencyMs = Math.round(performance.now() - started);
      if (!resp.ok) {
        return {
          status: 'error',
          message: `Dịch vụ cục bộ trả HTTP ${resp.status}.`,
          latencyMs,
          models: [],
          checkedAt,
        };
      }
      const json = await resp.json().catch(() => ({}));
      const models: string[] = Array.isArray(json?.models)
        ? json.models
            .map((m: { name?: string }) => (typeof m?.name === 'string' ? m.name : ''))
            .filter(Boolean)
            .slice(0, 250)
        : [];
      return {
        status: 'healthy',
        message: `Kết nối Ollama cục bộ thành công · Tải được ${models.length} model.`,
        latencyMs,
        models,
        checkedAt,
      };
    } catch {
      return {
        status: 'error',
        message:
          'Không kết nối được dịch vụ cục bộ. Kiểm tra máy chủ đã bật và cho phép CORS (VD: OLLAMA_ORIGINS=*).',
        latencyMs: Math.round(performance.now() - started),
        models: [],
        checkedAt,
      };
    }
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'error',
      message: 'Thiết bị đang ngoại tuyến. Không thể tải danh sách model từ đám mây.',
      latencyMs: 0,
      models: [],
      checkedAt,
    };
  }

  try {
    const secret =
      provider.adapterType === 'google_gemini_server'
        ? undefined
        : overrideSecret ?? getSessionSecret(provider.id);

    const resp = await fetch('/api/v1/providers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'ai',
        action: 'list_models',
        adapterType: provider.adapterType,
        baseUrl: provider.baseUrl,
        apiKey: secret,
      }),
    });

    const json = await resp.json().catch(() => ({}));
    const latencyMs =
      typeof json?.data?.latencyMs === 'number'
        ? json.data.latencyMs
        : Math.round(performance.now() - started);

    if (!resp.ok && !json?.data?.status) {
      return {
        status: 'error',
        message: json?.error?.message || `Không thể tải danh sách model (HTTP ${resp.status}).`,
        latencyMs,
        models: [],
        checkedAt,
      };
    }

    const status = (json?.data?.status || 'error') as ProviderHealthStatus;
    const models = Array.isArray(json?.data?.models) ? (json.data.models as string[]) : [];

    return {
      status,
      message: json?.data?.message || 'Hoàn tất tải danh sách model.',
      latencyMs,
      models,
      quotaRemaining:
        typeof json?.data?.quotaRemaining === 'string' ? json.data.quotaRemaining : undefined,
      checkedAt,
    };
  } catch {
    return {
      status: 'error',
      message: 'Lỗi mạng khi tải danh sách model từ máy chủ.',
      latencyMs: Math.round(performance.now() - started),
      models: [],
      checkedAt,
    };
  }
}

/**
 * Test ONLY the currently selected model on the provider.
 */
export async function testAiProviderConnection(
  provider: UserAiProvider,
  overrideSecret?: string
): Promise<ProviderTestOutput> {
  const checkedAt = new Date().toISOString();
  const started = performance.now();
  const targetModel = provider.selectedModel?.trim() || provider.models[0] || '';

  // 0. Chrome Built-in AI (Gemini Nano + Small Expert Models on-device)
  if (isChromeLocalProvider(provider)) {
    const locale = resolveChromeAiLocale();
    const isEn = locale === 'en';
    try {
      const report = await getChromeAllModelsStatus();
      const latencyMs = Math.max(1, Math.round(performance.now() - started));
      const taskId = resolveChromeTaskTypeFromModelId(targetModel) || 'language-model';
      const entry = report.byId[taskId];
      const meta = getChromeModelCatalogMeta(taskId, locale);
      const browserSupported = report.models.some((m) => m.supported);

      if (entry?.ready) {
        if (taskId === 'language-model') {
          const viReady =
            report.translatorPairs.viToEn === 'available' &&
            report.translatorPairs.enToVi === 'available';
          return {
            status: 'healthy',
            message: isEn
              ? `${meta.title} (${meta.internalModelName}) ready (${latencyMs} ms · Vietnamese pipeline: ${
                  viReady ? 'Ready' : 'English direct'
                }).`
              : `${meta.title} (${meta.internalModelName}) sẵn sàng (${latencyMs} ms · Cầu nối tiếng Việt: ${
                  viReady ? 'Có' : 'Tiếng Anh trực tiếp'
                }).`,
            latencyMs,
            checkedAt,
          };
        }
        return {
          status: 'healthy',
          message: isEn
            ? `${meta.title} (${meta.internalModelName} · ${meta.estimatedSize}) is ready offline (${latencyMs} ms).`
            : `${meta.title} (${meta.internalModelName} · ${meta.estimatedSize}) đã sẵn sàng ngoại tuyến (${latencyMs} ms).`,
          latencyMs,
          checkedAt,
        };
      }

      if (entry?.needsDownload || entry?.downloading) {
        return {
          status: 'idle',
          message: entry.downloading
            ? isEn
              ? `${meta.title} (${meta.estimatedSize}) is currently downloading in Chrome...`
              : `Chrome đang tải ${meta.title} (${meta.estimatedSize}) xuống thiết bị...`
            : isEn
            ? `${meta.title} (${meta.estimatedSize}) is downloadable. Click download on the Chrome Built-in AI card above.`
            : `${meta.title} (${meta.estimatedSize}) chưa được tải về máy. Hãy bấm nút tải tương ứng ở bảng trạng thái Chrome Built-in AI phía trên.`,
          latencyMs,
          checkedAt,
        };
      }

      return {
        status: 'error',
        message: formatChromeOverallStatusReason(report.overallStatus, browserSupported, locale),
        latencyMs,
        checkedAt,
      };
    } catch (err) {
      return {
        status: 'error',
        message: formatChromeAiError(err, locale),
        latencyMs: Math.round(performance.now() - started),
        checkedAt,
      };
    }
  }

  // 1. Browser-direct loopback provider (Ollama, LM Studio, local OpenAI-compatible)
  if (provider.mode === 'browser_local' || isLoopbackUrl(provider.baseUrl)) {
    const cleanBase = stripLocalBase(provider.baseUrl);
    const secret = overrideSecret ?? getSessionSecret(provider.id);

    if (targetModel) {
      try {
        const headers: Record<string, string> = {
          Accept: 'application/json',
          'Content-Type': 'application/json',
        };
        if (secret) headers.Authorization = `Bearer ${secret}`;

        const resp = await fetch(`${cleanBase}/chat/completions`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: targetModel,
            max_tokens: 4,
            messages: [{ role: 'user', content: 'Reply OK' }],
          }),
          signal: AbortSignal.timeout(12000),
        });
        const latencyMs = Math.round(performance.now() - started);

        if (resp.status === 429) {
          return {
            status: 'quota_exceeded',
            message: `Model ${targetModel}: Hết hạn mức (HTTP 429).`,
            latencyMs,
            checkedAt,
          };
        }
        if (resp.status === 401 || resp.status === 403) {
          return {
            status: 'auth_error',
            message: `Từ chối xác thực (HTTP ${resp.status}). Kiểm tra token phiên.`,
            latencyMs,
            checkedAt,
          };
        }
        if (resp.ok) {
          return {
            status: 'healthy',
            message: `Model ${targetModel} hoạt động ổn định (${latencyMs} ms).`,
            latencyMs,
            checkedAt,
          };
        }
      } catch {
        // Fall through to Ollama native /api/generate
      }

      try {
        const ollamaRoot = cleanBase.replace(/\/v1$/, '');
        const resp = await fetch(`${ollamaRoot}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: targetModel,
            prompt: 'Reply OK',
            stream: false,
            options: { num_predict: 4 },
          }),
          signal: AbortSignal.timeout(12000),
        });
        const latencyMs = Math.round(performance.now() - started);
        if (resp.ok) {
          return {
            status: 'healthy',
            message: `Model ${targetModel} trên Ollama hoạt động ổn định (${latencyMs} ms).`,
            latencyMs,
            checkedAt,
          };
        }
        return {
          status: 'error',
          message: `Model ${targetModel} phản hồi lỗi HTTP ${resp.status} trên Ollama cục bộ.`,
          latencyMs,
          checkedAt,
        };
      } catch {
        return {
          status: 'error',
          message:
            'Không kết nối được dịch vụ cục bộ. Kiểm tra máy chủ đã bật và cho phép CORS (VD: OLLAMA_ORIGINS=*).',
          latencyMs: Math.round(performance.now() - started),
          checkedAt,
        };
      }
    }

    return fetchAiProviderModels(provider, overrideSecret);
  }

  // 2. Cloud / Server-side provider tested via SSRF-protected API route
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'error',
      message: 'Thiết bị đang ngoại tuyến. Không thể kiểm tra nhà cung cấp đám mây.',
      latencyMs: 0,
      checkedAt,
    };
  }

  try {
    const secret =
      provider.adapterType === 'google_gemini_server'
        ? undefined
        : overrideSecret ?? getSessionSecret(provider.id);

    const resp = await fetch('/api/v1/providers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'ai',
        action: 'test',
        adapterType: provider.adapterType,
        baseUrl: provider.baseUrl,
        model: targetModel || undefined,
        apiKey: secret,
      }),
    });

    const json = await resp.json().catch(() => ({}));
    const latencyMs =
      typeof json?.data?.latencyMs === 'number'
        ? json.data.latencyMs
        : Math.round(performance.now() - started);

    if (!resp.ok && !json?.data?.status) {
      return {
        status: 'error',
        message: json?.error?.message || `Kiểm tra kết nối thất bại (HTTP ${resp.status}).`,
        latencyMs,
        checkedAt,
      };
    }

    const status = (json?.data?.status || 'error') as ProviderHealthStatus;
    return {
      status,
      message: json?.data?.message || 'Hoàn tất kiểm tra kết nối.',
      latencyMs,
      quotaRemaining:
        typeof json?.data?.quotaRemaining === 'string' ? json.data.quotaRemaining : undefined,
      checkedAt,
    };
  } catch {
    return {
      status: 'error',
      message: 'Lỗi mạng khi gọi điểm kiểm tra máy chủ.',
      latencyMs: Math.round(performance.now() - started),
      checkedAt,
    };
  }
}

export async function testStorageProviderConnection(
  storage: UserStorageProvider,
  overrideSecret?: string,
  overrideCredentials?: Record<string, string>
): Promise<ProviderTestOutput & { accountLabel?: string }> {
  const checkedAt = new Date().toISOString();
  const started = performance.now();

  if (storage.driver === 'local_idb') {
    const est = await getStorageQuotaEstimate();
    const usedMb = Number((est.usedBytes / (1024 * 1024)).toFixed(2));
    const pct = storage.maxQuotaMb > 0 ? Math.round((usedMb / storage.maxQuotaMb) * 100) : 0;
    const quotaExceeded = storage.maxQuotaMb > 0 && usedMb >= storage.maxQuotaMb;

    return {
      status: quotaExceeded ? 'quota_exceeded' : 'healthy',
      message: quotaExceeded
        ? `Đã vượt ngưỡng dung lượng cục bộ (${usedMb} / ${storage.maxQuotaMb} MB).`
        : `IndexedDB hoạt động ổn định · Đã dùng ${usedMb} MB (${pct}% hạn mức).`,
      latencyMs: Math.max(1, Math.round(performance.now() - started)),
      usedMb,
      quotaRemaining: `${Math.max(0, storage.maxQuotaMb - usedMb).toFixed(1)} MB khả dụng`,
      checkedAt,
    };
  }

  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      status: 'error',
      message: 'Đang ngoại tuyến. Không thể kiểm tra điểm cuối Storage từ xa.',
      latencyMs: 0,
      checkedAt,
    };
  }

  try {
    const storedCreds = getProviderCredentials(storage.id);
    const mergedCreds: Record<string, string> = {
      ...storedCreds,
      ...(overrideCredentials || {}),
    };
    const secret = overrideSecret ?? getSessionSecret(storage.id);
    const resp = await fetch('/api/v1/providers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'storage',
        driver: storage.driver,
        baseUrl: storage.endpoint || undefined,
        bucket: storage.bucket || undefined,
        region: storage.region || undefined,
        apiKey: secret,
        credentials: Object.keys(mergedCreds).length > 0 ? mergedCreds : undefined,
      }),
    });

    const json = await resp.json().catch(() => ({}));
    const latencyMs =
      typeof json?.data?.latencyMs === 'number'
        ? json.data.latencyMs
        : Math.round(performance.now() - started);

    if (!resp.ok && !json?.data?.status) {
      return {
        status: 'error',
        message: json?.error?.message || `Không thể kiểm tra Storage (HTTP ${resp.status}).`,
        latencyMs,
        checkedAt,
      };
    }

    return {
      status: (json?.data?.status || 'error') as ProviderHealthStatus,
      message: json?.data?.message || 'Hoàn tất kiểm tra Storage.',
      latencyMs,
      accountLabel:
        typeof json?.data?.accountLabel === 'string' ? json.data.accountLabel : undefined,
      checkedAt,
    };
  } catch {
    return {
      status: 'error',
      message: 'Lỗi kết nối mạng khi kiểm tra điểm cuối Storage.',
      latencyMs: Math.round(performance.now() - started),
      checkedAt,
    };
  }
}
