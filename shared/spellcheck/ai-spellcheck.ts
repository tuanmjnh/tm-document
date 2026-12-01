import type { SpellIssueCategory, SpellIssueDraft } from './types';

export interface AiSpellSuggestionRaw {
  original: string;
  suggestion: string;
  reason: string;
  category?: string;
  language?: string;
}

const VALID_CATEGORIES = new Set<SpellIssueCategory>([
  'spelling',
  'diacritics',
  'grammar',
  'punctuation',
  'spacing',
  'capitalization',
  'repeated_word',
]);

function normalizeCategory(raw: unknown): SpellIssueCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as SpellIssueCategory)) {
    return raw as SpellIssueCategory;
  }
  return 'spelling';
}

export function buildAiSpellcheckPrompt(
  languageCodes: string[],
  isEn: boolean
): string {
  const langLabel =
    languageCodes.length > 0 ? languageCodes.join(', ').toUpperCase() : 'VI, EN';
  return isEn
    ? `You are a strict, accurate proofreader for languages: ${langLabel}.
Inspect the input text for genuine spelling, Vietnamese diacritic/tone, grammar, punctuation, or capitalization errors.
Do NOT rewrite stylistic preferences or invent errors when the text is correct.
Return ONLY a valid JSON array (no markdown code fences, no commentary) where each item has:
{"original":"exact substring from text","suggestion":"corrected substring","reason":"short explanation in English","category":"spelling|diacritics|grammar|punctuation|spacing|capitalization|repeated_word","language":"vi|en"}
Return [] if there are no genuine mistakes. Max 25 items.`
    : `Bạn là biên tập viên soát lỗi chính tả và ngữ pháp chính xác cho ngôn ngữ: ${langLabel}.
Hãy kiểm tra văn bản đầu vào để phát hiện các lỗi chính tả, sai dấu thanh tiếng Việt, lỗi gõ Telex, ngữ pháp, dấu câu hoặc viết hoa thực sự sai.
KHÔNG sửa phong cách cá nhân, KHÔNG bịa lỗi khi câu đã đúng.
Chỉ trả về duy nhất một mảng JSON hợp lệ (không bọc markdown, không giải thích thêm), mỗi phần tử gồm:
{"original":"đoạn chữ sai chính xác trong văn bản","suggestion":"đoạn chữ đúng","reason":"giải thích ngắn gọn bằng tiếng Việt","category":"spelling|diacritics|grammar|punctuation|spacing|capitalization|repeated_word","language":"vi|en"}
Nếu không có lỗi nào hãy trả về []. Tối đa 25 lỗi.`;
}

export function parseAiSpellcheckResponse(
  rawOutput: string,
  sourceText: string,
  customDictionary: Set<string>
): SpellIssueDraft[] {
  const trimmed = rawOutput.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  const firstBracket = candidate.indexOf('[');
  const lastBracket = candidate.lastIndexOf(']');
  if (firstBracket === -1 || lastBracket <= firstBracket) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.slice(firstBracket, lastBracket + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const drafts: SpellIssueDraft[] = [];
  const usedOffsets = new Set<number>();

  for (const item of parsed.slice(0, 30)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const original = typeof rec.original === 'string' ? rec.original : '';
    const suggestion = typeof rec.suggestion === 'string' ? rec.suggestion : '';
    const reason =
      typeof rec.reason === 'string' && rec.reason.trim()
        ? rec.reason.trim()
        : 'Đề xuất chỉnh sửa từ AI.';

    if (!original || !suggestion || original === suggestion) continue;
    if (customDictionary.has(original.trim().toLowerCase())) continue;

    // Locate first unused exact match in sourceText
    let searchFrom = 0;
    let foundIdx = -1;
    while (searchFrom < sourceText.length) {
      const idx = sourceText.indexOf(original, searchFrom);
      if (idx === -1) break;
      if (!usedOffsets.has(idx)) {
        foundIdx = idx;
        break;
      }
      searchFrom = idx + original.length;
    }
    if (foundIdx === -1) continue;
    usedOffsets.add(foundIdx);

    const category = normalizeCategory(rec.category);
    const lang =
      typeof rec.language === 'string' && rec.language.trim()
        ? rec.language.trim().toLowerCase()
        : 'ai';

    drafts.push({
      language: lang,
      start: foundIdx,
      end: foundIdx + original.length,
      original,
      suggestions: [suggestion],
      category,
      severity: category === 'spelling' || category === 'diacritics' ? 'error' : 'warning',
      reason,
      reasonEn: reason,
      source: 'ai',
      ruleId: `ai.${category}.${foundIdx}`,
    });
  }

  return drafts;
}
