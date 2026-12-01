import type { TemplateVariable } from '@/shared/templates/template-engine';

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

function readThreeDigits(num: number, showZeroHundred: boolean): string {
  const hundreds = Math.floor(num / 100);
  const tens = Math.floor((num % 100) / 10);
  const ones = num % 10;

  const parts: string[] = [];

  if (hundreds > 0 || showZeroHundred) {
    parts.push(`${DIGITS[hundreds]} trăm`);
  }

  if (tens === 0) {
    if (ones > 0) {
      if (hundreds > 0 || showZeroHundred) {
        parts.push('lẻ');
      }
      parts.push(DIGITS[ones]);
    }
  } else if (tens === 1) {
    parts.push('mười');
    if (ones === 5) {
      parts.push('lăm');
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  } else {
    parts.push(`${DIGITS[tens]} mươi`);
    if (ones === 1) {
      parts.push('mốt');
    } else if (ones === 4) {
      parts.push('tư');
    } else if (ones === 5) {
      parts.push('lăm');
    } else if (ones > 0) {
      parts.push(DIGITS[ones]);
    }
  }

  return parts.join(' ').trim();
}

/**
 * Parses a Vietnamese currency string or number (e.g. "125.000.000", "18,500,000 đ")
 * into a clean integer number, or returns null if invalid.
 */
export function parseVietnameseAmount(input: string | number): number | null {
  if (typeof input === 'number') {
    return Number.isFinite(input) ? Math.round(input) : null;
  }
  const cleaned = input
    .trim()
    .replace(/^(?:vnđ|vnd|₫)\s*/i, '')
    .replace(/\s*(?:vnđ|vnd|đ|₫)$/i, '')
    .replace(/[\s.,]/g, '');
  if (!/^-?\d+$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  if (!Number.isSafeInteger(parsed)) return null;
  return parsed;
}

/**
 * Converts a Vietnamese currency amount to standard official Vietnamese words.
 * Example: "125.000.000" -> "Một trăm hai mươi lăm triệu đồng chẵn"
 */
export function vietnameseCurrencyToWords(
  input: string | number,
  unit = 'đồng'
): string {
  const amount = parseVietnameseAmount(input);
  if (amount === null) return '';

  if (amount === 0) {
    return `Không ${unit}`;
  }

  const isNegative = amount < 0;
  let remaining = Math.abs(amount);

  const groups: number[] = [];
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }

  const chunks: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const val = groups[i];
    if (val === 0) continue;
    const isMostSignificant = i === groups.length - 1;
    const text = readThreeDigits(val, !isMostSignificant);
    const scale = SCALES[i] || '';
    chunks.push(scale ? `${text} ${scale}` : text);
  }

  const rawPhrase = `${isNegative ? 'âm ' : ''}${chunks.join(' ')} ${unit}`.replace(/\s+/g, ' ').trim();
  const suffix = Math.abs(amount) >= 1000 && Math.abs(amount) % 1000 === 0 && unit === 'đồng'
    ? ' chẵn'
    : '';

  const result = `${rawPhrase}${suffix}`;
  return result.charAt(0).toUpperCase() + result.slice(1);
}

/**
 * Checks whether a template placeholder key represents a numeric currency amount.
 */
export function isMoneyVariableKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower.includes('bang_chu') || lower.includes('chu') || lower.includes('words')) {
    return false;
  }
  return /(so_tien|gia_tri|tong_tien|don_gia|thanh_tien|tam_ung|kinh_phi|muc_luong|luong|chi_phi|amount|price|total|fee|budget)/i.test(
    lower
  );
}

/**
 * Finds the best companion "amount in words" variable key in a template.
 */
export function findWordsCompanionVariable(
  moneyKey: string,
  allKeys: string[]
): string | null {
  const exact = `${moneyKey}_bang_chu`;
  const exactFound = allKeys.find((k) => k.toLowerCase() === exact.toLowerCase());
  if (exactFound) return exactFound;

  const generic = allKeys.find((k) => /bang_chu|in_words|amount_words/i.test(k));
  return generic || null;
}

// ============================================================================
// ORGANIZATION AUTO-FILL PROFILE (Saved in IndexedDB KV)
// ============================================================================

export const ORG_PROFILE_KV_KEY = 'template_org_profile_v1';

export interface OrgAutofillProfile {
  companyName: string;
  taxCode: string;
  address: string;
  phone: string;
  representative: string;
  department: string;
  preparerName: string;
  autoFillTodayDate: boolean;
}

export const DEFAULT_ORG_AUTOFILL_PROFILE: OrgAutofillProfile = {
  companyName: '',
  taxCode: '',
  address: '',
  phone: '',
  representative: '',
  department: '',
  preparerName: '',
  autoFillTodayDate: true,
};

export function hasOrgProfileData(profile: OrgAutofillProfile): boolean {
  return Boolean(
    profile.companyName.trim() ||
      profile.taxCode.trim() ||
      profile.address.trim() ||
      profile.phone.trim() ||
      profile.representative.trim() ||
      profile.department.trim() ||
      profile.preparerName.trim()
  );
}

/**
 * Maps saved organization defaults onto matching template variable keys.
 */
export function mapOrgProfileToVariables(
  profile: OrgAutofillProfile,
  variables: TemplateVariable[]
): Record<string, string> {
  const updates: Record<string, string> = {};
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  const todayStr = `${dd}/${mm}/${yyyy}`;
  const monthYearStr = `${mm}/${yyyy}`;

  for (const v of variables) {
    const k = v.key.toLowerCase();

    if (
      profile.companyName.trim() &&
      /(ben_b_ten|ten_don_vi|ten_cong_ty|co_quan|don_vi|company_name|org_name)/i.test(k)
    ) {
      updates[v.key] = profile.companyName.trim();
      continue;
    }
    if (profile.taxCode.trim() && /(ben_b_mst|^mst$|ma_so_thue|tax_code)/i.test(k)) {
      updates[v.key] = profile.taxCode.trim();
      continue;
    }
    if (profile.address.trim() && /(dia_chi|address)/i.test(k)) {
      updates[v.key] = profile.address.trim();
      continue;
    }
    if (profile.phone.trim() && /(so_dien_thoai|dien_thoai|sdt|phone|hotline)/i.test(k)) {
      updates[v.key] = profile.phone.trim();
      continue;
    }
    if (
      profile.representative.trim() &&
      /(ben_b_dai_dien|nguoi_dai_dien|dai_dien|giam_doc|representative)/i.test(k)
    ) {
      updates[v.key] = profile.representative.trim();
      continue;
    }
    if (profile.department.trim() && /(phong_ban|bo_phan|department)/i.test(k)) {
      updates[v.key] = profile.department.trim();
      continue;
    }
    if (
      profile.preparerName.trim() &&
      /(nguoi_lap|nguoi_de_nghi|ho_ten|preparer|author)/i.test(k)
    ) {
      updates[v.key] = profile.preparerName.trim();
      continue;
    }

    if (profile.autoFillTodayDate) {
      if (/(thang_nam|month_year)/i.test(k)) {
        updates[v.key] = monthYearStr;
      } else if (/(ngay_ky|ngay_lap|ngay_de_nghi|ngay_ban_giao|ngay_bao_gia|^ngay$|date)/i.test(k)) {
        updates[v.key] = todayStr;
      }
    }
  }

  return updates;
}
