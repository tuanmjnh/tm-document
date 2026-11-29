import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const runtime = 'nodejs';

const TINYMCE_ROOT = path.resolve(process.cwd(), 'node_modules', 'tinymce');

const MIME_BY_EXT: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.gif': 'image/gif',
};

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  try {
    const { path: segments } = await context.params;
    if (!Array.isArray(segments) || segments.length === 0 || segments.length > 8) {
      return NextResponse.json({ error: 'Invalid asset path' }, { status: 400 });
    }

    for (const seg of segments) {
      if (
        !seg ||
        seg === '.' ||
        seg === '..' ||
        seg.includes('..') ||
        seg.includes('/') ||
        seg.includes('\\') ||
        seg.includes('\0')
      ) {
        return NextResponse.json({ error: 'Forbidden path segment' }, { status: 400 });
      }
    }

    const candidate = path.resolve(TINYMCE_ROOT, ...segments);
    if (!candidate.startsWith(TINYMCE_ROOT + path.sep)) {
      return NextResponse.json({ error: 'Path outside TinyMCE root' }, { status: 403 });
    }

    const ext = path.extname(candidate).toLowerCase();
    const contentType = MIME_BY_EXT[ext];
    if (!contentType) {
      return NextResponse.json({ error: 'Unsupported asset type' }, { status: 403 });
    }

    const realRoot = await fs.realpath(TINYMCE_ROOT);
    const realFile = await fs.realpath(candidate);
    if (!realFile.startsWith(realRoot + path.sep)) {
      return NextResponse.json({ error: 'Resolved symlink outside TinyMCE root' }, { status: 403 });
    }

    const stat = await fs.stat(realFile);
    if (!stat.isFile()) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const data = await fs.readFile(realFile);
    return new NextResponse(data, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return NextResponse.json({ error: 'TinyMCE asset not found' }, { status: 404 });
  }
}
