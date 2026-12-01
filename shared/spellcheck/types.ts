export type SpellIssueCategory =
  | 'spelling'
  | 'diacritics'
  | 'grammar'
  | 'punctuation'
  | 'spacing'
  | 'capitalization'
  | 'repeated_word';

export type SpellIssueSeverity = 'error' | 'warning' | 'style';

export interface SpellIssue {
  id: string;
  language: string;
  start: number;
  end: number;
  original: string;
  suggestions: string[];
  category: SpellIssueCategory;
  severity: SpellIssueSeverity;
  reason: string;
  reasonEn: string;
  source: 'local' | 'ai';
  ruleId: string;
}

export type SpellIssueDraft = Omit<SpellIssue, 'id'>;

/**
 * Extensible language pack contract.
 * To add a new language later (e.g., 'fr', 'ja', 'ko', 'de'),
 * implement this interface and register it via `registerSpellLanguagePack()`.
 */
export interface SpellLanguagePack {
  code: string;
  name: string;
  nativeName: string;
  badge: string;
  /** Returns 0..1 confidence score that the text contains this language. */
  detectScore: (text: string) => number;
  /** Runs synchronous local spell/grammar checks and returns offset-indexed issues. */
  check: (text: string, customDictionary: Set<string>) => SpellIssueDraft[];
}

export interface SpellcheckRunOptions {
  /** Selected language codes, or 'auto' to detect automatically from registered packs. */
  languages: string[] | 'auto';
  customDictionary?: Iterable<string>;
  ignoredSignatures?: Set<string>;
}

export interface SpellcheckResult {
  issues: SpellIssue[];
  detectedLanguages: string[];
  activeLanguages: string[];
  stats: {
    total: number;
    errors: number;
    warnings: number;
    style: number;
    byCategory: Record<SpellIssueCategory, number>;
  };
}
