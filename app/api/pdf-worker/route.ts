import { NextResponse } from 'next/server';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import pdfjsPkg from 'pdfjs-dist/package.json';

export const runtime = 'nodejs';

const PDFJS_VERSION = typeof pdfjsPkg?.version === 'string' ? pdfjsPkg.version : '5.4.149';

export async function GET() {
  try {
    const workerPath = path.join(
      process.cwd(),
      'node_modules',
      'pdfjs-dist',
      'build',
      'pdf.worker.min.mjs'
    );
    const content = await readFile(workerPath);
    return new NextResponse(content, {
      status: 200,
      headers: {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  } catch {
    // Edge/Workers fallback when node_modules is not mounted on disk
    try {
      const cdnUrl = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`;
      const upstream = await fetch(cdnUrl, { signal: AbortSignal.timeout(10000) });
      if (upstream.ok) {
        const body = await upstream.arrayBuffer();
        return new NextResponse(body, {
          status: 200,
          headers: {
            'Content-Type': 'text/javascript; charset=utf-8',
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }
    } catch {
      // Fall through to 404
    }
    return NextResponse.json({ error: 'PDF worker not found' }, { status: 404 });
  }
}
