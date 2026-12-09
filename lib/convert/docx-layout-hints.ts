import JSZip from 'jszip';

export interface DocxRowHint {
  /** True when OOXML `<w:trPr>` explicitly declares `<w:cantSplit/>` (Word keeps row intact on one page). */
  cantSplit: boolean;
  /** True when OOXML `<w:trPr>` declares `<w:tblHeader/>` (header row repeats on continuation pages). */
  isHeader: boolean;
}

export interface DocxTableHint {
  hasHeaderRepeat: boolean;
  hasFixedLayout: boolean;
  borderColor: string;
  borderless: boolean;
  rows: DocxRowHint[];
}

export interface DocxLayoutHints {
  pageWidthPt?: number;
  pageHeightPt?: number;
  marginsPt?: {
    top: number;
    right: number;
    bottom: number;
    left: number;
  };
  tables: DocxTableHint[];
}

export interface PaginationRowRange {
  topPx: number;
  bottomPx: number;
  /** Whether Word forbids splitting this row across pages (`<w:cantSplit/>`). */
  cantSplit: boolean;
  /** Whether this row is a table header row (`<w:tblHeader/>` or `<thead>`). */
  isHeader: boolean;
  /** Height (in canvas px) of the repeating header row of the owning table, if any. */
  tableHeaderH: number;
}

export interface PaginationBreakInput {
  curY: number;
  canvasHeight: number;
  maxSlicePx: number;
  repeatHdrH: number;
  scale: number;
  rowBreaksPx: number[];
  lineBreaksPx: number[];
  rowRanges: PaginationRowRange[];
}

/**
 * Extracts balanced XML element blocks matching `<tagName ...>...</tagName>` in document order,
 * supporting nested elements of the same tag name.
 */
function extractBalancedElements(xml: string, tagName: string): string[] {
  const results: string[] = [];
  const openRe = new RegExp(`<${tagName}(?:\\s[^>]*)?>`, 'g');
  const closeToken = `</${tagName}>`;

  let cursor = 0;
  while (cursor < xml.length) {
    openRe.lastIndex = cursor;
    const startMatch = openRe.exec(xml);
    if (!startMatch) break;

    const startIdx = startMatch.index;
    const firstTag = startMatch[0];
    if (firstTag.endsWith('/>')) {
      results.push(firstTag);
      cursor = startIdx + firstTag.length;
      continue;
    }

    let depth = 1;
    let scanPos = startIdx + firstTag.length;

    while (depth > 0 && scanPos < xml.length) {
      openRe.lastIndex = scanPos;
      const nextOpen = openRe.exec(xml);
      const nextCloseIdx = xml.indexOf(closeToken, scanPos);
      if (nextCloseIdx === -1) {
        scanPos = xml.length;
        break;
      }

      if (nextOpen && nextOpen.index < nextCloseIdx) {
        if (!nextOpen[0].endsWith('/>')) {
          depth++;
        }
        scanPos = nextOpen.index + nextOpen[0].length;
      } else {
        depth--;
        scanPos = nextCloseIdx + closeToken.length;
      }
    }

    results.push(xml.slice(startIdx, scanPos));
    cursor = scanPos;
  }

  return results;
}

/**
 * Extracts direct child `<w:tr>` elements inside a `<w:tbl>` (ignoring rows inside nested tables).
 */
function extractDirectTableRows(tblXml: string): string[] {
  const openTbl = tblXml.indexOf('>');
  if (openTbl === -1) return [];
  const inner = tblXml.slice(openTbl + 1, tblXml.lastIndexOf('</w:tbl>'));

  const rows: string[] = [];
  const tokenRe = /<(\/?)w:(tbl|tr)(?:\s[^>]*)?>/g;
  let tblDepth = 0;
  let trDepth = 0;
  let trStart = -1;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(inner)) !== null) {
    const isClose = m[1] === '/';
    const tag = m[2];
    const selfClosing = !isClose && m[0].endsWith('/>');

    if (tag === 'tbl') {
      if (!selfClosing) {
        tblDepth += isClose ? -1 : 1;
      }
      continue;
    }

    if (tag === 'tr' && tblDepth === 0) {
      if (!isClose) {
        if (selfClosing) {
          if (trDepth === 0) rows.push(m[0]);
        } else {
          if (trDepth === 0) trStart = m.index;
          trDepth++;
        }
      } else {
        trDepth = Math.max(0, trDepth - 1);
        if (trDepth === 0 && trStart >= 0) {
          rows.push(inner.slice(trStart, m.index + m[0].length));
          trStart = -1;
        }
      }
    }
  }

  return rows;
}

function parseDxaAttrPt(tag: string, attrName: string): number | undefined {
  const m = tag.match(new RegExp(`\\b${attrName}="(-?\\d+)"`, 'i'));
  if (!m) return undefined;
  const val = Number(m[1]);
  if (!Number.isFinite(val) || val < 0) return undefined;
  return val / 20;
}

/**
 * Parses a raw `.docx` buffer's `word/document.xml` to extract exact Word page setup
 * (`w:pgSz`, `w:pgMar`) and per-table / per-row pagination hints (`w:cantSplit`,
 * `w:tblHeader`, `w:tblLayout`, `w:tblBorders`) in DOM document order.
 */
export async function extractDocxLayoutHints(buffer: ArrayBuffer): Promise<DocxLayoutHints> {
  try {
    const zip = await JSZip.loadAsync(buffer);
    const xml = await zip.file('word/document.xml')?.async('string');
    if (!xml) return { tables: [] };

    // Extract section page size & margins from the primary/final sectPr
    let pageWidthPt: number | undefined;
    let pageHeightPt: number | undefined;
    let marginsPt: DocxLayoutHints['marginsPt'];

    const pgSzMatches = xml.match(/<w:pgSz\b[^>]*>/g);
    if (pgSzMatches && pgSzMatches.length > 0) {
      const lastPgSz = pgSzMatches[pgSzMatches.length - 1];
      pageWidthPt = parseDxaAttrPt(lastPgSz, 'w:w');
      pageHeightPt = parseDxaAttrPt(lastPgSz, 'w:h');
    }

    const pgMarMatches = xml.match(/<w:pgMar\b[^>]*>/g);
    if (pgMarMatches && pgMarMatches.length > 0) {
      const lastPgMar = pgMarMatches[pgMarMatches.length - 1];
      const top = parseDxaAttrPt(lastPgMar, 'w:top');
      const right = parseDxaAttrPt(lastPgMar, 'w:right');
      const bottom = parseDxaAttrPt(lastPgMar, 'w:bottom');
      const left = parseDxaAttrPt(lastPgMar, 'w:left');
      if (top !== undefined && bottom !== undefined && left !== undefined && right !== undefined) {
        marginsPt = { top, right, bottom, left };
      }
    }

    // Collect every <w:tbl> in document order (pre-order, matching querySelectorAll('table'))
    const tables: DocxTableHint[] = [];
    const visitTables = (xmlFragment: string) => {
      const topTables = extractBalancedElements(xmlFragment, 'w:tbl');
      for (const tblXml of topTables) {
        const tblPrMatch = tblXml.match(/<w:tblPr\b[^>]*>([\s\S]*?)<\/w:tblPr>/);
        const tblPr = tblPrMatch ? tblPrMatch[1] : '';

        const directRows = extractDirectTableRows(tblXml);
        const rowHints: DocxRowHint[] = directRows.map((trXml) => {
          const trPrMatch = trXml.match(/<w:trPr\b[^>]*>([\s\S]*?)<\/w:trPr>/);
          const trPr = trPrMatch ? trPrMatch[1] : '';
          const cantSplitMatch = trPr.match(/<w:cantSplit\b([^>]*)\/?>/);
          const cantSplit =
            Boolean(cantSplitMatch) &&
            !/w:val="(?:0|false|off)"/i.test(cantSplitMatch?.[1] || '');
          const tblHeaderMatch = trPr.match(/<w:tblHeader\b([^>]*)\/?>/);
          const isHeader =
            Boolean(tblHeaderMatch) &&
            !/w:val="(?:0|false|off)"/i.test(tblHeaderMatch?.[1] || '');
          return { cantSplit, isHeader };
        });

        const hasHeaderRepeat = rowHints.length > 0 && rowHints[0].isHeader;
        const hasFixedLayout = /<w:tblLayout\b[^>]*w:type="fixed"/i.test(tblPr);

        const bordersMatch = tblPr.match(/<w:tblBorders\b[^>]*>([\s\S]*?)<\/w:tblBorders>/);
        const bordersXml = bordersMatch ? bordersMatch[1] : '';
        const sideVals = Array.from(bordersXml.matchAll(/w:val="([^"]+)"/gi)).map((m) =>
          m[1].toLowerCase()
        );
        const borderless =
          sideVals.length > 0 && sideVals.every((v) => v === 'none' || v === 'nil');

        const colorMatch = bordersXml.match(/w:color="([0-9A-Fa-f]{6})"/);
        const borderColor = colorMatch ? `#${colorMatch[1]}` : '#8C9BA5';

        tables.push({
          hasHeaderRepeat,
          hasFixedLayout,
          borderColor,
          borderless,
          rows: rowHints,
        });

        // Recursively visit any nested tables inside this table's cells
        for (const trXml of directRows) {
          if (trXml.includes('<w:tbl')) {
            visitTables(trXml);
          }
        }
      }
    };

    visitTables(xml);

    return {
      pageWidthPt,
      pageHeightPt,
      marginsPt,
      tables,
    };
  } catch {
    return { tables: [] };
  }
}

/**
 * Pure Microsoft Word-faithful page break solver for tall canvas slicing.
 *
 * Returns the chosen `endY` in canvas pixels, or `-1` when the caller should fall back
 * to pixel-level whitespace scanning.
 */
export function chooseNextPageBreakY(input: PaginationBreakInput): number {
  const { curY, canvasHeight, maxSlicePx, repeatHdrH, scale, rowBreaksPx, lineBreaksPx, rowRanges } =
    input;
  const availBodyPx = Math.max(80, maxSlicePx - repeatHdrH);
  const idealEndY = Math.min(canvasHeight, curY + availBodyPx);

  if (idealEndY >= canvasHeight - 4) {
    return canvasHeight;
  }

  // 1. Check whether idealEndY cuts through a table row
  const straddlingIdx = rowRanges.findIndex((r) => r.topPx < idealEndY && r.bottomPx > idealEndY);

  if (straddlingIdx >= 0) {
    const straddlingRow = rowRanges[straddlingIdx];
    const rowHeight = straddlingRow.bottomPx - straddlingRow.topPx;
    const freshPageBudget = Math.max(80, maxSlicePx - straddlingRow.tableHeaderH);

    // 1a. Unbreakable row (`<w:cantSplit/>`): keep intact on next page whenever it fits on a fresh page
    if (straddlingRow.cantSplit && rowHeight <= freshPageBudget && straddlingRow.topPx > curY + 12) {
      let cutY = straddlingRow.topPx;
      // Avoid stranding a table header row alone at the bottom of the page
      if (straddlingIdx > 0) {
        const prevRow = rowRanges[straddlingIdx - 1];
        if (
          prevRow.isHeader &&
          Math.abs(prevRow.bottomPx - straddlingRow.topPx) <= Math.ceil(6 * scale) &&
          prevRow.topPx > curY + 12
        ) {
          cutY = prevRow.topPx;
        }
      }
      return cutY;
    }

    // 1b. Splittable row (`cantSplit === false`) OR oversized row taller than 1 full page:
    // Avoid leaving a tiny <3-line sliver at the very bottom of a page when starting a new row
    const sliverMinPx = Math.min(Math.round(52 * scale), Math.floor(availBodyPx * 0.1));
    if (
      straddlingRow.topPx > curY + Math.floor(availBodyPx * 0.25) &&
      idealEndY - straddlingRow.topPx < sliverMinPx
    ) {
      return straddlingRow.topPx;
    }

    // Pick the lowest clean visual line break inside this splittable row
    const minLineInsideRow = Math.max(curY + 20, straddlingRow.topPx + Math.round(12 * scale));
    let bestLineInRow = -1;
    for (const lp of lineBreaksPx) {
      if (lp >= minLineInsideRow && lp <= idealEndY) {
        bestLineInRow = lp;
      }
    }
    if (bestLineInRow > curY + 20) {
      return bestLineInRow;
    }

    // If no visual line fits yet inside this row (e.g. a tall image/unbreakable block at top of row)
    if (straddlingRow.topPx > curY + 20) {
      return straddlingRow.topPx;
    }
  }

  // 2. General block / row / line break outside a straddling row (or fallback)
  const minAcceptRowY = curY + Math.floor(availBodyPx * 0.25);
  const minAcceptLineY = curY + Math.floor(availBodyPx * 0.45);

  let bestRowBreak = -1;
  for (const bp of rowBreaksPx) {
    if (bp >= minAcceptRowY && bp <= idealEndY) {
      bestRowBreak = bp;
    }
  }

  let bestLineBreak = -1;
  for (const lp of lineBreaksPx) {
    if (lp >= minAcceptLineY && lp <= idealEndY) {
      bestLineBreak = lp;
    }
  }

  if (bestRowBreak > curY + 20 && bestRowBreak >= idealEndY - availBodyPx * 0.18) {
    return bestRowBreak;
  }
  if (bestLineBreak > bestRowBreak && bestLineBreak > curY + 20) {
    return bestLineBreak;
  }
  if (bestRowBreak > curY + 20) {
    return bestRowBreak;
  }

  return -1;
}
