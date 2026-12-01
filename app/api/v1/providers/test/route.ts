import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { assertSafeRemoteAiEndpoint } from '@tuanmjnh/tm-ai-client';
import { assertSafeEndpointUrl } from '@tuanmjnh/tm-storage';
import { createS3CompatibleStorageAdapter } from '@tuanmjnh/tm-storage/s3';
import { parseUploadThingToken } from '@tuanmjnh/tm-storage/uploadthing';
import {
  DEFAULT_GEMINI_MODEL,
  generateContentWithRetry,
  getGeminiClient,
  hasGeminiApiKey,
  isTransientGeminiError,
} from '@/lib/gemini';

const TestProviderSchema = z.object({
  kind: z.enum(['ai', 'storage']),
  action: z.enum(['test', 'list_models']).optional().default('test'),
  adapterType: z.enum(['google_gemini_server', 'openai_compatible', 'anthropic']).optional(),
  baseUrl: z.string().max(500).optional(),
  model: z.string().max(160).optional(),
  apiKey: z.string().max(400).optional(),
  driver: z.string().max(60).optional(),
  bucket: z.string().max(120).optional(),
  region: z.string().max(60).optional(),
  credentials: z.record(z.string().max(60), z.string().max(600)).optional(),
});

const DEPRECATED_GEMINI_PREFIXES = [
  'gemini-1.0',
  'gemini-1.5',
  'gemini-2.0',
  'gemini-pro',
  'embedding',
  'text-embedding',
  'aqa',
  'imagen',
  'veo',
  'nano-banana',
  '-image',
  '-tts',
  '-audio',
  'robotics',
  'computer-use',
];

function isSupportedGeminiChatModel(modelId: string): boolean {
  const lower = modelId.toLowerCase();
  if (!lower.startsWith('gemini-')) return false;
  return !DEPRECATED_GEMINI_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}-`) || lower.includes(prefix)
  );
}

function validatePublicHttpsUrl(
  rawUrl: string,
  kind: 'ai' | 'storage' = 'storage'
): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed =
      kind === 'ai'
        ? assertSafeRemoteAiEndpoint(rawUrl, { trustClass: 'public' })
        : assertSafeEndpointUrl(rawUrl, { allowPrivate: false });
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'storage.ssrf_blocked' || code === 'ai.local-mode-blocked') {
      return {
        ok: false,
        reason: 'Địa chỉ mạng nội bộ không được phép gọi từ máy chủ.',
      };
    }
    return { ok: false, reason: 'Địa chỉ URL endpoint không hợp lệ.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      ok: false,
      reason:
        'Máy chủ chỉ chấp nhận kết nối HTTPS công khai. Endpoint nội bộ (http://127.0.0.1) sẽ được kiểm tra trực tiếp từ trình duyệt.',
    };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host.includes('.') || host.endsWith('.internal') || /^\d+$/.test(host)) {
    return {
      ok: false,
      reason: 'Địa chỉ mạng nội bộ không được phép gọi từ máy chủ.',
    };
  }

  return { ok: true, url: parsed };
}

function stripEndpointSuffix(baseUrl: string): string {
  return baseUrl
    .trim()
    .replace(/\/chat\/completions\/?$/i, '')
    .replace(/\/messages\/?$/i, '')
    .replace(/\/models\/?$/i, '')
    .replace(/\/+$/, '');
}

function normalizeModelsEndpoint(baseUrl: string): string {
  const clean = stripEndpointSuffix(baseUrl);
  return `${clean}/models`;
}

function normalizeChatEndpoint(baseUrl: string, adapterType: 'openai_compatible' | 'anthropic'): string {
  const clean = stripEndpointSuffix(baseUrl);
  return adapterType === 'anthropic' ? `${clean}/messages` : `${clean}/chat/completions`;
}

function extractModelsFromPayload(json: unknown): string[] {
  let rawList: unknown[] = [];
  if (Array.isArray(json)) {
    rawList = json;
  } else if (json && typeof json === 'object') {
    const obj = json as Record<string, unknown>;
    if (Array.isArray(obj.data)) rawList = obj.data;
    else if (Array.isArray(obj.models)) rawList = obj.models;
    else if (Array.isArray(obj.result)) rawList = obj.result;
    else if (Array.isArray(obj.items)) rawList = obj.items;
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of rawList) {
    let rawId = '';
    if (typeof item === 'string') {
      rawId = item;
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const candidate = rec.id ?? rec.name ?? rec.model;
      if (typeof candidate === 'string') rawId = candidate;
    }
    const clean = rawId.trim().replace(/^models\//, '');
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 250) break;
  }
  return out;
}

function extractProviderErrorDetail(bodyText: string): string | null {
  try {
    const parsed = JSON.parse(bodyText);
    const msg =
      parsed?.error?.message ||
      parsed?.message ||
      (typeof parsed?.error === 'string' ? parsed.error : null);
    if (typeof msg === 'string' && msg.trim()) {
      return msg.trim().slice(0, 220);
    }
  } catch {
    // plain text
  }
  return null;
}

function classifyHttpError(status: number, bodyText: string): {
  status: 'quota_exceeded' | 'auth_error' | 'error';
  message: string;
} {
  const lower = bodyText.toLowerCase();
  const detail = extractProviderErrorDetail(bodyText);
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
      message: `Hết hạn mức (Quota) hoặc bị giới hạn tần suất (HTTP ${status}).${detail ? ` ${detail}` : ''}`,
    };
  }
  if (status === 401 || status === 403) {
    return {
      status: 'auth_error',
      message: `Xác thực thất bại (HTTP ${status}). Khóa truy cập không hợp lệ hoặc không đủ quyền.`,
    };
  }
  if (status === 503) {
    return {
      status: 'error',
      message: `Model hoặc máy chủ đang quá tải tạm thời (HTTP 503).${detail ? ` ${detail}` : ''}`,
    };
  }
  return {
    status: 'error',
    message: detail ? `HTTP ${status}: ${detail}` : `Endpoint phản hồi lỗi HTTP ${status}.`,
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

  // 1. Server-side built-in Gemini
  if (payload.kind === 'ai' && payload.adapterType === 'google_gemini_server') {
    const fallbackDefaults = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

    if (!hasGeminiApiKey()) {
      return NextResponse.json({
        ok: true,
        data: {
          status: 'auth_error',
          message: 'Chưa phát hiện GEMINI_API_KEY trong Settings > Secrets của ứng dụng.',
          latencyMs: Date.now() - startedAt,
          models: payload.action === 'list_models' ? fallbackDefaults : undefined,
        },
      });
    }

    // 1A. Load model catalog via ai.models.list() (does NOT call generateContent)
    if (payload.action === 'list_models') {
      try {
        const ai = getGeminiClient();
        const discovered: string[] = [];
        const pager = await ai.models.list({ config: { pageSize: 100 } });
        for await (const m of pager) {
          const rawName = typeof m?.name === 'string' ? m.name.replace(/^models\//, '').trim() : '';
          if (!rawName || !isSupportedGeminiChatModel(rawName)) continue;
          const actions = Array.isArray(m?.supportedActions) ? m.supportedActions : [];
          if (actions.length > 0 && !actions.includes('generateContent')) continue;
          discovered.push(rawName);
          if (discovered.length >= 200) break;
        }
        const merged = Array.from(new Set([...fallbackDefaults, ...discovered]));
        const latencyMs = Date.now() - startedAt;
        return NextResponse.json({
          ok: true,
          data: {
            status: 'healthy',
            message: `Đã tải ${merged.length} model Gemini khả dụng (${latencyMs} ms).`,
            latencyMs,
            models: merged,
          },
        });
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Lỗi tải danh sách model Gemini';
        const isAuth = /401|403|api_key_invalid|permission_denied/i.test(rawMsg);
        return NextResponse.json({
          ok: true,
          data: {
            status: isAuth ? 'auth_error' : 'healthy',
            message: isAuth
              ? 'Khóa GEMINI_API_KEY không hợp lệ hoặc bị từ chối quyền. Kiểm tra lại trong Settings > Secrets.'
              : `Đã nạp ${fallbackDefaults.length} model Gemini mặc định.`,
            latencyMs: Date.now() - startedAt,
            models: isAuth ? [] : fallbackDefaults,
          },
        });
      }
    }

    // 1B. Test ONLY the exact selected model (no silent fallback to a different model)
    const targetModel = payload.model?.trim() || DEFAULT_GEMINI_MODEL;
    try {
      const { response: res } = await generateContentWithRetry(
        {
          model: targetModel,
          contents: 'Trả lời duy nhất chữ OK.',
        },
        { maxRetries: 1, fallbackModel: null }
      );
      return NextResponse.json({
        ok: true,
        data: {
          status: 'healthy',
          message: `Model ${targetModel} hoạt động ổn định (${(res.text || 'OK').trim().slice(0, 16)}).`,
          latencyMs: Date.now() - startedAt,
          quotaRemaining: 'Hạn mức hoạt động bình thường',
        },
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : 'Lỗi kết nối Gemini';
      const isQuota = /429|resource_exhausted|quota/i.test(rawMsg);
      const isAuth = /401|403|api_key_invalid|permission_denied/i.test(rawMsg);
      const isNotFound = /404|not_found|not found/i.test(rawMsg);
      const isTransient = isTransientGeminiError(err);
      return NextResponse.json({
        ok: true,
        data: {
          status: isQuota ? 'quota_exceeded' : isAuth ? 'auth_error' : 'error',
          message: isQuota
            ? `Model ${targetModel} đã chạm giới hạn quota (429 RESOURCE_EXHAUSTED).`
            : isAuth
            ? 'Khóa GEMINI_API_KEY không hợp lệ hoặc bị từ chối quyền. Kiểm tra lại trong Settings > Secrets.'
            : isNotFound
            ? `Model "${targetModel}" không tồn tại hoặc không được hỗ trợ (HTTP 404). Hãy chọn model khác trong danh sách.`
            : isTransient
            ? `Model ${targetModel} đang quá tải tạm thời (HTTP 503 UNAVAILABLE). Vui lòng thử lại sau ít giây hoặc chọn model khác.`
            : rawMsg,
          latencyMs: Date.now() - startedAt,
        },
      });
    }
  }

  // 2. Fixed-host & provider-specific Storage/Media tests (official allowlisted HTTPS origins)
  if (payload.kind === 'storage') {
    const creds = payload.credentials || {};
    const driver = (payload.driver || '').trim();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    try {
      // 2A. Cloudinary (https://api.cloudinary.com/v1_1/<cloudName>/ping)
      if (driver === 'cloudinary') {
        const cloudName = (creds.cloudName || '').trim();
        const apiKey = (creds.apiKey || '').trim();
        const apiSecret = (creds.apiSecret || '').trim();
        if (!cloudName || !/^[a-zA-Z0-9_-]{1,80}$/.test(cloudName)) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'error',
              message: 'Thiếu Cloud Name hợp lệ (chỉ gồm chữ cái, số, gạch ngang hoặc gạch dưới).',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        if (!apiKey || !apiSecret) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Cần nhập đầy đủ API Key và API Secret để kiểm tra Cloudinary.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        const basic = Buffer.from(`${apiKey}:${apiSecret}`, 'utf8').toString('base64');
        const resp = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/ping`,
          {
            method: 'GET',
            headers: { Authorization: `Basic ${basic}`, Accept: 'application/json' },
            redirect: 'manual',
            signal: controller.signal,
          }
        );
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `Cloudinary (${cloudName}) kết nối thành công (${latencyMs} ms).`,
              accountLabel: cloudName,
              latencyMs,
            },
          });
        }
        const text = await resp.text();
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: { status: classified.status, message: classified.message, latencyMs },
        });
      }

      // 2B. Pexels (https://api.pexels.com/v1/curated?per_page=1)
      if (driver === 'pexels') {
        const apiKey = (creds.apiKey || payload.apiKey || '').trim();
        if (!apiKey) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Thiếu Pexels API Key.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        const resp = await fetch('https://api.pexels.com/v1/curated?per_page=1', {
          method: 'GET',
          headers: { Authorization: apiKey, Accept: 'application/json' },
          redirect: 'manual',
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          const remaining = resp.headers.get('x-ratelimit-remaining');
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `Pexels API hợp lệ (${latencyMs} ms)${remaining ? ` · Còn ${remaining} req` : ''}.`,
              accountLabel: 'Pexels API',
              latencyMs,
            },
          });
        }
        const text = await resp.text();
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: { status: classified.status, message: classified.message, latencyMs },
        });
      }

      // 2C. Pixabay (https://pixabay.com/api/)
      if (driver === 'pixabay') {
        const apiKey = (creds.apiKey || payload.apiKey || '').trim();
        if (!apiKey) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Thiếu Pixabay API Key.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        const pixUrl = new URL('https://pixabay.com/api/');
        pixUrl.searchParams.set('key', apiKey);
        pixUrl.searchParams.set('q', 'document');
        pixUrl.searchParams.set('per_page', '3');
        const resp = await fetch(pixUrl.toString(), {
          method: 'GET',
          headers: { Accept: 'application/json' },
          redirect: 'manual',
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          const remaining = resp.headers.get('x-ratelimit-remaining');
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `Pixabay API hợp lệ (${latencyMs} ms)${remaining ? ` · Còn ${remaining} req` : ''}.`,
              accountLabel: 'Pixabay API',
              latencyMs,
            },
          });
        }
        const status = resp.status === 400 || resp.status === 401 || resp.status === 403 ? 'auth_error' : resp.status === 429 ? 'quota_exceeded' : 'error';
        return NextResponse.json({
          ok: true,
          data: {
            status,
            message:
              status === 'auth_error'
                ? 'Pixabay API Key không hợp lệ hoặc bị từ chối.'
                : `Pixabay phản hồi HTTP ${resp.status}.`,
            latencyMs,
          },
        });
      }

      // 2D. UploadThing (https://api.uploadthing.com/v6/getUsageInfo)
      if (driver === 'uploadthing') {
        const rawToken = (creds.token || payload.apiKey || '').trim();
        if (!rawToken) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Thiếu UPLOADTHING_TOKEN.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        let apiKey = rawToken;
        let appId = '';
        if (!rawToken.startsWith('sk_')) {
          try {
            const tokenInfo = parseUploadThingToken(rawToken);
            appId = tokenInfo.appId || '';
            const decoded = JSON.parse(Buffer.from(rawToken, 'base64').toString('utf8')) as {
              apiKey?: string;
            };
            if (typeof decoded.apiKey === 'string' && decoded.apiKey.trim()) {
              apiKey = decoded.apiKey.trim();
            }
          } catch {
            return NextResponse.json({
              ok: true,
              data: {
                status: 'auth_error',
                message: 'UPLOADTHING_TOKEN không đúng định dạng base64 JSON hoặc sk_live_...',
                latencyMs: Date.now() - startedAt,
              },
            });
          }
        }
        const resp = await fetch('https://api.uploadthing.com/v6/getUsageInfo', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-uploadthing-api-key': apiKey,
          },
          body: JSON.stringify({}),
          redirect: 'manual',
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `UploadThing kết nối thành công (${latencyMs} ms).`,
              accountLabel: appId || 'UploadThing',
              latencyMs,
            },
          });
        }
        const text = await resp.text();
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: { status: classified.status, message: classified.message, latencyMs },
        });
      }

      // 2E. Google OAuth Bearer Token (https://www.googleapis.com/oauth2/v3/userinfo)
      if (driver === 'google_drive') {
        const accessToken = (creds.accessToken || payload.apiKey || '').trim();
        if (!accessToken) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Thiếu OAuth 2.0 Access Token để kiểm tra tài khoản Google.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        const resp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            Accept: 'application/json',
          },
          redirect: 'manual',
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          const info = (await resp.json().catch(() => ({}))) as { email?: string; name?: string };
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `Kết nối Google thành công${info.email ? ` (${info.email})` : ''} · ${latencyMs} ms.`,
              accountLabel: info.email || info.name || creds.accountEmail || 'Google Account',
              latencyMs,
            },
          });
        }
        const text = await resp.text();
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: { status: classified.status, message: classified.message, latencyMs },
        });
      }

      // 2F. Supabase Storage (https://<project-ref>.supabase.co/storage/v1/bucket)
      if (driver === 'supabase_storage') {
        const rawBase = (payload.baseUrl || creds.endpoint || '').trim();
        const checkedSb = validatePublicHttpsUrl(rawBase);
        if (!checkedSb.ok) {
          return NextResponse.json(
            { ok: false, error: { code: 'INVALID_URL', message: checkedSb.reason } },
            { status: 400 }
          );
        }
        const sbKey = (creds.apiKey || payload.apiKey || '').trim();
        if (!sbKey) {
          return NextResponse.json({
            ok: true,
            data: {
              status: 'auth_error',
              message: 'Thiếu Supabase Service Role hoặc Anon Key.',
              latencyMs: Date.now() - startedAt,
            },
          });
        }
        const bucketApiUrl = `${checkedSb.url.origin}/storage/v1/bucket`;
        const resp = await fetch(bucketApiUrl, {
          method: 'GET',
          headers: {
            apikey: sbKey,
            Authorization: `Bearer ${sbKey}`,
            Accept: 'application/json',
          },
          redirect: 'manual',
          signal: controller.signal,
        });
        const latencyMs = Date.now() - startedAt;
        if (resp.ok) {
          const buckets = (await resp.json().catch(() => [])) as Array<{ name?: string }>;
          const count = Array.isArray(buckets) ? buckets.length : 0;
          return NextResponse.json({
            ok: true,
            data: {
              status: 'healthy',
              message: `Supabase Storage kết nối thành công (${count} bucket, ${latencyMs} ms).`,
              accountLabel: checkedSb.url.origin,
              latencyMs,
            },
          });
        }
        const text = await resp.text();
        const classified = classifyHttpError(resp.status, text);
        return NextResponse.json({
          ok: true,
          data: { status: classified.status, message: classified.message, latencyMs },
        });
      }

      // 2G. S3-compatible providers via @tuanmjnh/tm-storage/s3 (Cloudflare R2, Amazon S3, Backblaze B2, Filebase, Storj, S3-Compatible)
      const fallbackAwsUrl =
        driver === 'aws_s3' && payload.region
          ? `https://s3.${payload.region.trim().replace(/[^a-z0-9-]/gi, '')}.amazonaws.com`
          : '';
      const rawS3Endpoint = (payload.baseUrl || creds.endpoint || fallbackAwsUrl).trim();
      if (!rawS3Endpoint) {
        return NextResponse.json(
          { ok: false, error: { code: 'MISSING_URL', message: 'Thiếu địa chỉ S3 Endpoint HTTPS.' } },
          { status: 400 }
        );
      }
      const checkedS3 = validatePublicHttpsUrl(rawS3Endpoint, 'storage');
      if (!checkedS3.ok) {
        return NextResponse.json(
          { ok: false, error: { code: 'INVALID_URL', message: checkedS3.reason } },
          { status: 400 }
        );
      }
      const accessKeyId = (creds.accessKeyId || '').trim();
      const secretAccessKey = (creds.secretAccessKey || '').trim();
      const bucketName = (payload.bucket || creds.bucket || '').trim();
      const accountLabel = bucketName
        ? `${checkedS3.url.host}/${bucketName}`
        : checkedS3.url.host;

      if (accessKeyId && secretAccessKey && bucketName) {
        const s3Adapter = createS3CompatibleStorageAdapter({
          id: driver || 's3',
          endpoint: checkedS3.url.origin,
          region: (payload.region || creds.region || 'auto').trim() || 'auto',
          bucket: bucketName,
          accessKeyId,
          secretAccessKey,
          pathStyle: driver !== 'aws_s3',
          allowPrivateEndpoint: false,
          timeoutMs: 12_000,
        });
        const diag = s3Adapter.testConnection
          ? await s3Adapter.testConnection({ signal: controller.signal })
          : await s3Adapter.healthCheck?.({ signal: controller.signal });
        const latencyMs = diag?.latencyMs ?? Date.now() - startedAt;
        const mappedStatus =
          diag?.status === 'healthy' || diag?.status === 'reachable'
            ? 'healthy'
            : diag?.status === 'auth_failed'
            ? 'auth_error'
            : 'error';
        return NextResponse.json({
          ok: true,
          data: {
            status: mappedStatus,
            message:
              mappedStatus === 'healthy'
                ? `Xác thực SigV4 tới bucket "${bucketName}" thành công (${latencyMs} ms).`
                : mappedStatus === 'auth_error'
                ? `Xác thực S3/R2 thất bại (${diag?.message || 'kiểm tra Access Key / Secret Key / quyền bucket'}).`
                : diag?.message || `Không thể truy cập bucket "${bucketName}".`,
            accountLabel,
            latencyMs,
          },
        });
      }

      const hasS3Keys = Boolean((accessKeyId && secretAccessKey) || payload.apiKey);
      const resp = await fetch(checkedS3.url.origin, {
        method: 'HEAD',
        redirect: 'manual',
        signal: controller.signal,
      });
      const latencyMs = Date.now() - startedAt;
      const reachable = resp.status < 500;
      return NextResponse.json({
        ok: true,
        data: {
          status: reachable ? (hasS3Keys ? 'healthy' : 'auth_error') : 'error',
          message: !reachable
            ? `Máy chủ S3 báo lỗi HTTP ${resp.status}.`
            : hasS3Keys
            ? `Endpoint S3 phản hồi bình thường (HTTP ${resp.status}, ${latencyMs} ms) · Nhập thêm tên Bucket để xác thực SigV4 đầy đủ.`
            : `Endpoint S3 có thể truy cập (${latencyMs} ms) nhưng chưa nhập Access Key / Secret Key.`,
          accountLabel,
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
            ? 'Quá thời gian chờ phản hồi (timeout 15s).'
            : 'Không thể kết nối tới dịch vụ lưu trữ đã cấu hình.',
          latencyMs: Date.now() - startedAt,
        },
      });
    } finally {
      clearTimeout(timeout);
    }
  }

  // 3. Public HTTPS URL validation for AI endpoints (SSRF guard)
  if (!payload.baseUrl) {
    return NextResponse.json(
      { ok: false, error: { code: 'MISSING_URL', message: 'Thiếu địa chỉ endpoint.' } },
      { status: 400 }
    );
  }

  const checked = validatePublicHttpsUrl(payload.baseUrl, 'ai');
  if (!checked.ok) {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_URL', message: checked.reason } },
      { status: 400 }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const adapter = payload.adapterType === 'anthropic' ? 'anthropic' : 'openai_compatible';
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (adapter === 'anthropic') {
      headers['anthropic-version'] = '2023-06-01';
      if (payload.apiKey) headers['x-api-key'] = payload.apiKey;
    } else if (payload.apiKey) {
      headers.Authorization = `Bearer ${payload.apiKey}`;
    }

    // 3A. Test ONLY the selected model when action === 'test' and model is specified
    const targetModel = payload.model?.trim();
    if (payload.action === 'test' && targetModel) {
      const chatUrl = normalizeChatEndpoint(checked.url.toString(), adapter);
      const body = {
        model: targetModel,
        max_tokens: 4,
        messages: [{ role: 'user', content: 'Reply OK' }],
      };

      const resp = await fetch(chatUrl, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        redirect: 'manual',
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
            message: `Model ${targetModel}: ${classified.message}`,
            latencyMs,
          },
        });
      }

      const rateRemaining =
        resp.headers.get('x-ratelimit-remaining-requests') ||
        resp.headers.get('anthropic-ratelimit-requests-remaining') ||
        undefined;

      return NextResponse.json({
        ok: true,
        data: {
          status: 'healthy',
          message: `Model ${targetModel} hoạt động ổn định (${latencyMs} ms).`,
          latencyMs,
          quotaRemaining: rateRemaining ? `Còn ${rateRemaining} req` : undefined,
        },
      });
    }

    // 3B. Load available models list (action === 'list_models' or fallback when no model set)
    const modelsUrl = normalizeModelsEndpoint(checked.url.toString());
    const resp = await fetch(modelsUrl, {
      method: 'GET',
      headers,
      redirect: 'manual',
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
      models = extractModelsFromPayload(json);
    } catch {
      // Endpoint returned 200 without JSON models list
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
            ? `Kết nối thành công · Tải được ${models.length} model khả dụng.`
            : 'Kết nối thành công nhưng endpoint không trả về danh sách model.',
        latencyMs,
        models,
        quotaRemaining: rateRemaining ? `Còn ${rateRemaining} req` : undefined,
      },
    });
  } catch (err) {
    const isTimeout = err instanceof Error && err.name === 'AbortError';
    return NextResponse.json({
      ok: true,
      data: {
        status: 'error',
        message: isTimeout
          ? 'Quá thời gian chờ phản hồi (timeout 15s).'
          : 'Không thể kết nối tới endpoint đã cấu hình.',
        latencyMs: Date.now() - startedAt,
        models: [],
      },
    });
  } finally {
    clearTimeout(timeout);
  }
}
