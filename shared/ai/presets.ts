export type AiPresetScope =
  | 'all'
  | 'extract'
  | 'editor'
  | 'pdf'
  | 'convert'
  | 'image'
  | 'utilities';

export type AiPresetOutputFormat = 'auto' | 'text' | 'markdown' | 'json' | 'html' | 'csv';

export type AiCategoryMatchMode = 'auto' | 'ai' | 'system';

export interface AiCategoryNode {
  title: string;
  slug: string;
  pid?: string;
  matchers?: string[];
}

export interface AiPresetCsvTemplate {
  mode: 'product-25' | 'custom';
  name?: string;
  headers: string[];
  sampleRows?: Record<string, string>[];
  extraTags?: string[];
  status?: string;
  manageStock?: string;
}

export interface AiPromptPreset {
  id: string;
  name: string;
  scope: AiPresetScope;
  outputFormat: AiPresetOutputFormat;
  description: string;
  sample: string;
  categoryMode?: AiCategoryMatchMode;
  categories?: AiCategoryNode[];
  csvTemplate?: AiPresetCsvTemplate;
  builtIn?: boolean;
  updatedAt: string;
}

export interface PresetTransferEntry {
  id?: string;
  name: string;
  scope?: AiPresetScope;
  outputFormat?: AiPresetOutputFormat;
  description?: string;
  sample?: string;
  categoryMode?: AiCategoryMatchMode;
  categories?: AiCategoryNode[];
  csvTemplate?: AiPresetCsvTemplate;
}

export type PresetParseResult =
  | { ok: true; entries: PresetTransferEntry[]; skipped: number }
  | { ok: false; error: 'not-json' | 'invalid-shape' | 'empty' };

export interface PresetMergePlan {
  added: PresetTransferEntry[];
  skipped: number;
  overflow: number;
}

export const PRESET_TRANSFER_VERSION = 1;
export const PRESET_MAX_COUNT = 40;

export const PRESET_LIMITS = {
  name: 80,
  description: 6000,
  sample: 16000,
  categories: 500,
} as const;

const VALID_SCOPES: AiPresetScope[] = [
  'all',
  'extract',
  'editor',
  'pdf',
  'convert',
  'image',
  'utilities',
];

const VALID_FORMATS: AiPresetOutputFormat[] = ['auto', 'text', 'markdown', 'json', 'html', 'csv'];

const VALID_CAT_MODES: AiCategoryMatchMode[] = ['auto', 'ai', 'system'];

function clampText(value: unknown, max: number): string {
  return String(value ?? '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, max);
}

export function normalizePresetScope(raw: unknown): AiPresetScope {
  if (typeof raw === 'string' && VALID_SCOPES.includes(raw as AiPresetScope)) {
    return raw as AiPresetScope;
  }
  return 'all';
}

export function normalizePresetOutputFormat(raw: unknown): AiPresetOutputFormat {
  if (typeof raw === 'string' && VALID_FORMATS.includes(raw as AiPresetOutputFormat)) {
    return raw as AiPresetOutputFormat;
  }
  return 'auto';
}

export function normalizeCategoryMode(raw: unknown): AiCategoryMatchMode | undefined {
  if (typeof raw === 'string' && VALID_CAT_MODES.includes(raw as AiCategoryMatchMode)) {
    return raw as AiCategoryMatchMode;
  }
  return undefined;
}

export function sanitizeCategoryNodes(raw: unknown): AiCategoryNode[] {
  if (!Array.isArray(raw)) return [];
  const out: AiCategoryNode[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = clampText(rec.title ?? rec.name, 120);
    const slug = clampText(rec.slug ?? rec.id ?? title, 120)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9/_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!title || !slug || seen.has(slug)) continue;
    seen.add(slug);
    const pid = clampText(rec.pid ?? rec.parent, 120) || undefined;
    const matchers = Array.isArray(rec.matchers)
      ? rec.matchers
          .map((m) => clampText(m, 60))
          .filter(Boolean)
          .slice(0, 12)
      : typeof rec.matchers === 'string'
      ? rec.matchers
          .split(/[,;|]/)
          .map((m) => clampText(m, 60))
          .filter(Boolean)
          .slice(0, 12)
      : undefined;
    out.push({
      title,
      slug,
      ...(pid ? { pid } : {}),
      ...(matchers?.length ? { matchers } : {}),
    });
    if (out.length >= PRESET_LIMITS.categories) break;
  }
  return out;
}

export function parseCategoryImport(text: string): AiCategoryNode[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Try JSON first
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.categories)
        ? parsed.categories
        : Array.isArray(parsed?.data)
        ? parsed.data
        : [];
      const cleaned = sanitizeCategoryNodes(list);
      if (cleaned.length > 0) return cleaned;
    } catch {
      // fall through to CSV parser
    }
  }

  // Lightweight CSV/TSV parser (supports quoted cells)
  const lines = trimmed
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const delimiter = lines[0].includes('\t') ? '\t' : lines[0].includes(';') ? ';' : ',';
  const splitRow = (line: string): string[] => {
    const cells: string[] = [];
    let cur = '';
    let inQuote = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuote && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuote = !inQuote;
        }
      } else if (ch === delimiter && !inQuote) {
        cells.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  };

  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().trim());
  const titleIdx = headers.findIndex((h) => ['title', 'name', 'ten', 'label', 'category'].includes(h));
  const slugIdx = headers.findIndex((h) => ['slug', 'code', 'id', 'key'].includes(h));
  const pidIdx = headers.findIndex((h) => ['pid', 'parent', 'parent_id', 'parentslug'].includes(h));
  const matchIdx = headers.findIndex((h) => ['matchers', 'keywords', 'aliases', 'tags'].includes(h));

  const resolvedTitle = titleIdx >= 0 ? titleIdx : 0;
  const resolvedSlug = slugIdx >= 0 ? slugIdx : headers.length > 1 ? 1 : 0;

  const rawObjects = lines.slice(1).map((line) => {
    const cols = splitRow(line);
    return {
      title: cols[resolvedTitle] || '',
      slug: cols[resolvedSlug] || cols[resolvedTitle] || '',
      pid: pidIdx >= 0 ? cols[pidIdx] : undefined,
      matchers: matchIdx >= 0 ? cols[matchIdx] : undefined,
    };
  });

  return sanitizeCategoryNodes(rawObjects);
}

export function formatCategoriesForPrompt(categories: AiCategoryNode[]): string {
  return categories
    .slice(0, 200)
    .map((c) => {
      const parentInfo = c.pid ? ` (thuộc: ${c.pid})` : '';
      const extra = c.matchers?.length ? ` [${c.matchers.join(', ')}]` : '';
      return `- ${c.slug}: ${c.title}${parentInfo}${extra}`;
    })
    .join('\n');
}

function normalizeTransferEntry(raw: unknown): PresetTransferEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const name = clampText(record.name, PRESET_LIMITS.name);
  if (!name) return null;

  const entry: PresetTransferEntry = {
    name,
    scope: normalizePresetScope(record.scope),
    outputFormat: normalizePresetOutputFormat(record.outputFormat),
  };

  const id = typeof record.id === 'string' ? record.id.trim() : '';
  if (id) entry.id = id;

  const description = clampText(record.description, PRESET_LIMITS.description);
  if (description) entry.description = description;

  const sample = clampText(record.sample, PRESET_LIMITS.sample);
  if (sample) entry.sample = sample;

  const categoryMode = normalizeCategoryMode(record.categoryMode);
  if (categoryMode) entry.categoryMode = categoryMode;

  const categories = sanitizeCategoryNodes(record.categories);
  if (categories.length > 0) entry.categories = categories;

  if (record.csvTemplate && typeof record.csvTemplate === 'object') {
    const rawTpl = record.csvTemplate as Record<string, unknown>;
    const headers = Array.isArray(rawTpl.headers)
      ? rawTpl.headers
          .map((h) => clampText(h, 80))
          .filter(Boolean)
          .slice(0, 80)
      : [];
    if (headers.length > 0) {
      const sampleRows = Array.isArray(rawTpl.sampleRows)
        ? rawTpl.sampleRows
            .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
            .slice(0, 3)
            .map((r) => {
              const clean: Record<string, string> = {};
              for (const h of headers) {
                clean[h] = clampText(r[h], 500);
              }
              return clean;
            })
        : undefined;
      const extraTags = Array.isArray(rawTpl.extraTags)
        ? rawTpl.extraTags
            .map((t) => clampText(t, 60))
            .filter(Boolean)
            .slice(0, 20)
        : undefined;
      entry.csvTemplate = {
        mode: rawTpl.mode === 'product-25' ? 'product-25' : 'custom',
        ...(typeof rawTpl.name === 'string' && rawTpl.name.trim()
          ? { name: clampText(rawTpl.name, 120) }
          : {}),
        headers,
        ...(sampleRows?.length ? { sampleRows } : {}),
        ...(extraTags?.length ? { extraTags } : {}),
        ...(typeof rawTpl.status === 'string' && rawTpl.status.trim()
          ? { status: clampText(rawTpl.status, 40) }
          : {}),
        ...(typeof rawTpl.manageStock === 'string' && rawTpl.manageStock.trim()
          ? { manageStock: clampText(rawTpl.manageStock, 10) }
          : {}),
      };
    }
  }

  return entry;
}

/**
 * Compatible with both TM Document presets and tm-tools extract preset JSON files.
 */
export function parsePresetFile(text: string): PresetParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'not-json' };
  }

  let candidates: unknown[];
  if (Array.isArray(parsed)) {
    candidates = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const record = parsed as Record<string, unknown>;
    if (Array.isArray(record.presets)) candidates = record.presets;
    else if (typeof record.name === 'string') candidates = [record];
    else return { ok: false, error: 'invalid-shape' };
  } else {
    return { ok: false, error: 'invalid-shape' };
  }

  const entries: PresetTransferEntry[] = [];
  let skipped = 0;
  for (const candidate of candidates) {
    const entry = normalizeTransferEntry(candidate);
    if (entry) entries.push(entry);
    else skipped++;
  }

  if (!entries.length) return { ok: false, error: 'empty' };
  return { ok: true, entries, skipped };
}

export function serializePresetFile(
  entries: PresetTransferEntry[],
  exportedAt: string = new Date().toISOString()
): string {
  const presets = entries.map((entry) => ({
    ...(entry.id ? { id: entry.id } : {}),
    name: entry.name,
    scope: entry.scope ?? 'all',
    outputFormat: entry.outputFormat ?? 'auto',
    description: entry.description ?? '',
    sample: entry.sample ?? '',
    ...(entry.categoryMode ? { categoryMode: entry.categoryMode } : {}),
    ...(entry.categories?.length ? { categories: entry.categories } : {}),
    ...(entry.csvTemplate ? { csvTemplate: entry.csvTemplate } : {}),
  }));
  return `${JSON.stringify({ version: PRESET_TRANSFER_VERSION, exportedAt, presets }, null, 2)}\n`;
}

export function mergePresets(
  existing: { id: string }[],
  incoming: PresetTransferEntry[],
  limit: number = PRESET_MAX_COUNT
): PresetMergePlan {
  const taken = new Set(existing.map((entry) => entry.id));
  let skipped = 0;
  const fresh: PresetTransferEntry[] = [];

  for (const entry of incoming) {
    if (entry.id && taken.has(entry.id)) {
      skipped++;
      continue;
    }
    fresh.push(entry);
  }

  const room = Math.max(0, limit - existing.length);
  return {
    added: fresh.slice(0, room),
    skipped,
    overflow: Math.max(0, fresh.length - room),
  };
}

export function presetFileName(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug ? `ai-preset-${slug}.json` : 'ai-preset.json';
}

export function buildPresetSystemPrompt(opts: {
  baseRole?: string;
  outputFormat?: AiPresetOutputFormat;
  preset?: {
    name?: string;
    description?: string;
    sample?: string;
    outputFormat?: AiPresetOutputFormat;
    categoryMode?: AiCategoryMatchMode;
    categories?: AiCategoryNode[];
  } | null;
}): string {
  const parts: string[] = [
    opts.baseRole ||
      'Bạn là trợ lý xử lý văn bản, tài liệu và trích xuất dữ liệu thông minh của TM Document. Luôn trung thực với dữ liệu đầu vào, trình bày rõ ràng, không bịa đặt thông tin không có trong tài liệu.',
  ];

  const effectiveFormat =
    opts.outputFormat && opts.outputFormat !== 'auto'
      ? opts.outputFormat
      : opts.preset?.outputFormat && opts.preset.outputFormat !== 'auto'
      ? opts.preset.outputFormat
      : 'auto';

  const formatRules: Record<Exclude<AiPresetOutputFormat, 'auto'>, string> = {
    json: 'ĐỊNH DẠNG ĐẦU RA BẮT BUỘC: Chỉ trả về chuỗi JSON hợp lệ (UTF-8), không bao bọc trong markdown code fence trừ khi được yêu cầu rõ.',
    csv: 'ĐỊNH DẠNG ĐẦU RA BẮT BUỘC: Trả về bảng CSV chuẩn (dòng đầu là tiêu đề cột, dấu phẩy ngăn cách, bọc ngoặc kép nếu ô chứa dấu phẩy hoặc xuống dòng), không thêm lời giải thích thừa.',
    markdown: 'ĐỊNH DẠNG ĐẦU RA BẮT BUỘC: Trả về Markdown sạch, có tiêu đề rõ ràng, danh sách hoặc bảng biểu dễ đọc.',
    html: 'ĐỊNH DẠNG ĐẦU RA BẮT BUỘC: Trả về mã HTML ngữ nghĩa sạch (chỉ gồm các thẻ nội dung như h1-h3, p, ul, ol, li, table, strong, em, blockquote — không trả về thẻ html/head/body/script).',
    text: 'ĐỊNH DẠNG ĐẦU RA BẮT BUỘC: Trả về văn bản thuần sạch sẽ, ngắt đoạn hợp lý, không dùng ký hiệu markdown thừa.',
  };

  if (effectiveFormat !== 'auto') {
    parts.push(formatRules[effectiveFormat]);
  }

  const description = opts.preset?.description?.trim();
  if (description) {
    parts.push(
      `HƯỚNG DẪN TỪ PRESET "${opts.preset?.name || 'Custom'}" (ưu tiên cao nhất khi mâu thuẫn với quy tắc chung):\n${description}`
    );
  }

  const sample = opts.preset?.sample?.trim();
  if (sample) {
    parts.push(
      `MẪU THAM KHẢO — bắt chước cấu trúc, cách đặt tên trường và văn phong; KHÔNG chép giá trị hay dữ liệu giả có trong mẫu:\n${sample}`
    );
  }

  if (opts.preset?.categories?.length && opts.preset.categoryMode !== 'system') {
    parts.push(
      `DANH MỤC HỢP LỆ — chỉ chọn slug phù hợp nhất từ danh sách sau, không tự bịa slug ngoài danh sách:\n${formatCategoriesForPrompt(
        opts.preset.categories
      )}`
    );
  }

  return parts.join('\n\n');
}

export function createDefaultAiPresets(): AiPromptPreset[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'preset-extract-price-list',
      name: 'Trích xuất Bảng giá / Sản phẩm (JSON)',
      scope: 'extract',
      outputFormat: 'json',
      description:
        'Trích xuất toàn bộ sản phẩm, mã hàng (SKU), quy cách, đơn vị tính, đơn giá và danh mục từ bảng giá PDF/Word/Ảnh. Nếu một sản phẩm có nhiều kích thước hoặc biến thể, tách rõ trong mảng variants. Không bỏ sót dòng nào và giữ nguyên số liệu gốc.',
      sample: JSON.stringify(
        {
          documentTitle: 'Bảng giá vật tư 2026',
          currency: 'VND',
          products: [
            {
              sku: 'SP-001',
              name: 'Tên sản phẩm mẫu',
              unit: 'Cái',
              price: 150000,
              categorySlug: 'vat-tu',
              variants: [{ label: 'Loại tiêu chuẩn', price: 150000 }],
            },
          ],
        },
        null,
        2
      ),
      categoryMode: 'auto',
      builtIn: true,
      updatedAt: now,
    },
    {
      id: 'preset-vn-admin-nd30',
      name: 'Chuẩn hóa Văn bản Hành chính (NĐ 30/2020)',
      scope: 'editor',
      outputFormat: 'text',
      description:
        'Biên tập và chuẩn hóa nội dung theo văn phong hành chính công vụ Việt Nam (Nghị định 30/2020/NĐ-CP): trang trọng, khách quan, câu ngắn gọn rõ chủ ngữ, chuẩn quy tắc viết hoa tên cơ quan tổ chức và văn bản quy phạm pháp luật. Giữ nguyên ý và số liệu gốc.',
      sample:
        'Kính gửi: Các đơn vị trực thuộc,\n\nThực hiện kế hoạch công tác năm, đề nghị các đơn vị khẩn trương rà soát, tổng hợp báo cáo kết quả triển khai trước ngày 15/10/2026.',
      builtIn: true,
      updatedAt: now,
    },
    {
      id: 'preset-ocr-table-markdown',
      name: 'Số hóa Tài liệu / Ảnh thành Bảng Markdown',
      scope: 'pdf',
      outputFormat: 'markdown',
      description:
        'Đọc toàn bộ văn bản và bảng biểu từ trang PDF hoặc hình ảnh. Dựng lại cấu trúc tiêu đề, đoạn văn và chuyển mọi bảng dữ liệu sang bảng Markdown chuẩn, giữ chính xác dấu tiếng Việt, số ký hiệu và ngày tháng.',
      sample:
        '## Bảng tổng hợp số liệu\n\n| STT | Hạng mục | Đơn vị | Số lượng |\n| --- | --- | --- | ---: |\n| 1 | Hạng mục mẫu | Bộ | 10 |',
      builtIn: true,
      updatedAt: now,
    },
    {
      id: 'preset-summarize-exec',
      name: 'Tóm tắt Điều hành & Rút Ý Chính',
      scope: 'all',
      outputFormat: 'markdown',
      description:
        'Tóm tắt tài liệu thành 3 phần ngắn gọn: (1) Tóm tắt tổng quan 2–3 câu, (2) Các điểm trọng tâm & số liệu đáng chú ý dạng gạch đầu dòng, (3) Việc cần làm / Mốc thời gian quan trọng (nếu có).',
      sample:
        '### Tổng quan\nTài liệu trình bày kế hoạch triển khai...\n\n### Điểm chính\n- Mục tiêu chính...\n- Ngân sách dự kiến...\n\n### Hành động tiếp theo\n- Hoàn thành rà soát trước ngày...',
      builtIn: true,
      updatedAt: now,
    },
    {
      id: 'preset-translate-bilingual',
      name: 'Dịch thuật Chuyên nghiệp Việt ↔ Anh',
      scope: 'all',
      outputFormat: 'text',
      description:
        'Tự động nhận diện ngôn ngữ nguồn: nếu là tiếng Việt hãy dịch sang tiếng Anh chuyên nghiệp tự nhiên; nếu là tiếng Anh (hoặc ngôn ngữ khác) hãy dịch sang tiếng Việt chuẩn thuật ngữ hành chính/kỹ thuật. Giữ nguyên định dạng đoạn và bảng.',
      sample: '',
      builtIn: true,
      updatedAt: now,
    },
    {
      id: 'preset-rich-html-article',
      name: 'Biên tập Nội dung HTML Sạch (Tiptap / TinyMCE)',
      scope: 'utilities',
      outputFormat: 'html',
      description:
        'Tổ chức lại nội dung thành bài viết HTML sạch, có phân cấp tiêu đề <h2>/<h3>, đoạn văn mạch lạc, danh sách <ul>/<ol>, nhấn mạnh từ khóa bằng <strong> và bảng <table> khi có dữ liệu so sánh. Sẵn sàng hiển thị trực tiếp trong trình soạn thảo Tiptap hoặc TinyMCE.',
      sample:
        '<h2>Tiêu đề phần chính</h2><p>Đoạn mở đầu súc tích nêu bật thông điệp chính.</p><ul><li><strong>Điểm 1:</strong> Mô tả chi tiết.</li><li><strong>Điểm 2:</strong> Mô tả chi tiết.</li></ul>',
      builtIn: true,
      updatedAt: now,
    },
  ];
}
