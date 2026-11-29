import type { AiCategoryNode, AiPromptPreset } from './presets';

/**
 * Exact 25-column E-commerce / Product CSV schema matching user's product import template
 * (e.g. Hòa Phát / The One catalog exports from tm-tools).
 */
export const PRODUCT_CSV_COLUMNS = [
  'no',
  'sku',
  'title',
  'barcode',
  'basePrice',
  'salePrice',
  'prices',
  'stock',
  'manageStock',
  'categories',
  'tags',
  'keywords',
  'status',
  'description',
  'shortDesc',
  'attributes',
  'opt1_name',
  'opt1_val',
  'opt2_name',
  'opt2_val',
  'v_sku',
  'v_barcode',
  'v_basePrice',
  'v_salePrice',
  'v_stock',
] as const;

export type ProductCsvColumn = (typeof PRODUCT_CSV_COLUMNS)[number];

export interface ExtractedProductVariant {
  opt1Val?: string;
  opt2Val?: string;
  price?: string | number;
  salePrice?: string | number;
  vSku?: string;
  vBarcode?: string;
  vStock?: string | number;
}

export interface ExtractedProduct {
  sku: string;
  title: string;
  barcode?: string;
  categorySlug?: string;
  isNewProduct?: boolean;
  width?: string | number;
  depth?: string | number;
  height?: string | number;
  dimensions?: string;
  description?: string;
  shortDesc?: string;
  attributes?: string;
  price?: string | number;
  salePrice?: string | number;
  opt1Name?: string;
  opt2Name?: string;
  variants?: ExtractedProductVariant[];
}

export interface CsvTemplateSpec {
  mode: 'product-25' | 'custom';
  name: string;
  headers: string[];
  sampleRows: Record<string, string>[];
  detectedExtraTags?: string[];
  detectedStatus?: string;
  detectedManageStock?: string;
}

export interface ProductCsvBuildOptions {
  categories?: AiCategoryNode[];
  extraTags?: string[];
  status?: string;
  manageStock?: string;
  defaultStock?: string;
  startNo?: number;
}

/**
 * Vietnamese diacritic-safe slugifier (e.g. "Da thật" -> "da-that").
 */
export function slugifyVietnamese(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const VARIANT_LABEL_ALIASES: Record<string, string> = {
  'da-cong-nghiep': 'da-cn',
  'da-cn': 'da-cn',
  'da-that': 'da-that',
  'gia-da': 'gia-da',
  'pvc': 'pvc',
  'vai-ni': 'vai-ni',
  'ni': 'ni',
  'luoi': 'luoi',
};

export function buildVariantSku(sku: string, opt1Val?: string, opt2Val?: string): string {
  const base = slugifyVietnamese(sku);
  if (!base) return '';
  const parts = [base];
  for (const val of [opt1Val, opt2Val]) {
    if (!val) continue;
    const rawSlug = slugifyVietnamese(val);
    if (!rawSlug) continue;
    parts.push(VARIANT_LABEL_ALIASES[rawSlug] || rawSlug);
  }
  return parts.join('-');
}

/**
 * Normalize Vietnamese price strings like "2.690.000", "2,690,000 đ", 2690000 -> "2690000".
 */
export function parsePriceNumeric(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw < 0) return '';
    return String(Math.round(raw));
  }
  const str = String(raw).trim();
  if (!str) return '';
  // Remove currency symbols, spaces, thousand separators (dots/commas)
  const digits = str.replace(/[^\d]/g, '');
  if (!digits) return '';
  const num = Number(digits);
  if (!Number.isFinite(num)) return '';
  return String(num);
}

function cleanDimensionValue(raw: unknown): string {
  if (raw === null || raw === undefined) return '';
  return String(raw)
    .trim()
    .replace(/[÷–—~]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .replace(/\s*mm$/i, '')
    .trim();
}

/**
 * Build "Rộng: 620mm | Sâu: 670mm | Cao: 1075-1155mm" from width/depth/height.
 */
export function buildAttributesString(product: ExtractedProduct): string {
  if (product.attributes && product.attributes.trim()) {
    return product.attributes.trim();
  }
  const parts: string[] = [];
  const w = cleanDimensionValue(product.width);
  const d = cleanDimensionValue(product.depth);
  const h = cleanDimensionValue(product.height);
  if (w) parts.push(`Rộng: ${w}mm`);
  if (d) parts.push(`Sâu: ${d}mm`);
  if (h) parts.push(`Cao: ${h}mm`);
  if (parts.length > 0) return parts.join(' | ');
  return product.dimensions?.trim() || '';
}

/**
 * Walk category ancestor chain via `pid` from root -> leaf.
 * E.g. "ghe-lanh-dao-cao-cap" -> ["noi-that-the-one", "noi-that-van-phong", "ghe-van-phong", "ghe-lanh-dao-cao-cap"]
 */
export function resolveCategoryChain(
  categorySlug: string | undefined,
  categories: AiCategoryNode[] = []
): string[] {
  const raw = (categorySlug || '').trim();
  if (!raw) return [];
  if (!categories.length) return [slugifyVietnamese(raw) || raw];

  const bySlug = new Map<string, AiCategoryNode>();
  for (const cat of categories) {
    bySlug.set(cat.slug.toLowerCase(), cat);
  }

  const normalized = slugifyVietnamese(raw);
  let node = bySlug.get(raw.toLowerCase()) || bySlug.get(normalized);

  // Fallback fuzzy match by title or matchers
  if (!node) {
    const lowerRaw = raw.toLowerCase();
    node = categories.find(
      (c) =>
        c.title.toLowerCase() === lowerRaw ||
        slugifyVietnamese(c.title) === normalized ||
        c.matchers?.some((m) => slugifyVietnamese(m) === normalized)
    );
  }

  if (!node) return [normalized || raw];

  const chain: string[] = [];
  const visited = new Set<string>();
  let cur: AiCategoryNode | undefined = node;
  while (cur && !visited.has(cur.slug)) {
    visited.add(cur.slug);
    chain.unshift(cur.slug);
    cur = cur.pid ? bySlug.get(cur.pid.toLowerCase()) : undefined;
  }
  return chain;
}

function dedupeStrings(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const clean = item.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

/**
 * Convert extracted structured product objects into flat 25-column CSV row records
 * matching page_0008_products.csv 1:1.
 */
export function productsToCsvRows(
  products: ExtractedProduct[],
  opts: ProductCsvBuildOptions = {}
): Record<string, string>[] {
  const categories = opts.categories || [];
  const extraTags = (opts.extraTags || [])
    .map((t) => slugifyVietnamese(t))
    .filter(Boolean);
  const status = opts.status?.trim() || 'published';
  const manageStock = opts.manageStock !== undefined ? String(opts.manageStock) : '1';
  const defaultStock = opts.defaultStock !== undefined ? String(opts.defaultStock) : '0';

  const rows: Record<string, string>[] = [];
  let rowNo = opts.startNo ?? 1;

  for (const product of products) {
    const sku = String(product.sku || '').trim();
    const title = String(product.title || '').trim();
    if (!sku && !title) continue;

    const categoryChain = resolveCategoryChain(product.categorySlug, categories);
    const categoriesCell = categoryChain.join(',');

    // Tags: ancestor chain excluding root (when chain has > 1 item) + extra brand tags (+ new badge if flagged)
    const chainForTags = categoryChain.length > 1 ? categoryChain.slice(1) : categoryChain;
    const tagList = dedupeStrings([
      ...chainForTags,
      ...extraTags,
      ...(product.isNewProduct ? ['san-pham-moi'] : []),
    ]);
    const tagsCell = tagList.join(',');

    const skuSlug = slugifyVietnamese(sku);
    const keywordsCell = dedupeStrings([...tagList, ...(skuSlug ? [skuSlug] : [])]).join(',');

    const attributes = buildAttributesString(product);
    const description = String(product.description || '')
      .replace(/[÷]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();
    const shortDesc = String(product.shortDesc || '')
      .replace(/[÷]/g, '-')
      .replace(/\s+/g, ' ')
      .trim();

    const validVariants = Array.isArray(product.variants)
      ? product.variants.filter((v) => v && (v.opt1Val || v.opt2Val || v.price))
      : [];

    if (validVariants.length > 0) {
      // Base price = minimum positive numeric variant price
      const variantPrices = validVariants
        .map((v) => Number(parsePriceNumeric(v.price)))
        .filter((n) => Number.isFinite(n) && n > 0);
      const minPrice =
        variantPrices.length > 0
          ? String(Math.min(...variantPrices))
          : parsePriceNumeric(product.price);
      const prodSale = parsePriceNumeric(product.salePrice) || minPrice;

      const opt1Name = (product.opt1Name || '').trim() || (validVariants.some((v) => v.opt1Val) ? 'Phân loại' : '');
      const opt2Name = (product.opt2Name || '').trim();

      for (const variant of validVariants) {
        const opt1Val = String(variant.opt1Val || '').trim();
        const opt2Val = String(variant.opt2Val || '').trim();
        const vPrice = parsePriceNumeric(variant.price);
        const vSale = parsePriceNumeric(variant.salePrice);
        const vSku = (variant.vSku || '').trim() || buildVariantSku(sku, opt1Val, opt2Val);
        const vStock =
          variant.vStock !== undefined && variant.vStock !== ''
            ? String(variant.vStock)
            : defaultStock;

        rows.push({
          no: String(rowNo++),
          sku,
          title,
          barcode: String(product.barcode || '').trim(),
          basePrice: minPrice,
          salePrice: prodSale,
          prices: '',
          stock: defaultStock,
          manageStock,
          categories: categoriesCell,
          tags: tagsCell,
          keywords: keywordsCell,
          status,
          description,
          shortDesc,
          attributes,
          opt1_name: opt1Name,
          opt1_val: opt1Val,
          opt2_name: opt2Name,
          opt2_val: opt2Val,
          v_sku: vSku,
          v_barcode: String(variant.vBarcode || '').trim(),
          v_basePrice: vPrice,
          v_salePrice: vSale,
          v_stock: vStock,
        });
      }
    } else {
      const basePrice = parsePriceNumeric(product.price);
      const salePrice = parsePriceNumeric(product.salePrice) || basePrice;
      rows.push({
        no: String(rowNo++),
        sku,
        title,
        barcode: String(product.barcode || '').trim(),
        basePrice,
        salePrice,
        prices: '',
        stock: defaultStock,
        manageStock,
        categories: categoriesCell,
        tags: tagsCell,
        keywords: keywordsCell,
        status,
        description,
        shortDesc,
        attributes,
        opt1_name: '',
        opt1_val: '',
        opt2_name: '',
        opt2_val: '',
        v_sku: '',
        v_barcode: '',
        v_basePrice: '',
        v_salePrice: '',
        v_stock: '',
      });
    }
  }

  return rows;
}

/**
 * Full RFC 4180 CSV parser supporting UTF-8 BOM, CRLF, quoted commas, escaped quotes, and multiline cells.
 */
export function parseCsvText(rawText: string): {
  headers: string[];
  rows: Record<string, string>[];
} {
  const text = rawText.replace(/^\uFEFF/, '');
  if (!text.trim()) return { headers: [], rows: [] };

  const matrix: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i++;
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      matrix.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    matrix.push(row);
  }

  const nonEmpty = matrix.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };

  const headers = nonEmpty[0].map((h) => h.trim()).filter(Boolean);
  const rows: Record<string, string>[] = nonEmpty.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
}

/**
 * Inspect an uploaded sample CSV file and auto-detect whether it follows the 25-column Product CSV schema
 * or is a custom column layout. Also detects extra brand tags (e.g. "hoa-phat,the-one") from sample rows.
 */
export function detectCsvTemplate(csvText: string, filename = 'template.csv'): CsvTemplateSpec {
  const { headers, rows } = parseCsvText(csvText);
  const lowerHeaders = new Set(headers.map((h) => h.toLowerCase()));

  const productCoreCols = ['sku', 'title', 'baseprice', 'categories', 'opt1_name', 'v_sku', 'v_baseprice'];
  const matchedCore = productCoreCols.filter((c) => lowerHeaders.has(c)).length;
  const isProduct25 = matchedCore >= 5;

  let detectedExtraTags: string[] | undefined;
  let detectedStatus: string | undefined;
  let detectedManageStock: string | undefined;

  if (isProduct25 && rows.length > 0) {
    const first = rows[0];
    if (first.status) detectedStatus = first.status.trim();
    if (first.manageStock) detectedManageStock = first.manageStock.trim();

    // Infer extra brand tags = tags present in sample that are NOT in categories
    const catSet = new Set(
      (first.categories || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    );
    const sampleTags = (first.tags || '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !catSet.has(s));
    if (sampleTags.length > 0) {
      detectedExtraTags = dedupeStrings(sampleTags);
    }
  }

  return {
    mode: isProduct25 ? 'product-25' : 'custom',
    name: filename,
    headers: headers.length > 0 ? headers : [...PRODUCT_CSV_COLUMNS],
    sampleRows: rows.slice(0, 3),
    detectedExtraTags,
    detectedStatus,
    detectedManageStock,
  };
}

/**
 * Serialize rows to RFC 4180 CSV with UTF-8 BOM + CRLF (Excel Vietnamese-safe).
 */
export function serializeCsvWithBom(
  headers: readonly string[],
  rows: Record<string, string>[]
): string {
  const escapeCell = (val: unknown): string => {
    const str = String(val ?? '');
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines: string[] = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h] ?? '')).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/**
 * Attempt to recover all complete top-level JSON objects from a truncated JSON array
 * (e.g. when a dense catalog page hits maxOutputTokens mid-object).
 */
function recoverObjectsFromTruncatedJson(raw: string): unknown[] {
  const startArr = raw.indexOf('[');
  if (startArr === -1) return [];
  const recovered: unknown[] = [];
  let depth = 0;
  let inString = false;
  let escape = false;
  let objStart = -1;

  for (let i = startArr + 1; i < raw.length; i++) {
    const ch = raw[i];
    if (inString) {
      if (escape) {
        escape = false;
      } else if (ch === '\\') {
        escape = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && objStart !== -1) {
        const slice = raw.slice(objStart, i + 1);
        try {
          recovered.push(JSON.parse(slice));
        } catch {
          // skip malformed object
        }
        objStart = -1;
      }
    }
  }
  return recovered;
}

const PRODUCT_SIGNAL_KEYS = [
  'sku',
  'code',
  'ma',
  'ma_sp',
  'ma_san_pham',
  'product_code',
  'title',
  'name',
  'ten',
  'ten_sp',
  'ten_san_pham',
  'product_name',
  'price',
  'basePrice',
  'variants',
];

function looksLikeRecordObject(obj: unknown): obj is Record<string, unknown> {
  return Boolean(obj && typeof obj === 'object' && !Array.isArray(obj));
}

function hasProductSignal(rec: Record<string, unknown>): boolean {
  return PRODUCT_SIGNAL_KEYS.some((k) => {
    const val = rec[k];
    return val !== undefined && val !== null && String(val).trim() !== '';
  });
}

/**
 * Recursively locate the primary array of extracted objects regardless of wrapper key name.
 */
function extractRecordList(parsed: unknown, depth = 0): Record<string, unknown>[] {
  if (depth > 4 || !parsed) return [];

  if (Array.isArray(parsed)) {
    const flatObjects: Record<string, unknown>[] = [];
    for (const item of parsed) {
      if (looksLikeRecordObject(item)) {
        flatObjects.push(item);
      } else if (Array.isArray(item)) {
        flatObjects.push(...extractRecordList(item, depth + 1));
      }
    }
    return flatObjects;
  }

  if (!looksLikeRecordObject(parsed)) return [];

  const rec = parsed;
  // 1. Prioritize common wrapper keys
  const preferredKeys = [
    'products',
    'rows',
    'items',
    'data',
    'results',
    'result',
    'records',
    'list',
    'entries',
    'table',
    'san_pham',
    'sanPham',
    'extracted',
  ];
  for (const key of preferredKeys) {
    if (key in rec && rec[key]) {
      const found = extractRecordList(rec[key], depth + 1);
      if (found.length > 0) return found;
    }
  }

  // 2. If this object itself looks like a single product/row record
  if (hasProductSignal(rec)) {
    return [rec];
  }

  // 3. Scan any array-valued property on the object
  for (const val of Object.values(rec)) {
    if (Array.isArray(val)) {
      const found = extractRecordList(val, depth + 1);
      if (found.length > 0) return found;
    }
  }

  // 4. Dictionary of product objects keyed by SKU/index (e.g. { "SG669": { title: ... } })
  const nestedValues = Object.entries(rec).filter(([, v]) => looksLikeRecordObject(v));
  if (nestedValues.length > 0) {
    const directProducts = nestedValues
      .filter(([, v]) => hasProductSignal(v as Record<string, unknown>))
      .map(([k, v]) => {
        const obj = v as Record<string, unknown>;
        return obj.sku || obj.code ? obj : { sku: k, ...obj };
      });
    if (directProducts.length > 0) return directProducts;

    // Recurse into nested wrapper objects (e.g. { page: { products: [...] } })
    for (const [, v] of nestedValues) {
      const found = extractRecordList(v, depth + 1);
      if (found.length > 0) return found;
    }
  }

  return [];
}

/**
 * Strip markdown fences & parse AI JSON output (supports any wrapper key, single object,
 * dictionary keyed by SKU, truncated JSON array recovery, and CSV fallback).
 */
export function parseAiExtractedJson(rawText: string): {
  products: ExtractedProduct[];
  rows: Record<string, string>[];
} {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json|csv)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) return { products: [], rows: [] };

  let parsed: unknown;
  let parsedOk = false;
  try {
    parsed = JSON.parse(cleaned);
    parsedOk = true;
  } catch {
    // Try extracting outermost JSON array or object
    const arrStart = cleaned.indexOf('[');
    const objStart = cleaned.indexOf('{');
    const arrMatch = cleaned.match(/\[[\s\S]*\]/);
    const objMatch = cleaned.match(/\{[\s\S]*\}/);
    const candidates: string[] = [];
    if (arrStart !== -1 && (objStart === -1 || arrStart < objStart)) {
      if (arrMatch?.[0]) candidates.push(arrMatch[0]);
      if (objMatch?.[0]) candidates.push(objMatch[0]);
    } else {
      if (objMatch?.[0]) candidates.push(objMatch[0]);
      if (arrMatch?.[0]) candidates.push(arrMatch[0]);
    }
    for (const candidate of candidates) {
      try {
        parsed = JSON.parse(candidate);
        parsedOk = true;
        break;
      } catch {
        // try next candidate
      }
    }
  }

  // Truncated JSON array recovery (rescues all complete objects before truncation)
  if (!parsedOk) {
    const recovered = recoverObjectsFromTruncatedJson(cleaned);
    if (recovered.length > 0) {
      parsed = recovered;
      parsedOk = true;
    }
  }

  // Fallback: if AI returned CSV directly instead of JSON
  if (!parsedOk) {
    const csvParsed = parseCsvText(cleaned);
    if (csvParsed.headers.length >= 2 && csvParsed.rows.length > 0) {
      parsed = csvParsed.rows;
      parsedOk = true;
    }
  }

  if (!parsedOk) {
    throw new Error('AI không trả về dữ liệu JSON hợp lệ. Hãy thử lại hoặc chọn model mạnh hơn.');
  }

  const list = extractRecordList(parsed);

  const products: ExtractedProduct[] = [];
  const rows: Record<string, string>[] = [];

  for (const rec of list) {
    // Row map for custom CSV mode
    const flatRow: Record<string, string> = {};
    for (const [k, v] of Object.entries(rec)) {
      if (v === null || v === undefined) flatRow[k] = '';
      else if (typeof v === 'object') flatRow[k] = JSON.stringify(v);
      else flatRow[k] = String(v);
    }
    rows.push(flatRow);

    // Product object for product-25 mode
    const rawVariants = Array.isArray(rec.variants)
      ? rec.variants
      : Array.isArray(rec.options)
      ? rec.options
      : Array.isArray(rec.bien_the)
      ? rec.bien_the
      : undefined;
    const variants: ExtractedProductVariant[] | undefined = rawVariants
      ? rawVariants
          .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
          .map((v) => ({
            opt1Val:
              String(v.opt1Val ?? v.opt1_val ?? v.label ?? v.name ?? v.material ?? v.type ?? '').trim() ||
              undefined,
            opt2Val: String(v.opt2Val ?? v.opt2_val ?? '').trim() || undefined,
            price: (v.price ?? v.v_basePrice ?? v.basePrice ?? v.gia) as string | number | undefined,
            salePrice: (v.salePrice ?? v.v_salePrice) as string | number | undefined,
            vSku: String(v.vSku ?? v.v_sku ?? '').trim() || undefined,
            vBarcode: String(v.vBarcode ?? v.v_barcode ?? '').trim() || undefined,
            vStock: (v.vStock ?? v.v_stock) as string | number | undefined,
          }))
      : undefined;

    const sku = String(
      rec.sku ?? rec.code ?? rec.ma ?? rec.ma_sp ?? rec.ma_san_pham ?? rec.product_code ?? ''
    ).trim();
    const title = String(
      rec.title ?? rec.name ?? rec.ten ?? rec.ten_sp ?? rec.ten_san_pham ?? rec.product_name ?? ''
    ).trim();

    if (!sku && !title) continue;

    products.push({
      sku,
      title: title || sku,
      barcode: String(rec.barcode ?? '').trim() || undefined,
      categorySlug:
        String(rec.categorySlug ?? rec.category ?? rec.category_slug ?? rec.danh_muc ?? '').trim() ||
        undefined,
      isNewProduct: Boolean(rec.isNewProduct ?? rec.is_new),
      width: (rec.width ?? rec.rong ?? rec.W) as string | number | undefined,
      depth: (rec.depth ?? rec.sau ?? rec.D) as string | number | undefined,
      height: (rec.height ?? rec.cao ?? rec.H) as string | number | undefined,
      dimensions: String(rec.dimensions ?? rec.kich_thuoc ?? '').trim() || undefined,
      description: String(rec.description ?? rec.mo_ta ?? '').trim() || undefined,
      shortDesc: String(rec.shortDesc ?? rec.short_desc ?? rec.mo_ta_ngan ?? '').trim() || undefined,
      attributes: String(rec.attributes ?? rec.thuoc_tinh ?? '').trim() || undefined,
      price: (rec.price ?? rec.basePrice ?? rec.base_price ?? rec.gia ?? rec.don_gia ?? rec.unitPrice) as
        | string
        | number
        | undefined,
      salePrice: (rec.salePrice ?? rec.sale_price) as string | number | undefined,
      opt1Name: String(rec.opt1Name ?? rec.opt1_name ?? '').trim() || undefined,
      opt2Name: String(rec.opt2Name ?? rec.opt2_name ?? '').trim() || undefined,
      variants,
    });
  }

  return { products, rows };
}

/**
 * Craft the extraction prompt sent to AI for each PDF page batch.
 */
export function buildPdfToCsvPrompt(opts: {
  mode: 'product-25' | 'custom';
  customTemplate?: CsvTemplateSpec | null;
  extraInstruction?: string;
  pageLabel?: string;
}): string {
  const parts: string[] = [];

  if (opts.mode === 'product-25') {
    parts.push(
      `Hãy đọc toàn bộ bảng sản phẩm trong ${opts.pageLabel || 'trang tài liệu đính kèm'} (đối chiếu cả hình ảnh trang lẫn văn bản lớp text PDF nếu có) và trích xuất CHÍNH XÁC từng mã sản phẩm (SKU) theo đúng thứ tự từ trên xuống dưới, KHÔNG bỏ sót bất kỳ dòng sản phẩm, phụ kiện hay bảng phụ nào.`
    );
    parts.push(
      `QUY TẮC TRẢ VỀ JSON BẮT BUỘC:
- Trả về DUY NHẤT một mảng JSON hợp lệ [ ... ] (hoặc object { "products": [...] }), không bọc markdown, không thêm giải thích.
- Kể cả khi trang chỉ có 1 sản phẩm, vẫn trả về dạng mảng [ { ... } ]. Chỉ trả về [] nếu trang hoàn toàn không có sản phẩm/bảng giá nào (ví dụ trang bìa hoặc trang trắng).
- Mỗi phần tử đại diện cho 1 mã sản phẩm với các trường:
  {
    "sku": "Mã sản phẩm viết hoa đúng trên bảng (VD: SG669)",
    "title": "Tên đầy đủ đúng loại sản phẩm + mã SKU (VD: Ghế lãnh đạo cao cấp SG669)",
    "categorySlug": "1 slug danh mục cụ thể nhất (leaf slug) trong danh sách danh mục của preset",
    "isNewProduct": false,
    "width": "Chiều rộng (mm), chỉ số hoặc khoảng dùng dấu - (VD: 620)",
    "depth": "Chiều sâu (mm) (VD: 670)",
    "height": "Chiều cao (mm), đổi ký hiệu ÷ thành dấu - (VD: 1075-1155)",
    "description": "Mô tả chi tiết giữ nguyên nội dung bảng, mở rộng viết tắt (Da -> da thật, Da CN -> da công nghiệp), kết thúc bằng: Kích thước: Rộng ... x Sâu ... x Cao ... (mm).",
    "shortDesc": "Câu mô tả ngắn gọn 1 dòng về đặc điểm nổi bật và tùy chọn chất liệu.",
    "opt1Name": "Tên thuộc tính biến thể (VD: Chất liệu, Kích thước, Màu sắc) nếu có nhiều mức giá",
    "opt2Name": "Tên thuộc tính thứ 2 (nếu có, không có thì bỏ trống)",
    "variants": [
      { "opt1Val": "Da thật", "price": "2690000" },
      { "opt1Val": "Da công nghiệp", "price": "1960000" },
      { "opt1Val": "PVC", "price": "1780000" }
    ]
  }
- GIÁ BÁN: luôn chuyển về chuỗi số nguyên VNĐ không có dấu chấm/phẩy/đơn vị (VD: "2.690.000" -> "2690000").
- Nếu sản phẩm chỉ có 1 mức giá duy nhất (không có biến thể), đặt trường "price" trực tiếp trên sản phẩm và để "variants": [].
- Kiểm tra kỹ từng con số giá bán và kích thước trên từng dòng để không bị lệch hàng.`
    );
  } else {
    const headers = opts.customTemplate?.headers || [];
    const sampleRows = opts.customTemplate?.sampleRows || [];
    parts.push(
      `Hãy đọc toàn bộ dữ liệu trong ${opts.pageLabel || 'trang tài liệu đính kèm'} và chuyển đổi sang cấu trúc bảng theo ĐÚNG mẫu CSV sau.`
    );
    parts.push(
      `DANH SÁCH CỘT BẮT BUỘC (giữ nguyên tên khóa chính xác):\n${JSON.stringify(headers)}`
    );
    if (sampleRows.length > 0) {
      parts.push(
        `DÒNG MẪU THAM KHẢO TỪ FILE CSV CỦA NGƯỜI DÙNG (chỉ bắt chước định dạng & quy ước dữ liệu, KHÔNG chép số liệu cũ):\n${JSON.stringify(
          sampleRows.slice(0, 3),
          null,
          2
        )}`
      );
    }
    parts.push(
      `QUY TẮC TRẢ VỀ JSON BẮT BUỘC:
- Trả về DUY NHẤT một mảng JSON hợp lệ (hoặc object { "rows": [...] }), mỗi phần tử là một object chứa ĐẦY ĐỦ các khóa đúng như danh sách cột ở trên.
- Nếu một sản phẩm có nhiều biến thể/mức giá tương ứng nhiều dòng trong mẫu CSV, hãy tách thành từng object dòng tương ứng.
- Không bỏ sót dòng nào, không thêm lời giải thích ngoài JSON.`
    );
  }

  if (opts.extraInstruction?.trim()) {
    parts.push(`YÊU CẦU BỔ SUNG CỦA NGƯỜI DÙNG:\n${opts.extraInstruction.trim()}`);
  }

  return parts.join('\n\n');
}

/**
 * Complete starter preset for Nội thất Hòa Phát (The One) with all 73 hierarchical categories,
 * matching the user's tm-tools preset JSON.
 */
export const HOA_PHAT_CATEGORIES: AiCategoryNode[] = [
  { title: 'Nội thất The one', slug: 'noi-that-the-one' },
  { title: 'NỘI THẤT VĂN PHÒNG', slug: 'noi-that-van-phong', pid: 'noi-that-the-one' },
  { title: 'Ghế văn phòng', slug: 'ghe-van-phong', pid: 'noi-that-van-phong' },
  { title: 'Ghế lãnh đạo cao cấp', slug: 'ghe-lanh-dao-cao-cap', pid: 'ghe-van-phong' },
  { title: 'Ghế lãnh đạo', slug: 'ghe-lanh-dao', pid: 'ghe-van-phong' },
  { title: 'Ghế nhân viên', slug: 'ghe-nhan-vien', pid: 'ghe-van-phong' },
  { title: 'Ghế phòng họp', slug: 'ghe-phong-hop', pid: 'ghe-van-phong' },
  { title: 'Ghế lưới cao cấp', slug: 'ghe-luoi-cao-cap', pid: 'ghe-van-phong' },
  { title: 'Ghế xoay trẻ em', slug: 'ghe-xoay-tre-em', pid: 'ghe-van-phong' },
  { title: 'Bàn văn phòng', slug: 'ban-van-phong', pid: 'noi-that-van-phong' },
  { title: 'Bàn Veneer', slug: 'ban-veneer', pid: 'ban-van-phong' },
  { title: 'Bàn sơn PU', slug: 'ban-son-pu', pid: 'ban-van-phong' },
  { title: 'Bàn Royal', slug: 'ban-royal', pid: 'ban-van-phong' },
  { title: 'Bàn Newtrend', slug: 'ban-newtrend', pid: 'ban-van-phong' },
  { title: 'Bàn Athena', slug: 'ban-athena', pid: 'ban-van-phong' },
  { title: 'Bàn SV', slug: 'ban-sv', pid: 'ban-van-phong' },
  { title: 'Bàn HP', slug: 'ban-hp', pid: 'ban-van-phong' },
  { title: 'Bàn chân sắt', slug: 'ban-chan-sat', pid: 'ban-van-phong' },
  { title: 'Bàn máy tính', slug: 'ban-may-tinh', pid: 'noi-that-van-phong' },
  { title: 'Bàn họp', slug: 'ban-hop', pid: 'noi-that-van-phong' },
  { title: 'Hộc và tủ phụ', slug: 'hoc-va-tu-phu', pid: 'noi-that-van-phong' },
  { title: 'Hộc bàn', slug: 'hoc-ban', pid: 'hoc-va-tu-phu' },
  { title: 'Tủ phụ', slug: 'tu-phu', pid: 'hoc-va-tu-phu' },
  { title: 'Vách ngăn văn phòng', slug: 'vach-ngan-van-phong', pid: 'noi-that-van-phong' },
  { title: 'Tủ văn phòng', slug: 'tu-van-phong', pid: 'noi-that-van-phong' },
  { title: 'Tủ gỗ văn phòng', slug: 'tu-go-van-phong', pid: 'tu-van-phong' },
  { title: 'Tủ sắt văn phòng - Giá sách - MCF', slug: 'tu-sat-van-phong-gia-sach-mcf', pid: 'tu-van-phong' },
  { title: 'Sofa văn phòng', slug: 'sofa-van-phong', pid: 'noi-that-van-phong' },
  { title: 'Ghế Sofa', slug: 'ghe-sofa', pid: 'sofa-van-phong' },
  { title: 'Bàn Sofa', slug: 'ban-sofa', pid: 'sofa-van-phong' },
  { title: 'NỘI THẤT GIA DỤNG', slug: 'noi-that-gia-dung', pid: 'noi-that-the-one' },
  { title: 'Nội thất gia dụng làm từ ống thép, inox', slug: 'noi-that-gia-dung-lam-tu-ong-thep-inox', pid: 'noi-that-gia-dung' },
  { title: 'Ghế gấp, ghế tĩnh khung thép, inox', slug: 'ghe-gap-ghe-tinh-khung-thep-inox', pid: 'noi-that-gia-dung-lam-tu-ong-thep-inox' },
  { title: 'Bàn gấp, bàn tĩnh khung thép, inox', slug: 'ban-gap-ban-tinh-khung-thep-inox', pid: 'noi-that-gia-dung-lam-tu-ong-thep-inox' },
  { title: 'Ghế đôn khung thép, inox', slug: 'ghe-don-khung-thep-inox', pid: 'noi-that-gia-dung-lam-tu-ong-thep-inox' },
  { title: 'Cầu là, mắc áo, xích đu, thang gấp khung thép, inox', slug: 'cau-la-mac-ao-xich-du-thang-gap-khung-thep-inox', pid: 'noi-that-gia-dung-lam-tu-ong-thep-inox' },
  { title: 'Nội thất gia dụng làm từ gỗ tự nhiên, gỗ công nghiệp', slug: 'noi-that-gia-dung-lam-tu-go-tu-nhien-go-cong-nghiep', pid: 'noi-that-gia-dung' },
  { title: 'Két bạc', slug: 'ket-bac', pid: 'noi-that-gia-dung' },
  { title: 'Két cao cấp Legend - Pioneer', slug: 'ket-cao-cap-legend-pioneer', pid: 'ket-bac' },
  { title: 'Két chống cháy KS', slug: 'ket-chong-chay-ks', pid: 'ket-bac' },
  { title: 'Két tài lộc KT', slug: 'ket-tai-loc-kt', pid: 'ket-bac' },
  { title: 'Két an toàn KA', slug: 'ket-an-toan-ka', pid: 'ket-bac' },
  { title: 'Két khách sạn KKS', slug: 'ket-khach-san-kks', pid: 'ket-bac' },
  { title: 'Két nhập khẩu KDH', slug: 'ket-nhap-khau-kdh', pid: 'ket-bac' },
  { title: 'NỘI THẤT CÔNG TRÌNH', slug: 'noi-that-cong-trinh', pid: 'noi-that-the-one' },
  { title: 'Ghế hội trường', slug: 'ghe-hoi-truong', pid: 'noi-that-cong-trinh' },
  { title: 'Ghế hội trường TC, MC', slug: 'ghe-hoi-truong-tc-mc', pid: 'ghe-hoi-truong' },
  { title: 'Ghế hội trường gỗ tự nhiên', slug: 'ghe-hoi-truong-go-tu-nhien', pid: 'ghe-hoi-truong' },
  { title: 'Ghế phòng chờ GPC-PC', slug: 'ghe-phong-cho-gpc-pc', pid: 'noi-that-cong-trinh' },
  { title: 'Ghế sân vận động', slug: 'ghe-san-van-dong', pid: 'noi-that-cong-trinh' },
  { title: 'Bàn hội trường - Bàn quầy lễ tân', slug: 'ban-hoi-truong-ban-quay-le-tan', pid: 'noi-that-cong-trinh' },
  { title: 'Bàn hội trường gỗ tự nhiên - Veneer - Sơn PU', slug: 'ban-hoi-truong-go-tu-nhien-veneer-son-pu', pid: 'ban-hoi-truong-ban-quay-le-tan' },
  { title: 'Bàn hội trường gỗ công nghiệp SV, HP', slug: 'ban-hoi-truong-go-cong-nghiep-sv-hp', pid: 'ban-hoi-truong-ban-quay-le-tan' },
  { title: 'Bàn hội trường khung thép EB', slug: 'ban-hoi-truong-khung-thep-eb', pid: 'ban-hoi-truong-ban-quay-le-tan' },
  { title: 'Bàn quầy lễ tân', slug: 'ban-quay-le-tan', pid: 'ban-hoi-truong-ban-quay-le-tan' },
  { title: 'Bàn gấp khung thép', slug: 'ban-gap-khung-thep', pid: 'ban-hoi-truong-ban-quay-le-tan' },
  { title: 'Bục phát biểu - Bục tượng Bác', slug: 'buc-phat-bieu-buc-tuong-bac', pid: 'noi-that-cong-trinh' },
  { title: 'Bàn ghế ăn khu công nghiệp', slug: 'ban-ghe-an-khu-cong-nghiep', pid: 'noi-that-cong-trinh' },
  { title: 'Giá siêu thị', slug: 'gia-sieu-thi', pid: 'noi-that-cong-trinh' },
  { title: 'Ghế quầy bar', slug: 'ghe-quay-bar', pid: 'noi-that-cong-trinh' },
  { title: 'Bàn ghế cafe - khách sạn - quán ăn nhanh', slug: 'ban-ghe-cafe-khach-san-quan-an-nhanh', pid: 'noi-that-cong-trinh' },
  { title: 'NỘI THẤT TRƯỜNG HỌC', slug: 'noi-that-truong-hoc', pid: 'noi-that-the-one' },
  { title: 'NỘI THẤT Y TẾ', slug: 'noi-that-y-te', pid: 'noi-that-the-one' },
  { title: 'NỘI THẤT GIA ĐÌNH', slug: 'noi-that-gia-dinh', pid: 'noi-that-the-one' },
  { title: 'Nội thất gia đình Hòa Phát', slug: 'noi-that-gia-dinh-hoa-phat', pid: 'noi-that-gia-dinh' },
  { title: 'Nội thất phòng khách', slug: 'noi-that-phong-khach', pid: 'noi-that-gia-dinh-hoa-phat' },
  { title: 'Nội thất phòng ăn', slug: 'noi-that-phong-an', pid: 'noi-that-gia-dinh-hoa-phat' },
  { title: 'Nội thất phòng ngủ', slug: 'noi-that-phong-ngu', pid: 'noi-that-gia-dinh-hoa-phat' },
  { title: 'Tủ giầy', slug: 'tu-giay', pid: 'noi-that-gia-dinh-hoa-phat' },
  { title: 'Bàn làm việc', slug: 'ban-lam-viec', pid: 'noi-that-gia-dinh-hoa-phat' },
  { title: 'Nội thất gia đình nhập khẩu', slug: 'noi-that-gia-dinh-nhap-khau', pid: 'noi-that-gia-dinh' },
  { title: 'Nội thất theo phong cách Hiện đại', slug: 'noi-that-theo-phong-cach-hien-dai', pid: 'noi-that-gia-dinh-nhap-khau' },
  { title: 'Nội thất theo phong cách Tân cổ điển', slug: 'noi-that-theo-phong-cach-tan-co-dien', pid: 'noi-that-gia-dinh-nhap-khau' },
];

export function createHoaPhatStarterPreset(): AiPromptPreset {
  return {
    id: '97c78f04-6576-4b7c-9b03-696698133d40',
    name: 'Sản phẩm - Hòa Phát (The One)',
    scope: 'extract',
    outputFormat: 'json',
    description:
      'Tài liệu: bảng giá tổng hợp các sản phẩm Nội thất Hòa Phát (The One) — gồm ghế, bàn, tủ, hộc, két bạc, nội thất công trình, gia dụng, trường học, y tế...\nMỗi dòng là một mã SKU; nếu có nhiều dòng giá xếp dọc/ngang theo chất liệu, màu sắc hoặc kích thước thì tách thành variants.\ntitle: đặt đúng theo loại sản phẩm thực tế trên trang + mã SKU (ví dụ "Hộc sắt di động HS2", "Bàn Veneer DT1890V", "Ghế lưới GL113"). Không tự gán sai loại sản phẩm.\ndescription: mô tả đúng chất liệu, kiểu dáng, công năng theo đúng nội dung trên trang và kết thúc bằng câu "Kích thước: Rộng .. x Sâu .. x Cao .. (mm)."',
    sample: JSON.stringify(
      {
        sku: 'TQ01',
        title: 'Ghế lãnh đạo cao cấp TQ01',
        categorySlug: 'ghe-lanh-dao-cao-cap',
        isNewProduct: false,
        width: '700',
        depth: '810',
        height: '1155-1210',
        description:
          'Ghế lãnh đạo cao cấp đệm tựa bọc da thật tại phần tiếp xúc trực tiếp với người sử dụng, da công nghiệp hoặc PVC. Chân tay gỗ sơn. Kích thước: Rộng 700 x Sâu 810 x Cao 1155-1210 (mm).',
        shortDesc:
          'Ghế lãnh đạo cao cấp TQ01 chân tay gỗ sơn, tùy chọn bọc da thật, da CN hoặc PVC.',
        opt1Name: 'Chất liệu',
        variants: [
          { opt1Val: 'Da thật', price: '5160000' },
          { opt1Val: 'Da công nghiệp', price: '4180000' },
          { opt1Val: 'PVC', price: '4050000' },
        ],
      },
      null,
      2
    ),
    categoryMode: 'auto',
    categories: HOA_PHAT_CATEGORIES,
    csvTemplate: {
      mode: 'product-25',
      name: 'product-25-columns.csv',
      headers: [...PRODUCT_CSV_COLUMNS],
      extraTags: ['hoa-phat', 'the-one'],
      status: 'published',
      manageStock: '1',
    },
    builtIn: true,
    updatedAt: new Date().toISOString(),
  };
}
