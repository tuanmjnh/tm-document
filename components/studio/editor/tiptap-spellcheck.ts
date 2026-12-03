'use client';

import type { MutableRefObject } from 'react';
import { Extension, type Editor } from '@tiptap/react';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import {
  getIssueSignature,
  runLocalSpellcheck,
} from '@/shared/spellcheck/registry';
import type { SpellIssue } from '@/shared/spellcheck/types';

export type InlineSpellLangMode = 'auto' | 'vi' | 'en' | 'all';

export interface InlineSpellIssue extends SpellIssue {
  pmFrom: number;
  pmTo: number;
}

export interface InlineSpellOptions {
  enabled: boolean;
  langMode: InlineSpellLangMode;
  customDictionary: string[];
  ignoredSignatures: Set<string>;
  ignoreTemplateTokens?: boolean;
  onIssuesChange?: (issues: InlineSpellIssue[]) => void;
}

export interface InlineSpellPluginState {
  decorations: DecorationSet;
  issues: InlineSpellIssue[];
}

export const INLINE_SPELL_PLUGIN_KEY = new PluginKey<InlineSpellPluginState>('tmInlineSpellcheck');
export const INLINE_SPELL_RECHECK_META = 'tmInlineSpellRecheck';

interface TextSegment {
  textStart: number;
  textEnd: number;
  pmFrom: number;
}

const MAX_INLINE_SCAN_CHARS = 30_000;

function resolveLanguages(langMode: InlineSpellLangMode): string[] | 'auto' {
  if (langMode === 'auto') return 'auto';
  if (langMode === 'all') return ['vi', 'en'];
  return [langMode];
}

function collectTemplateTokenSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  const rx = /\{\{[^{}]+\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    spans.push([m.index, m.index + m[0].length]);
  }
  return spans;
}

function overlapsAnySpan(start: number, end: number, spans: Array<[number, number]>): boolean {
  for (const [s, e] of spans) {
    if (start < e && end > s) return true;
  }
  return false;
}

function mapTextOffsetToPmPos(
  segments: TextSegment[],
  offset: number,
  isEnd: boolean
): number | null {
  for (const seg of segments) {
    if (isEnd) {
      if (offset > seg.textStart && offset <= seg.textEnd) {
        return seg.pmFrom + (offset - seg.textStart);
      }
    } else if (offset >= seg.textStart && offset < seg.textEnd) {
      return seg.pmFrom + (offset - seg.textStart);
    }
  }
  return null;
}

function severityToClassName(severity: SpellIssue['severity']): string {
  if (severity === 'error') return 'tm-spell-inline-error';
  if (severity === 'warning') return 'tm-spell-inline-warning';
  return 'tm-spell-inline-style';
}

function computeInlineSpellState(
  doc: PmNode,
  opts: InlineSpellOptions
): InlineSpellPluginState {
  if (!opts.enabled) {
    return { decorations: DecorationSet.empty, issues: [] };
  }

  const decorations: Decoration[] = [];
  const issues: InlineSpellIssue[] = [];
  const languages = resolveLanguages(opts.langMode);
  const customSet = new Set(opts.customDictionary.map((w) => w.trim().toLowerCase()).filter(Boolean));
  let scannedChars = 0;
  let seq = 0;

  doc.descendants((node, pos) => {
    if (scannedChars >= MAX_INLINE_SCAN_CHARS) return false;
    if (!node.isTextblock) return true;

    const segments: TextSegment[] = [];
    let blockText = '';

    node.descendants((child, childOffset) => {
      if (child.isText && child.text) {
        const textStart = blockText.length;
        blockText += child.text;
        segments.push({
          textStart,
          textEnd: blockText.length,
          pmFrom: pos + 1 + childOffset,
        });
      } else if (child.isInline && child.isAtom) {
        blockText += ' ';
      }
      return true;
    });

    if (!blockText.trim() || segments.length === 0) return false;
    scannedChars += blockText.length;

    const tokenSpans = opts.ignoreTemplateTokens ? collectTemplateTokenSpans(blockText) : [];
    const result = runLocalSpellcheck(blockText, {
      languages,
      customDictionary: customSet,
      ignoredSignatures: opts.ignoredSignatures,
    });

    for (const issue of result.issues) {
      if (tokenSpans.length > 0 && overlapsAnySpan(issue.start, issue.end, tokenSpans)) {
        continue;
      }

      const pmFrom = mapTextOffsetToPmPos(segments, issue.start, false);
      const pmTo = mapTextOffsetToPmPos(segments, issue.end, true);
      if (pmFrom === null || pmTo === null || pmFrom >= pmTo || pmTo > doc.content.size) {
        continue;
      }

      // Check session-ignored signature using PM position as well as block signature
      const pmSig = `${issue.ruleId}::${issue.original.toLowerCase()}::pm${pmFrom}`;
      if (opts.ignoredSignatures.has(pmSig) || opts.ignoredSignatures.has(getIssueSignature(issue))) {
        continue;
      }

      seq += 1;
      const inlineIssue: InlineSpellIssue = {
        ...issue,
        id: `isp-${seq}-${pmFrom}-${pmTo}`,
        pmFrom,
        pmTo,
      };
      issues.push(inlineIssue);

      decorations.push(
        Decoration.inline(pmFrom, pmTo, {
          class: severityToClassName(issue.severity),
          'data-spell-issue-id': inlineIssue.id,
        })
      );
    }

    return false;
  });

  return {
    decorations: DecorationSet.create(doc, decorations),
    issues,
  };
}

export function createInlineSpellcheckExtension(
  optionsRef: MutableRefObject<InlineSpellOptions>
) {
  return Extension.create({
    name: 'tmInlineSpellcheck',
    addProseMirrorPlugins() {
      return [
        new Plugin<InlineSpellPluginState>({
          key: INLINE_SPELL_PLUGIN_KEY,
          state: {
            init: (_config, state) => {
              const next = computeInlineSpellState(state.doc, optionsRef.current);
              queueMicrotask(() => optionsRef.current.onIssuesChange?.(next.issues));
              return next;
            },
            apply: (tr, prev, _oldState, newState) => {
              const forceRecheck = Boolean(tr.getMeta(INLINE_SPELL_RECHECK_META));
              if (!tr.docChanged && !forceRecheck) {
                return prev;
              }
              const next = computeInlineSpellState(newState.doc, optionsRef.current);
              queueMicrotask(() => optionsRef.current.onIssuesChange?.(next.issues));
              return next;
            },
          },
          props: {
            decorations: (state) => {
              return INLINE_SPELL_PLUGIN_KEY.getState(state)?.decorations ?? DecorationSet.empty;
            },
          },
        }),
      ];
    },
  });
}

export function triggerInlineSpellRecheck(editor: Editor | null): void {
  if (!editor || editor.isDestroyed) return;
  const tr = editor.state.tr.setMeta(INLINE_SPELL_RECHECK_META, true);
  editor.view.dispatch(tr);
}

export function getInlineSpellIssues(editor: Editor | null): InlineSpellIssue[] {
  if (!editor || editor.isDestroyed) return [];
  return INLINE_SPELL_PLUGIN_KEY.getState(editor.state)?.issues ?? [];
}

export function getInlineIssueIgnoreKey(issue: InlineSpellIssue): string {
  return `${issue.ruleId}::${issue.original.toLowerCase()}::pm${issue.pmFrom}`;
}

export function applyInlineSpellFix(
  editor: Editor | null,
  issue: InlineSpellIssue,
  replacement: string
): boolean {
  if (!editor || editor.isDestroyed) return false;
  const { doc } = editor.state;
  if (issue.pmFrom < 0 || issue.pmTo > doc.content.size || issue.pmFrom >= issue.pmTo) {
    return false;
  }
  const currentText = doc.textBetween(issue.pmFrom, issue.pmTo, '');
  if (currentText !== issue.original) {
    triggerInlineSpellRecheck(editor);
    return false;
  }
  const tr = editor.state.tr.insertText(replacement, issue.pmFrom, issue.pmTo);
  editor.view.dispatch(tr);
  editor.commands.focus();
  return true;
}

export function applyAllInlineSpellFixes(
  editor: Editor | null,
  issues: InlineSpellIssue[]
): number {
  if (!editor || editor.isDestroyed || issues.length === 0) return 0;
  const fixable = [...issues]
    .filter((item) => item.suggestions.length > 0)
    .sort((a, b) => b.pmFrom - a.pmFrom);

  let tr = editor.state.tr;
  let lastFrom = Number.POSITIVE_INFINITY;
  let fixedCount = 0;

  for (const issue of fixable) {
    if (issue.pmTo > lastFrom) continue;
    if (issue.pmFrom < 0 || issue.pmTo > tr.doc.content.size) continue;
    const currentText = tr.doc.textBetween(issue.pmFrom, issue.pmTo, '');
    if (currentText !== issue.original) continue;
    tr = tr.insertText(issue.suggestions[0], issue.pmFrom, issue.pmTo);
    lastFrom = issue.pmFrom;
    fixedCount += 1;
  }

  if (fixedCount > 0) {
    editor.view.dispatch(tr);
    editor.commands.focus();
  }
  return fixedCount;
}
