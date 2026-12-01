import type { Block, DocModel, InlineRun } from '@/shared/docmodel/schema';

function replaceFirstInRuns(
  runs: InlineRun[],
  original: string,
  replacement: string
): { runs: InlineRun[]; changed: boolean } {
  if (!Array.isArray(runs) || runs.length === 0) return { runs: runs || [], changed: false };

  // Fast path: match inside a single run to preserve exact bold/italic/underline formatting
  for (let i = 0; i < runs.length; i += 1) {
    const runText = typeof runs[i]?.text === 'string' ? runs[i].text : '';
    const idx = runText.indexOf(original);
    if (idx !== -1) {
      const nextRuns = runs.map((r, rIdx) =>
        rIdx === i
          ? {
              ...r,
              text: runText.slice(0, idx) + replacement + runText.slice(idx + original.length),
            }
          : r
      );
      return { runs: nextRuns, changed: true };
    }
  }

  // Cross-run fallback: phrase spans across adjacent runs
  const joined = runs.map((r) => (typeof r?.text === 'string' ? r.text : '')).join('');
  const crossIdx = joined.indexOf(original);
  if (crossIdx === -1) return { runs, changed: false };

  const targetEnd = crossIdx + original.length;
  const nextRuns: InlineRun[] = [];
  let cursor = 0;
  let inserted = false;

  for (const run of runs) {
    const runText = typeof run?.text === 'string' ? run.text : '';
    const runStart = cursor;
    const runEnd = cursor + runText.length;
    cursor = runEnd;

    if (runEnd <= crossIdx || runStart >= targetEnd) {
      nextRuns.push(run);
      continue;
    }

    const prefix = runStart < crossIdx ? runText.slice(0, crossIdx - runStart) : '';
    const suffix = runEnd > targetEnd ? runText.slice(targetEnd - runStart) : '';
    const middle = !inserted ? replacement : '';
    inserted = true;
    const mergedText = prefix + middle + suffix;
    if (mergedText.length > 0) {
      nextRuns.push({ ...run, text: mergedText });
    }
  }

  return {
    runs: nextRuns.length > 0 ? nextRuns : [{ text: '' }],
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
      const line = (block.runs || []).map((r) => r?.text || '').join('');
      if (line.trim()) chunks.push(line);
    } else if (block.type === 'list') {
      for (const item of block.items || []) {
        const line = (item || []).map((r) => r?.text || '').join('');
        if (line.trim()) chunks.push(line);
      }
    } else if (block.type === 'table') {
      for (const row of block.rows || []) {
        const line = (row.cells || [])
          .map((c) => (c.runs || []).map((r) => r?.text || '').join(''))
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
      const res = replaceFirstInRuns(block.runs, original, replacement);
      if (res.changed) {
        block.runs = res.runs;
        return { model: cloned, changed: true };
      }
    } else if (block.type === 'list') {
      for (let i = 0; i < block.items.length; i += 1) {
        const res = replaceFirstInRuns(block.items[i], original, replacement);
        if (res.changed) {
          block.items[i] = res.runs;
          return { model: cloned, changed: true };
        }
      }
    } else if (block.type === 'table') {
      for (const row of block.rows) {
        for (const cell of row.cells) {
          const res = replaceFirstInRuns(cell.runs, original, replacement);
          if (res.changed) {
            cell.runs = res.runs;
            return { model: cloned, changed: true };
          }
        }
      }
    }
  }

  return { model, changed: false };
}
