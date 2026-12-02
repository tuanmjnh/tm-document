import type { Block, DocModel, Inline } from '@/shared/docmodel/schema';
import { applyAllSpellFixes, runLocalSpellcheck } from './registry';

function getInlineArray(container: unknown): Inline[] {
  if (Array.isArray(container)) return container as Inline[];
  if (container && typeof container === 'object') {
    const obj = container as { content?: unknown; runs?: unknown };
    if (Array.isArray(obj.content)) return obj.content as Inline[];
    if (Array.isArray(obj.runs)) return obj.runs as Inline[];
  }
  return [];
}

function extractTextFromInlines(inlines: Inline[]): string {
  if (!Array.isArray(inlines)) return '';
  return inlines
    .map((node) => {
      if (!node || typeof node !== 'object') return '';
      if (node.type === 'break') return '\n';
      if (node.type === 'link' && Array.isArray(node.content)) {
        return extractTextFromInlines(node.content);
      }
      return typeof (node as { text?: unknown }).text === 'string'
        ? (node as { text: string }).text
        : '';
    })
    .join('');
}

function replaceFirstInInlines(
  inlines: Inline[],
  original: string,
  replacement: string
): { inlines: Inline[]; changed: boolean } {
  if (!Array.isArray(inlines) || inlines.length === 0) {
    return { inlines: inlines || [], changed: false };
  }

  // Fast path: match inside a single text node (or nested link) to preserve marks
  for (let i = 0; i < inlines.length; i += 1) {
    const node = inlines[i];
    if (!node || typeof node !== 'object') continue;

    if (node.type === 'link' && Array.isArray(node.content)) {
      const nested = replaceFirstInInlines(node.content, original, replacement);
      if (nested.changed) {
        const next = inlines.map((n, idx) =>
          idx === i ? { ...node, content: nested.inlines } : n
        );
        return { inlines: next, changed: true };
      }
      continue;
    }

    const nodeText =
      typeof (node as { text?: unknown }).text === 'string'
        ? (node as { text: string }).text
        : '';
    const idx = nodeText.indexOf(original);
    if (idx !== -1) {
      const next = inlines.map((n, nIdx) =>
        nIdx === i
          ? {
              ...n,
              text: nodeText.slice(0, idx) + replacement + nodeText.slice(idx + original.length),
            }
          : n
      );
      return { inlines: next, changed: true };
    }
  }

  // Cross-node fallback: phrase spans across adjacent text nodes
  const joined = inlines
    .map((n) =>
      n && typeof n === 'object' && typeof (n as { text?: unknown }).text === 'string'
        ? (n as { text: string }).text
        : ''
    )
    .join('');
  const crossIdx = joined.indexOf(original);
  if (crossIdx === -1) return { inlines, changed: false };

  const targetEnd = crossIdx + original.length;
  const nextInlines: Inline[] = [];
  let cursor = 0;
  let inserted = false;

  for (const node of inlines) {
    if (!node || typeof node !== 'object' || node.type !== 'text') {
      nextInlines.push(node);
      continue;
    }
    const nodeText = typeof node.text === 'string' ? node.text : '';
    const nodeStart = cursor;
    const nodeEnd = cursor + nodeText.length;
    cursor = nodeEnd;

    if (nodeEnd <= crossIdx || nodeStart >= targetEnd) {
      nextInlines.push(node);
      continue;
    }

    const prefix = nodeStart < crossIdx ? nodeText.slice(0, crossIdx - nodeStart) : '';
    const suffix = nodeEnd > targetEnd ? nodeText.slice(targetEnd - nodeStart) : '';
    const middle = !inserted ? replacement : '';
    inserted = true;
    const mergedText = prefix + middle + suffix;
    if (mergedText.length > 0) {
      nextInlines.push({ ...node, text: mergedText });
    }
  }

  return {
    inlines: nextInlines.length > 0 ? nextInlines : [{ type: 'text', text: '' }],
    changed: true,
  };
}

/**
 * Extracts editable body text (plus VN official trích yếu) from DocModel for visual spellchecking.
 */
export function extractSpellcheckTextFromDocModel(model: DocModel | null | undefined): string {
  if (!model) return '';
  const chunks: string[] = [];

  const trichYeu = model.meta?.vn?.trichYeu;
  if (typeof trichYeu === 'string' && trichYeu.trim()) {
    chunks.push(trichYeu.trim());
  }

  const body = Array.isArray(model.body) ? model.body : [];
  for (const block of body) {
    if (!block) continue;
    if (block.type === 'paragraph' || block.type === 'heading') {
      const line = extractTextFromInlines(getInlineArray(block));
      if (line.trim()) chunks.push(line);
    } else if (block.type === 'list') {
      for (const item of block.items || []) {
        const line = extractTextFromInlines(getInlineArray(item));
        if (line.trim()) chunks.push(line);
      }
    } else if (block.type === 'table') {
      for (const row of block.rows || []) {
        const line = (row.cells || [])
          .map((c) => extractTextFromInlines(getInlineArray(c)))
          .join(' | ');
        if (line.trim()) chunks.push(line);
      }
    }
  }
  return chunks.join('\n\n');
}

/**
 * Applies a single text replacement cleanly inside a DocModel (meta.vn.trichYeu or body blocks)
 * while preserving inline formatting and Decree 30/2020 structure.
 */
export function applySpellReplacementToDocModel(
  model: DocModel,
  original: string,
  replacement: string
): { model: DocModel; changed: boolean } {
  if (!model || !original || original === replacement) return { model, changed: false };

  const cloned: DocModel = structuredClone(model);

  const trichYeu = cloned.meta?.vn?.trichYeu;
  if (typeof trichYeu === 'string' && trichYeu.includes(original)) {
    const idx = trichYeu.indexOf(original);
    if (cloned.meta?.vn) {
      cloned.meta.vn.trichYeu =
        trichYeu.slice(0, idx) + replacement + trichYeu.slice(idx + original.length);
      return { model: cloned, changed: true };
    }
  }

  const body = Array.isArray(cloned.body) ? cloned.body : [];
  for (let bIdx = 0; bIdx < body.length; bIdx += 1) {
    const block: Block = body[bIdx];
    if (!block) continue;
    if (block.type === 'paragraph' || block.type === 'heading') {
      const res = replaceFirstInInlines(getInlineArray(block), original, replacement);
      if (res.changed) {
        block.content = res.inlines;
        return { model: cloned, changed: true };
      }
    } else if (block.type === 'list') {
      const items = Array.isArray(block.items) ? block.items : [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        const res = replaceFirstInInlines(getInlineArray(item), original, replacement);
        if (res.changed) {
          if (Array.isArray(item)) {
            (items as unknown[])[i] = res.inlines;
          } else if (item && typeof item === 'object') {
            item.content = res.inlines;
          }
          return { model: cloned, changed: true };
        }
      }
    } else if (block.type === 'table') {
      for (const row of block.rows || []) {
        for (const cell of row.cells || []) {
          const res = replaceFirstInInlines(getInlineArray(cell), original, replacement);
          if (res.changed) {
            cell.content = res.inlines;
            return { model: cloned, changed: true };
          }
        }
      }
    }
  }

  return { model, changed: false };
}

function fixInlinesOffsetSafe(
  inlines: Inline[],
  customDictionary?: string[]
): { inlines: Inline[]; fixedCount: number } {
  let fixedCount = 0;
  const next = inlines.map((node) => {
    if (!node || typeof node !== 'object') return node;
    if (node.type === 'link' && Array.isArray(node.content)) {
      const nested = fixInlinesOffsetSafe(node.content, customDictionary);
      fixedCount += nested.fixedCount;
      return { ...node, content: nested.inlines };
    }
    if (node.type === 'text' && typeof node.text === 'string' && node.text.trim()) {
      const res = runLocalSpellcheck(node.text, {
        languages: 'auto',
        customDictionary,
      });
      if (res.issues.length > 0) {
        const fixedText = applyAllSpellFixes(node.text, res.issues);
        if (fixedText !== node.text) {
          fixedCount += res.issues.length;
          return { ...node, text: fixedText };
        }
      }
    }
    return node;
  });
  return { inlines: next, fixedCount };
}

/**
 * Runs full local spellcheck + spacing/punctuation/capitalization auto-fix across
 * all paragraphs, headings, lists, and table cells in a DocModel using exact offsets.
 */
export function autoFixDocModelSpelling(
  model: DocModel,
  customDictionary?: string[]
): { model: DocModel; fixedCount: number } {
  if (!model) return { model, fixedCount: 0 };
  const cloned: DocModel = structuredClone(model);
  let fixedCount = 0;

  if (typeof cloned.meta?.vn?.trichYeu === 'string' && cloned.meta.vn.trichYeu.trim()) {
    const res = runLocalSpellcheck(cloned.meta.vn.trichYeu, {
      languages: 'auto',
      customDictionary,
    });
    if (res.issues.length > 0) {
      const fixed = applyAllSpellFixes(cloned.meta.vn.trichYeu, res.issues);
      if (fixed !== cloned.meta.vn.trichYeu) {
        cloned.meta.vn.trichYeu = fixed;
        fixedCount += res.issues.length;
      }
    }
  }

  for (const block of cloned.body || []) {
    if (!block) continue;
    if (block.type === 'paragraph' || block.type === 'heading') {
      const r = fixInlinesOffsetSafe(getInlineArray(block), customDictionary);
      block.content = r.inlines;
      fixedCount += r.fixedCount;
    } else if (block.type === 'list') {
      for (const item of block.items || []) {
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          const r = fixInlinesOffsetSafe(getInlineArray(item), customDictionary);
          item.content = r.inlines;
          fixedCount += r.fixedCount;
        }
      }
    } else if (block.type === 'table') {
      for (const row of block.rows || []) {
        for (const cell of row.cells || []) {
          const r = fixInlinesOffsetSafe(getInlineArray(cell), customDictionary);
          cell.content = r.inlines;
          fixedCount += r.fixedCount;
        }
      }
    }
  }

  return { model: fixedCount > 0 ? cloned : model, fixedCount };
}
