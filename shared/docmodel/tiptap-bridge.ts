import type { Align, Block, Inline, Mark, TableCell, TableRow } from '@/shared/docmodel/schema';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlinesToHtml(inlines: Inline[]): string {
  return inlines
    .map((node) => {
      if (node.type === 'break') return '<br />';
      if (node.type === 'link') {
        const href = escapeHtml(node.href || '#');
        return `<a href="${href}" rel="noopener noreferrer" target="_blank">${inlinesToHtml(node.content)}</a>`;
      }
      let out = escapeHtml(node.text);
      const marks = node.marks || [];
      if (marks.includes('bold')) out = `<strong>${out}</strong>`;
      if (marks.includes('italic')) out = `<em>${out}</em>`;
      if (marks.includes('underline')) out = `<u>${out}</u>`;
      if (marks.includes('strike')) out = `<s>${out}</s>`;
      if (marks.includes('sup')) out = `<sup>${out}</sup>`;
      if (marks.includes('sub')) out = `<sub>${out}</sub>`;
      return out;
    })
    .join('');
}

function alignAttr(align?: Align): string {
  if (!align || align === 'left') return '';
  return ` style="text-align: ${align}"`;
}

export interface SplitDocBodyForTiptap {
  html: string;
  preservedBlocks: Block[];
}

/**
 * Splits DocModel body into editable Tiptap HTML (headings, paragraphs, lists, tables)
 * and preserved specialized Decree 30/2020 blocks (signature, recipients, pageBreak, image).
 */
export function docBodyBlocksToTiptapHtml(blocks: Block[]): SplitDocBodyForTiptap {
  const htmlParts: string[] = [];
  const preservedBlocks: Block[] = [];

  for (const blk of blocks) {
    if (blk.type === 'signature' || blk.type === 'recipients' || blk.type === 'image' || blk.type === 'pageBreak') {
      preservedBlocks.push(blk);
      continue;
    }

    if (blk.type === 'heading') {
      const level = Math.min(3, Math.max(1, blk.level));
      htmlParts.push(`<h${level}>${inlinesToHtml(blk.content) || '&nbsp;'}</h${level}>`);
    } else if (blk.type === 'paragraph') {
      const attr = alignAttr(blk.style?.align);
      htmlParts.push(`<p${attr}>${inlinesToHtml(blk.content)}</p>`);
    } else if (blk.type === 'list') {
      const tag = blk.ordered ? 'ol' : 'ul';
      const itemsHtml = blk.items
        .map((it) => `<li><p>${inlinesToHtml(it.content)}</p></li>`)
        .join('');
      htmlParts.push(`<${tag}>${itemsHtml}</${tag}>`);
    } else if (blk.type === 'table') {
      const rowsHtml = blk.rows
        .map((row) => {
          const cellsHtml = row.cells
            .map((cell) => {
              const cellTag = cell.header ? 'th' : 'td';
              const colSpanAttr = cell.colSpan && cell.colSpan > 1 ? ` colspan="${cell.colSpan}"` : '';
              return `<${cellTag}${colSpanAttr}><p${alignAttr(cell.align)}>${inlinesToHtml(cell.content)}</p></${cellTag}>`;
            })
            .join('');
          return `<tr>${cellsHtml}</tr>`;
        })
        .join('');
      htmlParts.push(`<table><tbody>${rowsHtml}</tbody></table>`);
    } else if (blk.type === 'raw') {
      if (blk.format === 'html') {
        htmlParts.push(blk.value);
      } else {
        htmlParts.push(`<p>${escapeHtml(blk.value)}</p>`);
      }
    }
  }

  return {
    html: htmlParts.join('') || '<p></p>',
    preservedBlocks,
  };
}

function extractAlignFromElement(el: Element): Align | undefined {
  const styleAttr = el.getAttribute('style') || '';
  const match = styleAttr.match(/text-align\s*:\s*(left|center|right|justify)/i);
  if (match) return match[1].toLowerCase() as Align;
  const alignAttrVal = el.getAttribute('align')?.toLowerCase();
  if (alignAttrVal === 'left' || alignAttrVal === 'center' || alignAttrVal === 'right' || alignAttrVal === 'justify') {
    return alignAttrVal;
  }
  return undefined;
}

function domNodeToInlines(node: Node, inheritedMarks: Mark[] = []): Inline[] {
  if (node.nodeType === 3) {
    // Text node
    const text = node.textContent || '';
    if (!text) return [];
    const uniqueMarks = Array.from(new Set(inheritedMarks));
    return [
      uniqueMarks.length > 0
        ? { type: 'text', text, marks: uniqueMarks }
        : { type: 'text', text },
    ];
  }

  if (node.nodeType !== 1) return [];
  const el = node as Element;
  const tag = el.tagName.toLowerCase();

  if (tag === 'br') {
    return [{ type: 'break' }];
  }

  if (tag === 'a') {
    const href = el.getAttribute('href') || '';
    const children: Inline[] = [];
    el.childNodes.forEach((child) => {
      children.push(...domNodeToInlines(child, inheritedMarks));
    });
    if (!href) return children;
    return [{ type: 'link', href, content: children.length > 0 ? children : [{ type: 'text', text: href }] }];
  }

  const nextMarks = [...inheritedMarks];
  if (tag === 'strong' || tag === 'b') nextMarks.push('bold');
  else if (tag === 'em' || tag === 'i') nextMarks.push('italic');
  else if (tag === 'u') nextMarks.push('underline');
  else if (tag === 's' || tag === 'del' || tag === 'strike') nextMarks.push('strike');
  else if (tag === 'sup') nextMarks.push('sup');
  else if (tag === 'sub') nextMarks.push('sub');

  const out: Inline[] = [];
  el.childNodes.forEach((child) => {
    out.push(...domNodeToInlines(child, nextMarks));
  });
  return out;
}

function normalizeInlines(inlines: Inline[]): Inline[] {
  const cleaned = inlines.filter((n) => n.type !== 'text' || n.text.length > 0);
  return cleaned.length > 0 ? cleaned : [{ type: 'text', text: '' }];
}

function parseElementToBlocks(container: Element): Block[] {
  const blocks: Block[] = [];

  container.childNodes.forEach((child) => {
    if (child.nodeType === 3) {
      const txt = (child.textContent || '').trim();
      if (txt) {
        blocks.push({
          type: 'paragraph',
          content: [{ type: 'text', text: txt }],
          style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
        });
      }
      return;
    }
    if (child.nodeType !== 1) return;
    const el = child as Element;
    const tag = el.tagName.toLowerCase();

    if (/^h[1-6]$/.test(tag)) {
      const level = parseInt(tag.slice(1), 10) as 1 | 2 | 3 | 4 | 5 | 6;
      const inlines = normalizeInlines(domNodeToInlines(el, ['bold']));
      blocks.push({ type: 'heading', level, content: inlines });
      return;
    }

    if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
      const align = extractAlignFromElement(el) || 'justify';
      const baseMarks: Mark[] = tag === 'blockquote' ? ['italic'] : [];
      const inlines = normalizeInlines(domNodeToInlines(el, baseMarks));
      blocks.push({
        type: 'paragraph',
        content: inlines,
        style: {
          align,
          firstLineIndentMm: align === 'center' || align === 'right' ? 0 : 10,
          lineSpacing: 1.3,
        },
      });
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items: Array<{ content: Inline[] }> = [];
      el.querySelectorAll(':scope > li').forEach((li) => {
        const inlines = normalizeInlines(domNodeToInlines(li));
        items.push({ content: inlines });
      });
      if (items.length > 0) {
        blocks.push({
          type: 'list',
          ordered: tag === 'ol',
          numbering: tag === 'ol' ? 'decimal' : 'dash',
          items,
        });
      }
      return;
    }

    if (tag === 'table') {
      const rows: TableRow[] = [];
      el.querySelectorAll('tr').forEach((tr) => {
        const cells: TableCell[] = [];
        tr.querySelectorAll(':scope > th, :scope > td').forEach((cellEl) => {
          const isHeader = cellEl.tagName.toLowerCase() === 'th';
          const colSpanRaw = parseInt(cellEl.getAttribute('colspan') || '1', 10);
          const firstP = cellEl.querySelector('p');
          const align =
            extractAlignFromElement(cellEl) ||
            (firstP ? extractAlignFromElement(firstP) : undefined);
          const inlines = normalizeInlines(
            domNodeToInlines(cellEl, isHeader ? ['bold'] : [])
          );
          cells.push({
            content: inlines,
            header: isHeader || undefined,
            align,
            colSpan: Number.isFinite(colSpanRaw) && colSpanRaw > 1 ? colSpanRaw : undefined,
          });
        });
        if (cells.length > 0) {
          rows.push({ cells });
        }
      });
      if (rows.length > 0) {
        blocks.push({ type: 'table', rows, borders: 'all' });
      }
      return;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'pageBreak' });
    }
  });

  return blocks;
}

/**
 * Fallback regex HTML parser for Node/Bun test environments where DOMParser is absent.
 */
function fallbackHtmlToBlocks(html: string): Block[] {
  const blocks: Block[] = [];
  const tokenRegex = /<(h[1-6]|p|li)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(html)) !== null) {
    const tag = match[1].toLowerCase();
    const attrs = match[2] || '';
    const innerText = match[3]
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .trim();

    if (/^h[1-6]$/.test(tag)) {
      const level = parseInt(tag.slice(1), 10) as 1 | 2 | 3 | 4 | 5 | 6;
      blocks.push({
        type: 'heading',
        level,
        content: [{ type: 'text', text: innerText, marks: ['bold'] }],
      });
    } else {
      const alignMatch = attrs.match(/text-align\s*:\s*(left|center|right|justify)/i);
      const align = (alignMatch?.[1]?.toLowerCase() as Align | undefined) || 'justify';
      blocks.push({
        type: 'paragraph',
        content: [{ type: 'text', text: innerText }],
        style: {
          align,
          firstLineIndentMm: align === 'center' || align === 'right' ? 0 : 10,
          lineSpacing: 1.3,
        },
      });
    }
  }
  return blocks;
}

/**
 * Converts Tiptap HTML back into DocModel blocks and appends preserved specialized blocks
 * (signature, recipients) so Decree 30/2020 validation and DOCX/PDF rendering stay lossless.
 */
export function tiptapHtmlToDocBodyBlocks(
  html: string,
  preservedBlocks: Block[] = []
): Block[] {
  let contentBlocks: Block[];
  if (typeof window !== 'undefined' && typeof window.DOMParser === 'function') {
    const parser = new window.DOMParser();
    const doc = parser.parseFromString(html || '<p></p>', 'text/html');
    contentBlocks = parseElementToBlocks(doc.body);
  } else {
    contentBlocks = fallbackHtmlToBlocks(html || '');
  }

  if (contentBlocks.length === 0) {
    contentBlocks = [
      {
        type: 'paragraph',
        content: [{ type: 'text', text: '' }],
        style: { align: 'justify', firstLineIndentMm: 10, lineSpacing: 1.3 },
      },
    ];
  }

  return [...contentBlocks, ...preservedBlocks];
}

/**
 * Computes the next Vietnamese administrative article number ("Điều N.")
 * based on existing text inside the document.
 */
export function detectNextVnArticleNumber(plainText: string): number {
  const matches = plainText.matchAll(/(?:^|\n)\s*Điều\s+(\d+)\b/gi);
  let maxNum = 0;
  for (const m of matches) {
    const n = parseInt(m[1], 10);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return maxNum + 1;
}
