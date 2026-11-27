import {
  isLoopbackUrl,
  type ProviderHealthStatus,
  type UserAiProvider,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import { getSessionSecret } from '@/lib/providers/session-vault';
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

export async function testAiProviderConnection(
  provider: UserAiProvider,
  overrideSecret?: string
): Promise<ProviderTestOutput> {
  const checkedAt = new Date().toISOString();
  const started = performance.now();

  // 1. Browser-direct loopback provider (Ollama, FreeLLMAPI, OpenCode local)
  if (provider.mode === 'browser_local' || isLoopbackUrl(provider.baseUrl)) {
    const cleanBase = provider.baseUrl.replace(/\/+$/, '');
    const secret = overrideSecret ?? getSessionSecret(provider.id);

    // Try OpenAI-compatible /models first
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (secret) headers.Authorization = `Bearer ${secret}`;

      const resp = await fetch(`${cleanBase}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(7000),
      });
      const latencyMs = Math.round(performance.now() - started);

      if (resp.status === 429) {
        return {
          status: 'quota_exceeded',
          message: 'Hết hạn mức (HTTP 429) trên dịch vụ cục bộ.',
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
        const json = await resp.json().catch(() => ({}));
        const models: string[] = Array.isArray(json?.data)
          ? json.data
              .map((m: { id?: string }) => (typeof m?.id === 'string' ? m.id : ''))
              .filter(Boolean)
              .slice(0, 60)
          : [];
        return {
          status: 'healthy',
          message:
            models.length > 0
              ? `Kết nối cục bộ thành công · Phát hiện ${models.length} model.`
              : 'Kết nối cục bộ thành công.',
          latencyMs,
          models: models.length > 0 ? models : provider.models,
          checkedAt,
        };
      }
    } catch {
      // Fall through to Ollama native /api/tags check
    }

    // Fallback: Ollama native /api/tags (strip trailing /v1 if present)
    try {
      const ollamaRoot = cleanBase.replace(/\/v1$/, '');
      const resp = await fetch(`${ollamaRoot}/api/tags`, {
        method: 'GET',
        signal: AbortSignal.timeout(7000),
      });
      const latencyMs = Math.round(performance.now() - started);
      if (!resp.ok) {
        return {
          status: 'error',
          message: `Dịch vụ cục bộ trả HTTP ${resp.status}.`,
          latencyMs,
          checkedAt,
        };
      }
      const json = await resp.json().catch(() => ({}));
      const models: string[] = Array.isArray(json?.models)
        ? json.models
            .map((m: { name?: string }) => (typeof m?.name === 'string' ? m.name : ''))
            .filter(Boolean)
            .slice(0, 60)
        : [];
      return {
        status: 'healthy',
        message: `Kết nối Ollama cục bộ thành công · Tìm thấy ${models.length} model.`,
        latencyMs,
        models: models.length > 0 ? models : provider.models,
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
        message: json?.error?.message || `Kiểm tra kết nối thất bại (HTTP ${resp.status}).`,
        latencyMs,
        checkedAt,
      };
    }

    const status = (json?.data?.status || 'error') as ProviderHealthStatus;
    const models = Array.isArray(json?.data?.models) && json.data.models.length > 0
      ? (json.data.models as string[])
      : provider.models;

    return {
      status,
      message: json?.data?.message || 'Hoàn tất kiểm tra kết nối.',
      latencyMs,
      models,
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
  overrideSecret?: string
): Promise<ProviderTestOutput> {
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
    const secret = overrideSecret ?? getSessionSecret(storage.id);
    const resp = await fetch('/api/v1/providers/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'storage',
        driver: storage.driver,
        endpoint: storage.endpoint,
        bucket: storage.bucket,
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
        message: json?.error?.message || `Không thể kiểm tra Storage (HTTP ${resp.status}).`,
        latencyMs,
        checkedAt,
      };
    }

    return {
      status: (json?.data?.status || 'error') as ProviderHealthStatus,
      message: json?.data?.message || 'Hoàn tất kiểm tra Storage.',
      latencyMs,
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
