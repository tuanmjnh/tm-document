import { NextRequest, NextResponse } from 'next/server';
import { Type } from '@google/genai';
import { z } from 'zod';
import {
  DEFAULT_GEMINI_MODEL,
  generateContentWithRetry,
  hasGeminiApiKey,
  isTransientGeminiError,
} from '@/lib/gemini';
import { buildPresetSystemPrompt } from '@/shared/ai/presets';

const ProviderOverrideSchema = z
  .object({
    adapterType: z.enum(['google_gemini_server', 'openai_compatible', 'anthropic']),
    baseUrl: z.string().max(400).optional(),
    model: z.string().min(1).max(160).optional(),
    apiKey: z.string().max(500).optional(),
  })
  .optional();

const PresetPayloadSchema = z
  .object({
    name: z.string().max(100).optional(),
    description: z.string().max(6_500).optional(),
    sample: z.string().max(17_000).optional(),
    outputFormat: z.enum(['auto', 'text', 'markdown', 'json', 'html', 'csv']).optional(),
    categoryMode: z.enum(['auto', 'ai', 'system']).optional(),
    categories: z
      .array(
        z.object({
          title: z.string().max(120),
          slug: z.string().max(120),
          pid: z.string().max(120).optional(),
          matchers: z.array(z.string().max(60)).max(12).optional(),
        })
      )
      .max(500)
      .optional(),
  })
  .optional();

const ImageItemSchema = z.object({
  base64: z.string().min(16).max(12_000_000),
  mime: z.enum(['image/png', 'image/jpeg', 'image/webp']),
  label: z.string().max(160).optional(),
});

const TaskRequestSchema = z.object({
  task: z.enum([
    'classify-doc',
    'extract-vn-fields',
    'structure-text',
    'review-style',
    'rewrite-selection',
    'fix-capitalization',
    'summarize-trich-yeu',
    'ocr-page',
    'custom-prompt',
    'ai-extract',
  ]),
  text: z.string().max(60_000).optional(),
  instruction: z.string().max(4_000).optional(),
  prompt: z.string().max(16_000).optional(),
  outputFormat: z.enum(['auto', 'text', 'markdown', 'json', 'html', 'csv']).optional(),
  preset: PresetPayloadSchema,
  imageBase64: z.string().max(12_000_000).optional(),
  imageMime: z.enum(['image/png', 'image/jpeg', 'image/webp']).optional(),
  images: z.array(ImageItemSchema).max(6).optional(),
  provider: ProviderOverrideSchema,
});

function isSafePublicHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '[::1]' ||
      host === '0.0.0.0' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (a === 10 || a === 127 || a === 0) return false;
      if (a === 169 && b === 254) return false;
      if (a === 172 && b >= 16 && b <= 31) return false;
      if (a === 192 && b === 168) return false;
    }
    return true;
  } catch {
    return false;
  }
}

function buildGenericTaskPrompt(task: string, textInput: string, instruction?: string): string {
  const promptMap: Record<string, string> = {
    'classify-doc':
      'Phân loại loại văn bản hành chính Việt Nam (cong-van, quyet-dinh, to-trinh, thong-bao, bao-cao, ke-hoach, bien-ban, nghi-quyet, van-ban-khac) và giải thích ngắn gọn bằng tiếng Việt.',
    'extract-vn-fields':
      'Trích xuất JSON với các trường: coQuanChuQuan, tenCoQuan, soKyHieu, diaDanh, ngayThangNam (YYYY-MM-DD), tenLoai, trichYeu. Chỉ lấy thông tin có thật trong văn bản.',
    'review-style':
      'Rà soát văn phong hành chính, lỗi chính tả, lỗi viết hoa (Phụ lục II NĐ 30/2020) và đề xuất tối đa 6 điểm chỉnh sửa ngắn gọn bằng tiếng Việt.',
    'fix-capitalization':
      'Chuẩn hóa toàn bộ quy tắc viết hoa tiếng Việt trong văn bản hành chính theo Phụ lục II Nghị định 30/2020/NĐ-CP, giữ nguyên nội dung gốc.',
    'summarize-trich-yeu':
      'Đề xuất duy nhất 1 câu Trích yếu nội dung ngắn gọn, đúng chuẩn văn thư (VD: V/v ... hoặc Về việc ...).',
    'structure-text':
      'Tổ chức lại nội dung sau thành các đề mục và đoạn văn hành chính rõ ràng, không bịa đặt thêm thông tin.',
    'rewrite-selection':
      instruction ||
      'Viết lại đoạn văn sau theo văn phong hành chính công vụ Việt Nam trang trọng, rõ ràng, súc tích.',
  };
  return `${promptMap[task] || promptMap['rewrite-selection']}\n\n<van_ban>\n${textInput.slice(0, 12000)}\n</van_ban>`;
}

export async function POST(req: NextRequest) {
  let body: z.infer<typeof TaskRequestSchema>;
  try {
    const raw = await req.json();
    body = TaskRequestSchema.parse(raw);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu đầu vào cho tác vụ AI không hợp lệ.',
          details: err instanceof Error ? err.message : undefined,
        },
      },
      { status: 400 }
    );
  }

  const adapterType = body.provider?.adapterType || 'google_gemini_server';
  const textInput = (body.text || '').trim();
  const isPromptTask = body.task === 'custom-prompt' || body.task === 'ai-extract';
  const mergedImages = [
    ...(body.images || []),
    ...(body.imageBase64
      ? [{ base64: body.imageBase64, mime: body.imageMime || ('image/jpeg' as const) }]
      : []),
  ].slice(0, 6);

  const effectiveFormat =
    body.outputFormat && body.outputFormat !== 'auto'
      ? body.outputFormat
      : body.preset?.outputFormat || 'auto';

  const customPromptText = (body.prompt || body.instruction || '').trim();

  // Route 1: Third-party public HTTPS OpenAI-compatible or Anthropic provider
  if (adapterType === 'openai_compatible' || adapterType === 'anthropic') {
    if (body.task === 'ocr-page') {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'UNSUPPORTED_TASK',
            message: 'Tác vụ OCR Vision hiện hỗ trợ tối ưu với nhà cung cấp Google AI (Gemini).',
          },
        },
        { status: 400 }
      );
    }
    if (!isPromptTask && !textInput) {
      return NextResponse.json(
        { ok: false, error: { code: 'EMPTY_TEXT', message: 'Nội dung văn bản không được để trống.' } },
        { status: 400 }
      );
    }
    if (isPromptTask && !customPromptText && !body.preset?.description?.trim()) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'EMPTY_PROMPT',
            message: 'Vui lòng nhập prompt yêu cầu hoặc chọn preset có sẵn.',
          },
        },
        { status: 400 }
      );
    }

    const baseUrl = (body.provider?.baseUrl || '').replace(/\/+$/, '');
    const model = body.provider?.model || 'gpt-4o-mini';
    const apiKey = body.provider?.apiKey?.trim();

    if (!isSafePublicHttpsUrl(baseUrl)) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'INVALID_BASE_URL',
            message: 'URL nhà cung cấp đám mây phải dùng HTTPS công khai hợp lệ.',
          },
        },
        { status: 400 }
      );
    }
    if (!apiKey) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'AUTH_REQUIRED',
            message: 'Chưa có khóa xác thực phiên cho nhà cung cấp này. Hãy nhập khóa trong Cài đặt > Nhà cung cấp AI.',
          },
        },
        { status: 401 }
      );
    }

    const systemPrompt = isPromptTask
      ? buildPresetSystemPrompt({
          outputFormat: effectiveFormat,
          preset: body.preset,
        })
      : 'Bạn là trợ lý văn thư hành chính Việt Nam tuân thủ Nghị định 30/2020/NĐ-CP. Trả lời súc tích, chính xác, không bịa đặt thông tin.';

    const prompt = isPromptTask
      ? [
          customPromptText ||
            `Hãy xử lý và trích xuất nội dung theo đúng quy tắc trong preset "${body.preset?.name || 'Mặc định'}".`,
          textInput ? `\n<du_lieu_dau_vao>\n${textInput.slice(0, 40_000)}\n</du_lieu_dau_vao>` : '',
        ]
          .filter(Boolean)
          .join('\n')
      : buildGenericTaskPrompt(body.task, textInput, body.instruction);

    try {
      if (adapterType === 'anthropic') {
        const anthropicContent =
          isPromptTask && mergedImages.length > 0
            ? [
                ...mergedImages.map((img) => ({
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: img.mime,
                    data: img.base64,
                  },
                })),
                { type: 'text', text: prompt },
              ]
            : prompt;

        const resp = await fetch(`${baseUrl}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model,
            max_tokens: 8192,
            system: systemPrompt,
            messages: [{ role: 'user', content: anthropicContent }],
          }),
          signal: AbortSignal.timeout(45_000),
        });

        if (resp.status === 429) {
          return NextResponse.json(
            {
              ok: false,
              error: {
                code: 'QUOTA_EXCEEDED',
                message: 'Nhà cung cấp Anthropic báo hết hạn mức / giới hạn tốc độ (HTTP 429).',
              },
            },
            { status: 429 }
          );
        }
        if (resp.status === 401 || resp.status === 403) {
          return NextResponse.json(
            {
              ok: false,
              error: {
                code: 'AUTH_ERROR',
                message: `Khóa API Anthropic không hợp lệ hoặc không đủ quyền (HTTP ${resp.status}).`,
              },
            },
            { status: resp.status }
          );
        }
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return NextResponse.json(
            {
              ok: false,
              error: {
                code: 'PROVIDER_ERROR',
                message: json?.error?.message || `Anthropic trả lỗi HTTP ${resp.status}.`,
              },
            },
            { status: resp.status }
          );
        }
        const contentText = Array.isArray(json?.content)
          ? json.content
              .map((c: { text?: string }) => (typeof c?.text === 'string' ? c.text : ''))
              .join('\n')
              .trim()
          : '';
        return NextResponse.json({
          ok: true,
          data: {
            result: { outputText: contentText },
            provenance: { source: 'ai', model },
          },
        });
      }

      // OpenAI-compatible chat/completions (supports text + vision)
      const openAiUserContent =
        isPromptTask && mergedImages.length > 0
          ? [
              { type: 'text', text: prompt },
              ...mergedImages.map((img) => ({
                type: 'image_url',
                image_url: { url: `data:${img.mime};base64,${img.base64}` },
              })),
            ]
          : prompt;

      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: openAiUserContent },
          ],
        }),
        signal: AbortSignal.timeout(45_000),
      });

      if (resp.status === 429) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'QUOTA_EXCEEDED',
              message: 'Nhà cung cấp báo hết quota hoặc vượt giới hạn tốc độ (HTTP 429).',
            },
          },
          { status: 429 }
        );
      }
      if (resp.status === 401 || resp.status === 403) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'AUTH_ERROR',
              message: `Khóa API không hợp lệ hoặc hết hiệu lực (HTTP ${resp.status}).`,
            },
          },
          { status: resp.status }
        );
      }

      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'PROVIDER_ERROR',
              message: json?.error?.message || `Nhà cung cấp trả lỗi HTTP ${resp.status}.`,
            },
          },
          { status: resp.status }
        );
      }

      const outputText = String(json?.choices?.[0]?.message?.content || '').trim();
      return NextResponse.json({
        ok: true,
        data: {
          result: { outputText },
          provenance: { source: 'ai', model },
        },
      });
    } catch (err) {
      return NextResponse.json(
        {
          ok: false,
          error: {
            code: 'AI_EXECUTION_ERROR',
            message: err instanceof Error ? err.message : 'Lỗi kết nối tới nhà cung cấp AI.',
          },
        },
        { status: 502 }
      );
    }
  }

  // Route 2: Built-in Server-side Google Gemini (@google/genai)
  if (!hasGeminiApiKey()) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'AI_NO_KEY',
          message:
            'Máy chủ chưa có GEMINI_API_KEY. Hãy cấu hình biến môi trường hoặc chọn nhà cung cấp AI khác trong Bộ chọn Model.',
        },
      },
      { status: 503 }
    );
  }

  const requestedModel = body.provider?.model?.trim() || '';
  const isDeprecatedOrImageOnlyGemini =
    /^(gemini-1\.0|gemini-1\.5|gemini-2\.0|gemini-pro)/i.test(requestedModel) ||
    /(-image\b|nano-banana|imagen|-tts\b|-audio\b)/i.test(requestedModel);
  const selectedGeminiModel =
    requestedModel && /^gemini-/i.test(requestedModel) && !isDeprecatedOrImageOnlyGemini
      ? requestedModel
      : DEFAULT_GEMINI_MODEL;

  try {
    // New unified custom-prompt / ai-extract handler (supports text + multi-page images + presets)
    if (isPromptTask) {
      if (!customPromptText && !body.preset?.description?.trim()) {
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'EMPTY_PROMPT',
              message: 'Vui lòng nhập yêu cầu (prompt) hoặc chọn một preset có hướng dẫn.',
            },
          },
          { status: 400 }
        );
      }

      const systemInstruction = buildPresetSystemPrompt({
        outputFormat: effectiveFormat,
        preset: body.preset,
      });

      const parts: Array<
        | { text: string }
        | { inlineData: { mimeType: string; data: string } }
      > = [];

      for (const img of mergedImages) {
        if (img.label) {
          parts.push({ text: `[Tệp / Trang đính kèm: ${img.label}]` });
        }
        parts.push({
          inlineData: {
            mimeType: img.mime,
            data: img.base64,
          },
        });
      }

      const userInstructionBlock = [
        customPromptText ||
          `Hãy xử lý nội dung sau theo đúng hướng dẫn của preset "${body.preset?.name || 'Mặc định'}".`,
        textInput ? `\n<du_lieu_dau_vao>\n${textInput.slice(0, 50_000)}\n</du_lieu_dau_vao>` : '',
      ]
        .filter(Boolean)
        .join('\n');

      parts.push({ text: userInstructionBlock });

      const { response, modelUsed } = await generateContentWithRetry({
        model: selectedGeminiModel,
        contents: { parts },
        config: {
          systemInstruction,
          ...(effectiveFormat === 'json'
            ? { responseMimeType: 'application/json', maxOutputTokens: 16384 }
            : {}),
        },
      });

      const outputText = (response.text || '').trim();
      if (!outputText) {
        const finishReason = response.candidates?.[0]?.finishReason;
        return NextResponse.json(
          {
            ok: false,
            error: {
              code: 'EMPTY_AI_RESPONSE',
              message: finishReason
                ? `Model ${modelUsed} trả về phản hồi rỗng (lý do: ${finishReason}). Hãy thử lại hoặc chọn model khác.`
                : `Model ${modelUsed} trả về phản hồi rỗng. Hãy thử lại hoặc chọn model khác.`,
            },
          },
          { status: 502 }
        );
      }
      return NextResponse.json({
        ok: true,
        data: {
          result: { outputText, format: effectiveFormat },
          provenance: { source: 'ai', model: modelUsed },
        },
      });
    }

    if (body.task === 'ocr-page') {
      if (!body.imageBase64) {
        return NextResponse.json(
          { ok: false, error: { code: 'OCR_NO_IMAGE', message: 'Thiếu dữ liệu ảnh để nhận dạng OCR.' } },
          { status: 400 }
        );
      }
      const { response, modelUsed } = await generateContentWithRetry({
        model: selectedGeminiModel,
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: body.imageMime || 'image/jpeg',
                data: body.imageBase64,
              },
            },
            {
              text: 'Hãy trích xuất toàn bộ nội dung chữ tiếng Việt từ ảnh tài liệu này. Trả về đúng nguyên văn, giữ nguyên dấu tiếng Việt và xuống dòng theo đoạn. Không thêm bình luận.',
            },
          ],
        },
        config: {
          systemInstruction:
            'Bạn là chuyên gia số hóa văn bản tiếng Việt. Trích xuất chính xác chữ, số hiệu, bảng biểu từ ảnh tài liệu. Không bịa đặt nội dung không có trong ảnh.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              extractedText: { type: Type.STRING },
              detectedTitle: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
            },
            required: ['extractedText', 'confidence'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      return NextResponse.json({
        ok: true,
        data: { result: parsed, provenance: { source: 'ai', model: modelUsed } },
      });
    }

    if (!textInput) {
      return NextResponse.json(
        { ok: false, error: { code: 'EMPTY_TEXT', message: 'Nội dung văn bản không được để trống.' } },
        { status: 400 }
      );
    }

    if (body.task === 'extract-vn-fields') {
      const { response, modelUsed } = await generateContentWithRetry({
        model: selectedGeminiModel,
        contents: `Trích xuất các trường thể thức hành chính Việt Nam từ văn bản nằm trong thẻ <van_ban>. Chỉ lấy thông tin có thật, trường nào không thấy thì để chuỗi rỗng.\n\n<van_ban>\n${textInput.slice(0, 8000)}\n</van_ban>`,
        config: {
          systemInstruction:
            'Bạn là trợ lý văn thư chuyên nghiệp tuân thủ Nghị định 30/2020/NĐ-CP. Chỉ trả JSON chuẩn theo schema, không suy diễn.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              coQuanChuQuan: { type: Type.STRING },
              tenCoQuan: { type: Type.STRING },
              soKyHieu: { type: Type.STRING },
              diaDanh: { type: Type.STRING },
              ngayThangNam: { type: Type.STRING, description: 'Định dạng YYYY-MM-DD nếu xác định được' },
              tenLoai: { type: Type.STRING },
              trichYeu: { type: Type.STRING },
              docType: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
            },
            required: ['tenCoQuan', 'confidence'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      return NextResponse.json({
        ok: true,
        data: { result: parsed, provenance: { source: 'ai', model: modelUsed } },
      });
    }

    if (body.task === 'classify-doc') {
      const { response, modelUsed } = await generateContentWithRetry({
        model: selectedGeminiModel,
        contents: `Phân loại loại văn bản hành chính Việt Nam cho nội dung sau:\n\n<van_ban>\n${textInput.slice(0, 4000)}\n</van_ban>`,
        config: {
          systemInstruction:
            'Phân loại văn bản thành một trong: cong-van, quyet-dinh, to-trinh, thong-bao, bao-cao, ke-hoach, bien-ban, nghi-quyet, van-ban-khac.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docType: { type: Type.STRING },
              docTypeLabel: { type: Type.STRING },
              reason: { type: Type.STRING },
              confidence: { type: Type.NUMBER },
            },
            required: ['docType', 'docTypeLabel', 'confidence'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      return NextResponse.json({
        ok: true,
        data: { result: parsed, provenance: { source: 'ai', model: modelUsed } },
      });
    }

    if (body.task === 'review-style') {
      const { response, modelUsed } = await generateContentWithRetry({
        model: selectedGeminiModel,
        contents: `Rà soát văn phong hành chính, lỗi chính tả, lỗi viết hoa (theo Phụ lục II NĐ 30/2020) và đề xuất chỉnh sửa cho văn bản sau:\n\n<van_ban>\n${textInput.slice(0, 10000)}\n</van_ban>`,
        config: {
          systemInstruction:
            'Bạn là chuyên viên thẩm định văn bản hành chính Việt Nam. Liệt kê tối đa 6 góp ý ngắn gọn, chính xác, hữu ích bằng tiếng Việt.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              suggestions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    category: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    issue: { type: Type.STRING },
                    suggestion: { type: Type.STRING },
                  },
                  required: ['category', 'severity', 'issue', 'suggestion'],
                },
              },
            },
            required: ['summary', 'suggestions'],
          },
        },
      });
      const parsed = JSON.parse((response.text || '{}').trim());
      return NextResponse.json({
        ok: true,
        data: { result: parsed, provenance: { source: 'ai', model: modelUsed } },
      });
    }

    const taskInstructions: Record<string, string> = {
      'rewrite-selection':
        body.instruction ||
        'Viết lại đoạn văn sau theo văn phong hành chính công vụ Việt Nam trang trọng, rõ ràng, súc tích, không làm sai lệch ý gốc.',
      'fix-capitalization':
        'Chuẩn hóa toàn bộ quy tắc viết hoa tiếng Việt trong văn bản hành chính (Phụ lục II Nghị định 30/2020/NĐ-CP) mà giữ nguyên nội dung.',
      'summarize-trich-yeu':
        'Đề xuất 1 câu Trích yếu nội dung ngắn gọn, đúng chuẩn văn thư (VD: V/v ... hoặc Về việc ...) cho văn bản sau.',
      'structure-text':
        'Tổ chức lại đoạn văn bản thô sau thành các đoạn và đề mục rõ ràng, chuẩn mực, không bịa thêm thông tin.',
    };

    const { response, modelUsed } = await generateContentWithRetry({
      model: selectedGeminiModel,
      contents: `${taskInstructions[body.task]}\n\n<van_ban>\n${textInput.slice(0, 12000)}\n</van_ban>`,
      config: {
        systemInstruction:
          'Bạn là trợ lý văn thư tiếng Việt. Trả về JSON gồm outputText (kết quả chỉnh sửa) và notes (ghi chú ngắn các thay đổi).',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            outputText: { type: Type.STRING },
            notes: { type: Type.STRING },
          },
          required: ['outputText'],
        },
      },
    });
    const parsed = JSON.parse((response.text || '{}').trim());
    return NextResponse.json({
      ok: true,
      data: { result: parsed, provenance: { source: 'ai', model: modelUsed } },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lỗi không xác định khi gọi AI.';
    const isQuota = /429|quota|RESOURCE_EXHAUSTED|rate limit/i.test(message);
    const isTransient = isTransientGeminiError(err);
    const isAuth = /401|403|api_key_invalid|permission_denied/i.test(message);
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: isQuota
            ? 'QUOTA_EXCEEDED'
            : isTransient
            ? 'MODEL_UNAVAILABLE'
            : isAuth
            ? 'AUTH_ERROR'
            : 'AI_EXECUTION_ERROR',
          message: isQuota
            ? 'Gemini API đã vượt hạn mức tạm thời (HTTP 429). Hãy thử lại sau hoặc chuyển sang nhà cung cấp khác.'
            : isTransient
            ? 'Model Gemini đang quá tải tạm thời (HTTP 503 UNAVAILABLE). Hệ thống đã tự thử lại nhưng máy chủ vẫn bận — vui lòng thử lại sau ít giây hoặc chuyển sang nhà cung cấp khác.'
            : isAuth
            ? 'Khóa GEMINI_API_KEY không hợp lệ hoặc không đủ quyền. Kiểm tra lại trong Settings > Secrets.'
            : message,
        },
      },
      { status: isQuota ? 429 : isTransient ? 503 : isAuth ? 403 : 500 }
    );
  }
}
