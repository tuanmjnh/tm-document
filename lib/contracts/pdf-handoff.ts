'use client';

import { getKvValue, saveJob, saveLibraryFile, setKvValue } from '@/lib/cache/offline-db';
import type { ContractCase, ContractDocTemplate } from '@/shared/contracts/schema';
import { buildContractDocumentPreviewHtml } from '@/shared/contracts/docx-bundle-engine';

export const PDF_SIGN_HANDOFF_KV_KEY = 'tm_pdf_sign_handoff_v1';

export interface PendingPdfHandoff {
  filename: string;
  base64: string;
  sourceLabel: string;
  createdAt: string;
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      resolve(str.includes(',') ? str.split(',')[1] || '' : str);
    };
    reader.onerror = () => reject(new Error('Không mã hóa được tệp PDF.'));
    reader.readAsDataURL(blob);
  });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Converts the selected contract document into a crisp A4 PDF (with full Vietnamese
 * diacritics via Canvas -> pdf-lib), saves it to Library, and stages a one-time handoff
 * payload so PDF Studio -> Sign & Stamp opens with this file ready to stamp/sign.
 */
export async function exportContractDocToPdfAndStageHandoff(
  docDef: ContractDocTemplate,
  contractCase: ContractCase
): Promise<{ filename: string; pdfBlob: Blob }> {
  const html = buildContractDocumentPreviewHtml(docDef, contractCase);
  const { renderHtmlToPrintFidelityPdf } = await import('@/lib/convert/print-fidelity-engine');

  const pdfBlob = await renderHtmlToPrintFidelityPdf(html, docDef.title, {
    orientation: 'portrait',
    marginsMm: { top: 20, right: 15, bottom: 20, left: 30 },
    preserveRawStyles: true,
  });

  const safeSlug = (contractCase.meta.contractNumber || 'hop-dong')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const filename = `${String(docDef.order).padStart(2, '0')}-${docDef.code}-${safeSlug || 'demo'}.pdf`;

  const base64 = await blobToBase64(pdfBlob);

  const now = new Date().toISOString();
  const savedFile = await saveLibraryFile({
    root: 'output',
    folder: 'Contract Studio',
    name: filename,
    mime: 'application/pdf',
    size: pdfBlob.size,
    format: 'pdf',
    blob: pdfBlob,
  });

  await Promise.all([
    setKvValue<PendingPdfHandoff>(PDF_SIGN_HANDOFF_KV_KEY, {
      filename,
      base64,
      sourceLabel: `${docDef.title} (${contractCase.meta.contractNumber})`,
      createdAt: now,
    }),
    saveJob({
      id: `job-contract-pdf-${Date.now()}`,
      opId: 'contract.export-pdf-sign',
      label: `Xuất PDF & Ký đóng dấu (${docDef.shortLabel})`,
      runtime: 'browser',
      status: 'completed',
      progress: 100,
      inputSummary: `${docDef.title} — ${contractCase.meta.contractNumber}`,
      outputSummary: filename,
      artifactFileId: savedFile.id,
      createdAt: now,
      finishedAt: now,
    }),
  ]);

  return { filename, pdfBlob };
}

/**
 * Reads and clears any pending PDF staged from Contract Studio for PDF Sign & Stamp.
 */
export async function consumePendingPdfHandoff(): Promise<{
  file: File;
  sourceLabel: string;
} | null> {
  const raw = await getKvValue<PendingPdfHandoff | null>(PDF_SIGN_HANDOFF_KV_KEY, null);
  if (!raw || !raw.base64 || !raw.filename) return null;

  // Clear one-time handoff immediately so future visits don't reload stale PDF
  await setKvValue<PendingPdfHandoff | null>(PDF_SIGN_HANDOFF_KV_KEY, null);

  const bytes = base64ToUint8Array(raw.base64);
  const file = new File([bytes as unknown as BlobPart], raw.filename, {
    type: 'application/pdf',
  });
  return { file, sourceLabel: raw.sourceLabel || raw.filename };
}
