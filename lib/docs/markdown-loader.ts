import fs from 'node:fs';
import path from 'node:path';
import { marked } from 'marked';

export interface MarkdownDoc {
  slug: string;
  title: string;
  html: string;
  folder: string;
}

const DOCS_ROOT = path.join(process.cwd(), 'docs');

function extractTitle(markdown: string, fallback: string): string {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

export function loadMarkdownFile(folder: 'legal' | 'guide' | 'architecture', filename: string): MarkdownDoc {
  const fullPath = path.join(DOCS_ROOT, folder, filename);
  const raw = fs.readFileSync(fullPath, 'utf8');
  const slug = filename.replace(/\.md$/i, '');
  const title = extractTitle(raw, slug);
  const html = marked.parse(raw, { async: false }) as string;
  return { slug, title, html, folder };
}

export function listGuideDocs(): MarkdownDoc[] {
  const guideDir = path.join(DOCS_ROOT, 'guide');
  if (!fs.existsSync(guideDir)) return [];
  const files = fs
    .readdirSync(guideDir)
    .filter((f) => f.endsWith('.md'))
    .sort((a, b) => a.localeCompare(b));
  return files.map((file) => loadMarkdownFile('guide', file));
}

export function loadGuideDocBySlug(slug: string): MarkdownDoc | null {
  const safeSlug = slug.replace(/[^a-zA-Z0-9_-]/g, '');
  const filename = `${safeSlug}.md`;
  const fullPath = path.join(DOCS_ROOT, 'guide', filename);
  if (!fs.existsSync(fullPath)) return null;
  return loadMarkdownFile('guide', filename);
}
