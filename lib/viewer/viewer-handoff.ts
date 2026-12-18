'use client';

import { getKvValue, setKvValue } from '@/lib/cache/offline-db';

export const VIEWER_OPEN_FILE_KV_KEY = 'tm_viewer_open_file_v1';

export interface PendingViewerFileHandoff {
  filename: string;
  mime: string;
  base64: string;
  sourceLabel?: string;
  createdAt: string;
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      resolve(str.includes(',') ? str.split(',')[1] || '' : str);
    };
    reader.onerror = () => reject(new Error('Không mã hóa được tệp tin.'));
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

export async function stageFileForViewer(input: {
  file: Blob;
  filename: string;
  mime: string;
  sourceLabel?: string;
}): Promise<void> {
  const base64 = await blobToBase64(input.file);
  await setKvValue<PendingViewerFileHandoff>(VIEWER_OPEN_FILE_KV_KEY, {
    filename: input.filename,
    mime: input.mime || 'application/pdf',
    base64,
    sourceLabel: input.sourceLabel,
    createdAt: new Date().toISOString(),
  });
}

export async function consumePendingViewerFile(): Promise<{
  file: File;
  sourceLabel?: string;
} | null> {
  const raw = await getKvValue<PendingViewerFileHandoff | null>(
    VIEWER_OPEN_FILE_KV_KEY,
    null
  );
  if (!raw || !raw.base64 || !raw.filename) return null;

  await setKvValue<PendingViewerFileHandoff | null>(VIEWER_OPEN_FILE_KV_KEY, null);
  const bytes = base64ToUint8Array(raw.base64);
  const file = new File([bytes as unknown as BlobPart], raw.filename, {
    type: raw.mime || 'application/pdf',
  });
  return { file, sourceLabel: raw.sourceLabel };
}
