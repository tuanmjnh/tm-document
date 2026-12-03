import type {
  SpellIssue,
  SpellIssueCategory,
  SpellIssueDraft,
  SpellIssueSeverity,
  SpellLanguagePack,
  SpellcheckResult,
  SpellcheckRunOptions,
} from './types';
import { viSpellPack } from './packs/vi-pack';
import { enSpellPack } from './packs/en-pack';

export const CUSTOM_DICTIONARY_STORAGE_KEY = 'tm_doc_spell_custom_dict_v1';

const registeredPacks = new Map<string, SpellLanguagePack>();

/**
 * Register a new language pack at runtime or build time.
 * Future languages (fr, ja, ko, de, zh...) plug into this exact registry.
 */
export function registerSpellLanguagePack(pack: SpellLanguagePack): void {
  registeredPacks.set(pack.code.toLowerCase(), pack);
}

// Register default built-in packs (Vietnamese & English)
registerSpellLanguagePack(viSpellPack);
registerSpellLanguagePack(enSpellPack);

export function getSpellLanguagePacks(): SpellLanguagePack[] {
  return Array.from(registeredPacks.values());
}

export function getSpellLanguagePack(code: string): SpellLanguagePack | undefined {
  return registeredPacks.get(code.toLowerCase());
}

/**
 * Universal language-agnostic formatting checks (spacing, punctuation, sentence start).
 */
function runUniversalChecks(text: string): SpellIssueDraft[] {
  const issues: SpellIssueDraft[] = [];
  let m: RegExpExecArray | null;

  // 1. Multiple consecutive spaces inside a line (ignore indentation at line start)
  const multiSpaceRx = /([^\s\n])( {2,})([^\s\n])/g;
  while ((m = multiSpaceRx.exec(text)) !== null) {
    const start = m.index + 1;
    const end = start + m[2].length;
    issues.push({
      language: 'universal',
      start,
      end,
      original: m[2],
      suggestions: [' '],
      category: 'spacing',
      severity: 'warning',
      reason: `Dư ${m[2].length - 1} khoảng trắng liên tiếp giữa các từ.`,
      reasonEn: `Extra consecutive spaces (${m[2].length} spaces).`,
      source: 'local',
      ruleId: 'universal.multi_space',
    });
  }

  // 2. Space before punctuation (e.g., "văn bản ,", "kết thúc .")
  const spaceBeforePunctRx = /([\p{L}\p{N}])\s+([,.;:!?])(?=\s|$|\n)/gu;
  while ((m = spaceBeforePunctRx.exec(text)) !== null) {
    const start = m.index;
    const end = m.index + m[0].length;
    const fixed = `${m[1]}${m[2]}`;
    issues.push({
      language: 'universal',
      start,
      end,
      original: m[0],
      suggestions: [fixed],
      category: 'punctuation',
      severity: 'warning',
      reason: `Không đặt khoảng trắng trước dấu "${m[2]}".`,
      reasonEn: `Remove space before punctuation "${m[2]}".`,
      source: 'local',
      ruleId: 'universal.space_before_punct',
    });
  }

  // 3. Missing space after comma/semicolon/colon followed directly by a letter
  // Skip URLs (://), times (10:30), decimals (3.14), file extensions (.docx), abbreviations
  const missingSpaceAfterPunctRx = /([\p{L}])([,;:])([\p{L}])/gu;
  while ((m = missingSpaceAfterPunctRx.exec(text)) !== null) {
    const start = m.index;
    const end = m.index + m[0].length;
    // Skip URL scheme like http: or https:
    if (m[2] === ':' && text.slice(end - 1, end + 2).startsWith('//')) continue;
    const fixed = `${m[1]}${m[2]} ${m[3]}`;
    issues.push({
      language: 'universal',
      start,
      end,
      original: m[0],
      suggestions: [fixed],
      category: 'punctuation',
      severity: 'warning',
      reason: `Thiếu khoảng trắng sau dấu "${m[2]}".`,
      reasonEn: `Add a space after "${m[2]}".`,
      source: 'local',
      ruleId: 'universal.space_after_punct',
    });
  }

  // 4. Lowercase letter right after sentence-ending punctuation (. ! ?) + space
  const sentenceCapRx = /([.!?]\s+)([\p{Ll}])/gu;
  while ((m = sentenceCapRx.exec(text)) !== null) {
    const prefix = text.slice(Math.max(0, m.index - 8), m.index + 1).toLowerCase();
    // Skip common abbreviations like "v.v.", "tp.", "mr.", "ms.", "dr.", "e.g.", "i.e.", "vs.", "etc."
    if (/(v\.v\.|tp\.|mr\.|mrs\.|ms\.|dr\.|st\.|vs\.|etc\.|e\.g\.|i\.e\.|số\.|đ\/c\.)$/.test(prefix)) {
      continue;
    }
    const charStart = m.index + m[1].length;
    const ch = m[2];
    issues.push({
      language: 'universal',
      start: charStart,
      end: charStart + ch.length,
      original: ch,
      suggestions: [ch.toUpperCase()],
      category: 'capitalization',
      severity: 'style',
      reason: 'Chữ cái đầu câu mới nên viết hoa.',
      reasonEn: 'Capitalize the first letter of a new sentence.',
      source: 'local',
      ruleId: 'universal.sentence_cap',
    });
  }

  return issues;
}

export function detectLanguagesInText(text: string): string[] {
  const packs = getSpellLanguagePacks();
  const scored = packs
    .map((p) => ({ code: p.code, score: p.detectScore(text) }))
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return packs.map((p) => p.code);
  }
  return scored.map((x) => x.code);
}

export function getIssueSignature(issue: Pick<SpellIssue, 'ruleId' | 'original' | 'start'>): string {
  return `${issue.ruleId}::${issue.original.toLowerCase()}::${issue.start}`;
}

const SEVERITY_RANK: Record<SpellIssueSeverity, number> = {
  error: 3,
  warning: 2,
  style: 1,
};

function createEmptyCategoryCounts(): Record<SpellIssueCategory, number> {
  return {
    spelling: 0,
    diacritics: 0,
    grammar: 0,
    punctuation: 0,
    spacing: 0,
    capitalization: 0,
    repeated_word: 0,
  };
}

export function buildSpellcheckStats(issues: SpellIssue[]): SpellcheckResult['stats'] {
  const byCategory = createEmptyCategoryCounts();
  let errors = 0;
  let warnings = 0;
  let style = 0;
  for (const item of issues) {
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    if (item.severity === 'error') errors += 1;
    else if (item.severity === 'warning') warnings += 1;
    else style += 1;
  }
  return {
    total: issues.length,
    errors,
    warnings,
    style,
    byCategory,
  };
}

export function mergeAndSortSpellIssues(
  rawIssues: SpellIssueDraft[],
  ignoredSignatures?: Set<string>
): SpellIssue[] {
  // Sort by start asc, then higher severity first, then longer span first
  const sorted = [...rawIssues].sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    const sevDiff = SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity];
    if (sevDiff !== 0) return sevDiff;
    return b.end - b.start - (a.end - a.start);
  });

  const nonOverlapping: SpellIssue[] = [];
  let lastEnd = -1;
  let seq = 0;

  for (const item of sorted) {
    if (item.start < 0 || item.end <= item.start) continue;
    const sig = getIssueSignature(item);
    if (ignoredSignatures?.has(sig)) continue;
    if (item.start < lastEnd) continue;
    seq += 1;
    nonOverlapping.push({
      ...item,
      id: `sp-${seq}-${item.start}-${item.end}`,
    });
    lastEnd = item.end;
  }

  return nonOverlapping;
}

export function runLocalSpellcheck(
  text: string,
  options: SpellcheckRunOptions
): SpellcheckResult {
  const detectedLanguages = detectLanguagesInText(text);
  const activeLanguages =
    options.languages === 'auto'
      ? detectedLanguages
      : options.languages.filter((code) => registeredPacks.has(code.toLowerCase()));

  if (!text.trim()) {
    return {
      issues: [],
      detectedLanguages,
      activeLanguages,
      stats: buildSpellcheckStats([]),
    };
  }

  const customDict = new Set<string>();
  if (options.customDictionary) {
    for (const word of options.customDictionary) {
      const clean = word.trim().toLowerCase();
      if (clean) customDict.add(clean);
    }
  }

  const collected: SpellIssueDraft[] = [];
  for (const code of activeLanguages) {
    const pack = registeredPacks.get(code.toLowerCase());
    if (!pack) continue;
    collected.push(...pack.check(text, customDict));
  }
  collected.push(...runUniversalChecks(text));

  const issues = mergeAndSortSpellIssues(collected, options.ignoredSignatures);

  return {
    issues,
    detectedLanguages,
    activeLanguages,
    stats: buildSpellcheckStats(issues),
  };
}

export function applySingleSpellFix(
  text: string,
  issue: SpellIssue,
  replacement: string
): string {
  if (issue.start < 0 || issue.end > text.length) return text;
  if (text.slice(issue.start, issue.end) !== issue.original) {
    // Safe fallback: find first exact occurrence near expected start
    const nearIdx = text.indexOf(issue.original, Math.max(0, issue.start - 40));
    if (nearIdx === -1) return text;
    return text.slice(0, nearIdx) + replacement + text.slice(nearIdx + issue.original.length);
  }
  return text.slice(0, issue.start) + replacement + text.slice(issue.end);
}

export function applyAllSpellFixes(text: string, issues: SpellIssue[]): string {
  const fixable = [...issues]
    .filter((i) => i.suggestions.length > 0 && i.start >= 0 && i.end <= text.length)
    .sort((a, b) => b.start - a.start);

  let next = text;
  let lastStart = Number.POSITIVE_INFINITY;
  for (const issue of fixable) {
    if (issue.end > lastStart) continue;
    if (next.slice(issue.start, issue.end) !== issue.original) continue;
    next = next.slice(0, issue.start) + issue.suggestions[0] + next.slice(issue.end);
    lastStart = issue.start;
  }
  return next;
}

export const CUSTOM_DICTIONARY_CHANGED_EVENT = 'tm-spell-custom-dict-changed';

export function loadCustomSpellDictionary(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CUSTOM_DICTIONARY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .filter((x): x is string => typeof x === 'string')
          .map((x) => x.trim().toLowerCase())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

export function saveCustomSpellDictionary(words: string[]): string[] {
  const clean = Array.from(
    new Set(words.map((w) => w.trim().toLowerCase()).filter(Boolean))
  ).sort();
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CUSTOM_DICTIONARY_STORAGE_KEY, JSON.stringify(clean));
      window.dispatchEvent(
        new CustomEvent(CUSTOM_DICTIONARY_CHANGED_EVENT, { detail: { words: clean } })
      );
    } catch {
      // ignore storage quota errors
    }
  }
  return clean;
}

export function addWordToCustomSpellDictionary(word: string): string[] {
  const clean = word.trim().toLowerCase();
  const current = loadCustomSpellDictionary();
  if (!clean) return current;
  return saveCustomSpellDictionary([...current, clean]);
}

export function removeWordFromCustomSpellDictionary(word: string): string[] {
  const clean = word.trim().toLowerCase();
  const current = loadCustomSpellDictionary();
  return saveCustomSpellDictionary(current.filter((w) => w !== clean));
}

export function subscribeCustomSpellDictionary(
  listener: (words: string[]) => void
): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handleCustom = (ev: Event) => {
    const detail = (ev as CustomEvent<{ words?: string[] }>).detail;
    listener(Array.isArray(detail?.words) ? detail.words : loadCustomSpellDictionary());
  };
  const handleStorage = (ev: StorageEvent) => {
    if (ev.key === CUSTOM_DICTIONARY_STORAGE_KEY) {
      listener(loadCustomSpellDictionary());
    }
  };
  window.addEventListener(CUSTOM_DICTIONARY_CHANGED_EVENT, handleCustom);
  window.addEventListener('storage', handleStorage);
  return () => {
    window.removeEventListener(CUSTOM_DICTIONARY_CHANGED_EVENT, handleCustom);
    window.removeEventListener('storage', handleStorage);
  };
}
