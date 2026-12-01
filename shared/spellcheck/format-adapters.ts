import { parseFileToDocModel } from '@/shared/engine/parsers';
import { docModelToPlainText } from '@/shared/docmodel/schema';
import {
  buildDocxFromTextTemplate,
  buildXlsxFromSheets,
  inspectXlsxTemplate,
  sanitizeFileNamePart,
} from '@/shared/templates/template-engine';

export type SpellDocumentFormat =
  | 'txt'
  | 'md'
  | 'docx'
  | 'xlsx'
  | 'csv'
  | 'json'
  | 'html'
  | 'xml';

export interface LoadedSpellDocument {
  text: string;
  fileName: string;
  format: SpellDocumentFormat;
  badge: string;
  sheetName?: string;
}

export const SPELLCHECK_FILE_ACCEPT =
  '.docx,.xlsx,.csv,.json,.md,.markdown,.html,.htm,.xml,.txt';

export function detectSpellFileFormat(fileName: string): SpellDocumentFormat {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.docx')) return 'docx';
  if (lower.endsWith('.xlsx')) return 'xlsx';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  if (lower.endsWith('.xml')) return 'xml';
  if (lower.endsWith('.md') || lower.endsWith('.markdown')) return 'md';
  return 'txt';
}

function formatBadge(fmt: SpellDocumentFormat): string {
  switch (fmt) {
    case 'docx':
      return 'Word (.docx)';
    case 'xlsx':
      return 'Excel (.xlsx)';
    case 'csv':
      return 'CSV (.csv)';
    case 'json':
      return 'JSON (.json)';
    case 'html':
      return 'HTML (.html)';
    case 'xml':
      return 'XML (.xml)';
    case 'md':
      return 'Markdown (.md)';
    default:
      return 'Text (.txt)';
  }
}

function rowsToTsv(rows: string[][]): string {
  return rows.map((row) => row.map((cell) => String(cell ?? '')).join('\t')).join('\n');
}

function textToRows(raw: string): string[][] {
  const lines = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const firstNonEmpty = lines.find((l) => l.trim().length > 0) || '';
  const delim = firstNonEmpty.includes('\t') ? '\t' : firstNonEmpty.includes(';') ? ';' : ',';
  return lines
    .filter((l) => l.length > 0)
    .map((line) => line.split(delim).map((cell) => cell.trim()));
}

/**
 * Loads Word (.docx), Excel (.xlsx), CSV, JSON, HTML, XML, Markdown, or TXT
 * into editable text suitable for visual spellcheck & correction.
 */
export async function loadFileForSpellcheck(file: File): Promise<LoadedSpellDocument> {
  const format = detectSpellFileFormat(file.name);

  if (format === 'txt' || format === 'md' || format === 'csv' || format === 'xml') {
    const raw = await file.text();
    return {
      text: raw.slice(0, 100_000),
      fileName: file.name,
      format,
      badge: formatBadge(format),
    };
  }

  if (format === 'json') {
    const raw = await file.text();
    try {
      const pretty = JSON.stringify(JSON.parse(raw), null, 2);
      return {
        text: pretty.slice(0, 100_000),
        fileName: file.name,
        format: 'json',
        badge: formatBadge('json'),
      };
    } catch {
      return {
        text: raw.slice(0, 100_000),
        fileName: file.name,
        format: 'json',
        badge: formatBadge('json'),
      };
    }
  }

  if (format === 'xlsx') {
    const buffer = await file.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    const inspected = await inspectXlsxTemplate(bytes);
    const firstSheet = inspected.sheets[0];
    if (firstSheet && firstSheet.rows.length > 0) {
      return {
        text: rowsToTsv(firstSheet.rows).slice(0, 100_000),
        fileName: file.name,
        format: 'xlsx',
        badge: `Excel · ${firstSheet.name}`,
        sheetName: firstSheet.name,
      };
    }
    const model = await parseFileToDocModel(file);
    return {
      text: docModelToPlainText(model).slice(0, 100_000),
      fileName: file.name,
      format: 'xlsx',
      badge: formatBadge('xlsx'),
    };
  }

  // Word (.docx) & HTML (.html/.htm) parsed locally via DocModel engine
  const model = await parseFileToDocModel(file);
  const plain = docModelToPlainText(model);
  return {
    text: plain.slice(0, 100_000),
    fileName: file.name,
    format,
    badge: formatBadge(format),
  };
}

/**
 * Exports corrected text back out as Word (.docx), Excel (.xlsx), JSON, CSV, Markdown, or TXT.
 */
export async function exportSpellcheckedFile(
  text: string,
  targetFormat: 'docx' | 'xlsx' | 'json' | 'csv' | 'md' | 'txt',
  baseName = 'van-ban-da-soat-loi',
  sheetName = 'Sheet1'
): Promise<{ blob: Blob; fileName: string }> {
  const safeBase = sanitizeFileNamePart(baseName.replace(/\.[^.]+$/, '')) || 'van-ban-da-soat-loi';

  if (targetFormat === 'docx') {
    const bytes = await buildDocxFromTextTemplate(safeBase, text);
    return {
      blob: new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      }),
      fileName: `${safeBase}.docx`,
    };
  }

  if (targetFormat === 'xlsx') {
    const rows = textToRows(text);
    const bytes = await buildXlsxFromSheets([
      {
        name: sheetName.slice(0, 31) || 'Sheet1',
        rows: rows.length > 0 ? rows : [[text]],
      },
    ]);
    return {
      blob: new Blob([bytes.buffer as ArrayBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
      fileName: `${safeBase}.xlsx`,
    };
  }

  if (targetFormat === 'csv') {
    const rows = textToRows(text);
    const csv =
      '\uFEFF' +
      rows
        .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
        .join('\n');
    return {
      blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      fileName: `${safeBase}.csv`,
    };
  }

  if (targetFormat === 'json') {
    let payload: string;
    try {
      payload = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      payload = JSON.stringify(
        {
          title: safeBase,
          content: text,
          lines: text.split('\n'),
        },
        null,
        2
      );
    }
    return {
      blob: new Blob([payload], { type: 'application/json;charset=utf-8' }),
      fileName: `${safeBase}.json`,
    };
  }

  if (targetFormat === 'md') {
    return {
      blob: new Blob([text], { type: 'text/markdown;charset=utf-8' }),
      fileName: `${safeBase}.md`,
    };
  }

  return {
    blob: new Blob([text], { type: 'text/plain;charset=utf-8' }),
    fileName: `${safeBase}.txt`,
  };
}
