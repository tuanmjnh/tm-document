import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { DEFAULT_GEMINI_MODEL, getGeminiClient, hasGeminiApiKey } from '@/lib/gemini';

const TestProviderSchema = z.object({
  kind: z.enum(['ai', 'storage']),
  adapterType: z.enum(['google_gemini_server', 'openai_compatible', 'anthropic']).optional(),
  baseUrl: z.string().max(500).optional(),
  apiKey: z.string().max(400).optional(),
  driver: z.string().max(60).optional(),
  bucket: z.string().max(120).optional(),
});

function validatePublicHttpsUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Địa chỉ URL endpoint không hợp lệ.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason: 'Máy chủ chỉ chấp nhận kết nối HTTPS công khai. Endpoint nội bộ (http://127.0.0.1) sẽ được kiểm tra trực tiếp từ trình duyệt.',
    };
  }

  const host = parsed.hostname.toLowerCase();
  const blockedPatterns = [
    /^localhost$/,
    /^127\./,
    /^10\./,
    /^192\.168\./,
    /^169\.254\./,
    /^0\./,
    /^::1$/,
    /^\[::1\]$/,
    /^fc00:/,
    /^fe80:/,
    /^172\.(1[6-9]|2\d|3[0-1])\./,
    /\.local$/,
    /\.internal$/,
  ];

  if (blockedPatterns.some((rx) => rx.test(host))) {
    return {
      ok: false,
      reason: 'Địa chỉ mạng nội bộ không được phép gọi từ máy chủ.',
    };
  }

  return { ok: true, url: parsed };
}

function normalizeModelsEndpoint(baseUrl: string, adapterType: 'openai_compatible' | 'anthropic'): string {
  const clean = baseUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/+$/, '');
  if (adapterType === 'anthropic') {
    return clean.endsWith('/models') ? clean : `${clean}/models`;
  }
  return clean.endsWith('/models') ? clean : `${clean}/models`;
}

function classifyHttpError(status: number, bodyText: string): {
  status: 'quota_exceeded' | 'auth_error' | 'error';
  message: string;
} {
  const lower = bodyText.toLowerCase();
  if (
    status === 429 ||
    status === 402 ||
    lower.includes('quota') ||
    lower.includes('rate_limit') ||
    lower.includes('rate limit') ||
    lower.includes('insufficient_quota') ||
    lower.includes('credit') ||
    lower.includes('billing')
  ) {
    return {
      status: 'quota_exceeded',
      message: `Hết hạn mức (Quota) hoặc bị giới hạn tần suất (HTTP ${status}). Hãy kiểm tra gói cước hoặc chuyển sang provider dự phòng.`,
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: 'auth_error',
      message: `Xác thực thất bại (HTTP ${status}). Khóa truy cập không hợp lệ hoặc không đủ quyền.`,
    };
  }
  return {
    status: 'error',
    message: `Endpoint phản hồi lỗi HTTP ${status}.`,
  };
}

export async function POST(req: NextRequest) {
  let payload: z.infer<typeof TestProviderSchema>;
  try {
    payload = TestProviderSchema.parse(await req.json());
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Thông số kiểm tra kết nối không hợp lệ.',
          details: err instanceof Error ? err.message : undefined,
        },
      },
      { status: 400 }
    );
  }

  const startedAt = Date.now();

  // 1. Server-side built-in Gemini health & quota probe
  if (payload.kind === 'ai' && payload.adapterType === 'google_gemini_server') {
    if (!hasGeminiApiKey()) {
      return NextResponse.json({
        ok: true,
        data: {
          status: 'auth_error',
          message: 'Chưa phát hiện GEMINI_API_KEY trong Settings > Secrets của ứng dụng.',
          latencyMs: Date.now() - startedAt,
          models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
        },
      });
    }
    try {
      const ai = getGeminiClient();
      const res = await ai.models.generateContent({
        model: DEFAULT_GEMINI_MODEL,
        contents: 'Trả lời duy nhất chữ OK.',
      });
      return NextResponse.json({
        ok: true,
        data: {
          status: 'healthy',
          message: `Kết nối Gemini máy chủ ổn định (${(res.text || 'OK').trim().slice(0, 16)}).`,
          latencyMs: Date.now() - startedAt,
          models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
          quotaRemaining: 'Hạn mức hoạt động bình thường',
        },
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Lỗi kết nối Gemini';
      const isQuota = /429|resource_exhausted|quota/i.test(rawMsg);
      const isAuth = /401|403|api_key_invalid|permission_denied/i.test(rawMsg);
      return NextResponse.json({
        ok: true,
        data: {
          status: isQuota ? 'quota_exceeded' : isAuth ? 'auth_error' : 'error',
          message: isQuota
            ? 'Gemini đã chạm giới hạn quota (429 RESOURCE_EXHAUSTED). Hãy thử lại sau hoặc chuyển provider dự phòng.'
            : isAuth
            ? 'Khóa GEMINI_API_KEY không hợp lệ hoặc bị từ chối quyền. Kiểm tra lại trong Settings > Secrets.'
            : rawMsg,
          latencyMs: Date.now() - startedAt,
          models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
        },
      });
    }
  }

  // 2. Public HTTPS URL validation (SSRF guard)
  if (!payload.baseUrl) {
    return NextResponse.json(
      { ok: false, error: { code: 'MISSING_URL', message: 'Thiếu địa chỉ endpoint.' } },
      { status: 400 }
    );
  }

  const checked = validatePublicHttpsUrl(payload.baseUrl);
  if (!checked.ok) {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_URL', message: checked.reason } },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);

  try {
    if (payload.kind === 'ai') {
      const adapter = payload.adapterType === 'anthropic' ? 'anthropic' : 'openai_compatible';
      const modelsUrl = normalizeModelsEndpoint(checked.url.toString(), adapter);
      const headers: Record<string, string> = {
        Accept: 'application/json',
      };
      if (adapter === 'anthropic') {
        headers['anthropic-version'] = '2023-06-01';
        if (payload.apiKey) headers['x-api-key'] = payload.apiKey;
      } else if (payload.apiKey) {
        headers.Authorization = `Bearer ${payload.apiKey}`;
      }

      const resp = await fetch(modelsUrl, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });

      const latencyMs = Date.now() - startedAt;
      const text = await resp.text();

      if (!resp.ok) {
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: {
            status: classified.status,
            message: classified.message,
            latencyMs,
            models: [],
          },
        });
      }

      let models: string[] = [];
      try {
        const json = JSON.parse(text);
        const list = Array.isArray(json?.data)
          ? json.data
          : Array.isArray(json?.models)
          ? json.models
          : [];
        models = list
          .map((item: { id?: string; name?: string }) => item?.id || item?.name)
          .filter((id: unknown): id is string => typeof id === 'string' && id.length > 0)
          .slice(0, 60);
      } catch {
        // Endpoint returned 200 without standard OpenAI models list
      }

      const rateRemaining =
        resp.headers.get('x-ratelimit-remaining-requests') ||
        resp.headers.get('anthropic-ratelimit-requests-remaining') ||
        undefined;

      return NextResponse.json({
        ok: true,
        data: {
          status: 'healthy',
          message:
            models.length > 0
              ? `Kết nối thành công · Phát hiện ${models.length} model khả dụng.`
              : 'Kết nối thành công tới endpoint.',
          latencyMs,
          models,
          quotaRemaining: rateRemaining ? `Còn ${rateRemaining} req` : undefined,
        },
      });
    }

    // 3. Storage endpoint reachability test (HEAD/GET with SSRF guard)
    const targetUrl = checked.url.toString();
    const resp = await fetch(targetUrl, {
      method: 'HEAD',
      signal: controller.signal,
    });
    const latencyMs = Date.now() - startedAt;

    // S3/R2/Supabase endpoints typically return 200, 400, 403, or 404 when reachable without signed auth
    const reachable = resp.status < 500;
    return NextResponse.json({
      ok: true,
      data: {
        status: reachable ? 'healthy' : 'error',
        message: reachable
          ? `Endpoint lưu trữ phản hồi bình thường (HTTP ${resp.status}, ${latencyMs} ms).`
          : `Máy chủ lưu trữ báo lỗi HTTP ${resp.status}.`,
        latencyMs,
      },
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json({
      ok: true,
      data: {
        status: 'error',
        message: isTimeout
          ? 'Quá thời gian chờ phản hồi (timeout 9s).'
          : 'Không thể kết nối tới endpoint đã cấu hình.',
        latencyMs: Date.now() - startedAt,
        models: [],
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}
