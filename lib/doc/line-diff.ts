export interface LineDiffItem {
  type: 'same' | 'add' | 'remove';
  text: string;
  oldLine?: number;
  newLine?: number;
}

export interface LineDiffSummary {
  items: LineDiffItem[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
  truncated: boolean;
}

const MAX_DIFF_LINES = 300;

/**
 * Lightweight deterministic LCS line-by-line diff for document version comparison.
 * Caps matrix size to stay fast (<10ms) and memory-safe in the browser.
 */
export function computeLineDiff(beforeText: string, afterText: string): LineDiffSummary {
  const rawA = beforeText.replace(/\r\n/g, '\n').split('\n');
  const rawB = afterText.replace(/\r\n/g, '\n').split('\n');
  const truncated = rawA.length > MAX_DIFF_LINES || rawB.length > MAX_DIFF_LINES;
  const a = rawA.slice(0, MAX_DIFF_LINES);
  const b = rawB.slice(0, MAX_DIFF_LINES);

  const m = a.length;
  const n = b.length;

  // DP table for LCS lengths (flat Uint16Array for minimal memory footprint)
  const stride = n + 1;
  const dp = new Uint16Array((m + 1) * stride);

  for (let i = m - 1; i >= 0; i--) {
    const row = i * stride;
    const nextRow = (i + 1) * stride;
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[row + j] = dp[nextRow + j + 1] + 1;
      } else {
        const down = dp[nextRow + j];
        const right = dp[row + j + 1];
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const items: LineDiffItem[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  while (i < m && j < n) {
    if (a[i] === b[j]) {
      items.push({ type: 'same', text: a[i], oldLine: i + 1, newLine: j + 1 });
      unchangedCount++;
      i++;
      j++;
    } else if (dp[(i + 1) * stride + j] >= dp[i * stride + (j + 1)]) {
      items.push({ type: 'remove', text: a[i], oldLine: i + 1 });
      removedCount++;
      i++;
    } else {
      items.push({ type: 'add', text: b[j], newLine: j + 1 });
      addedCount++;
      j++;
    }
  }

  while (i < m) {
    items.push({ type: 'remove', text: a[i], oldLine: i + 1 });
    removedCount++;
    i++;
  }
  while (j < n) {
    items.push({ type: 'add', text: b[j], newLine: j + 1 });
    addedCount++;
    j++;
  }

  return {
    items,
    addedCount,
    removedCount,
    unchangedCount,
    truncated,
  };
}
