import { NextRequest, NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export interface IconSvgNode {
  tag: 'path' | 'circle' | 'rect' | 'line' | 'polyline' | 'polygon' | 'ellipse';
  attrs: Record<string, string>;
}

export interface IconCatalogItem {
  id: string;
  name: string;
  pascal: string;
  collection: 'lucide' | 'simple-icons';
  viewBox: string;
  filled: boolean;
  nodes: IconSvgNode[];
}

const ALLOWED_TAGS = new Set<IconSvgNode['tag']>([
  'path',
  'circle',
  'rect',
  'line',
  'polyline',
  'polygon',
  'ellipse',
]);

const ALLOWED_ATTRS = new Set([
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'x2',
  'y1',
  'y2',
  'width',
  'height',
  'points',
]);

function toPascalCaseName(kebab: string): string {
  return kebab
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

let lucideCache: IconCatalogItem[] | null = null;
let lucideCacheMap: Map<string, IconCatalogItem> | null = null;

async function loadLucideCatalog(): Promise<{
  list: IconCatalogItem[];
  byId: Map<string, IconCatalogItem>;
  unavailableOnDisk?: boolean;
}> {
  if (lucideCache && lucideCacheMap) {
    return { list: lucideCache, byId: lucideCacheMap };
  }

  const iconsDir = path.join(process.cwd(), 'node_modules', 'lucide-react', 'dist', 'esm', 'icons');
  let files: string[];
  try {
    files = (await fs.readdir(iconsDir)).filter(
      (file) =>
        (file.endsWith('.js') || file.endsWith('.mjs')) &&
        file !== 'index.js' &&
        file !== 'index.mjs'
    );
  } catch {
    return { list: [], byId: new Map(), unavailableOnDisk: true };
  }

  const items: IconCatalogItem[] = [];
  const byId = new Map<string, IconCatalogItem>();

  await Promise.all(
    files.map(async (file) => {
      try {
        const src = await fs.readFile(path.join(iconsDir, file), 'utf8');
        const match =
          src.match(/const __iconData\s*=\s*\{[\s\S]*?\bnode:\s*(\[[\s\S]*?\])\s*\};/) ||
          src.match(/const __iconNode\s*=\s*(\[[\s\S]*?\]);/);
        if (!match) return;

        const name = file.replace(/\.(mjs|js)$/, '');
        const normalizedJson = match[1].replace(/([{,\s])([a-zA-Z0-9_]+)\s*:/g, '$1"$2":');
        const rawNodes = JSON.parse(normalizedJson) as Array<[string, Record<string, unknown>]>;

        const nodes: IconSvgNode[] = [];
        for (const [tag, rawAttrs] of rawNodes) {
          if (!ALLOWED_TAGS.has(tag as IconSvgNode['tag'])) continue;
          const attrs: Record<string, string> = {};
          for (const [k, v] of Object.entries(rawAttrs || {})) {
            if (ALLOWED_ATTRS.has(k) && (typeof v === 'string' || typeof v === 'number')) {
              attrs[k] = String(v);
            }
          }
          nodes.push({ tag: tag as IconSvgNode['tag'], attrs });
        }

        if (nodes.length === 0) return;
        const item: IconCatalogItem = {
          id: `i-lucide-${name}`,
          name,
          pascal: toPascalCaseName(name),
          collection: 'lucide',
          viewBox: '0 0 24 24',
          filled: false,
          nodes,
        };
        items.push(item);
        byId.set(item.id, item);
      } catch {
        // Ignore unparseable alias files
      }
    })
  );

  items.sort((a, b) => a.name.localeCompare(b.name));
  lucideCache = items;
  lucideCacheMap = byId;
  return { list: items, byId };
}

let remoteLucideNamesCache: string[] | null = null;
const remoteLucideSvgCache = new Map<string, IconCatalogItem>();

async function fetchRemoteLucideNames(): Promise<string[]> {
  if (remoteLucideNamesCache) return remoteLucideNamesCache;
  const res = await fetch('https://api.iconify.design/collection?prefix=lucide', {
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 86400 },
  });
  if (!res.ok) throw new Error(`Iconify Lucide HTTP ${res.status}`);
  const data = (await res.json()) as {
    uncategorized?: string[];
    categories?: Record<string, string[]>;
  };
  const set = new Set<string>();
  for (const name of data.uncategorized || []) set.add(name);
  for (const arr of Object.values(data.categories || {})) {
    for (const name of arr) set.add(name);
  }
  remoteLucideNamesCache = Array.from(set).sort((a, b) => a.localeCompare(b));
  return remoteLucideNamesCache;
}

async function hydrateRemoteLucide(names: string[]): Promise<IconCatalogItem[]> {
  const missing = names.filter((n) => !remoteLucideSvgCache.has(n));
  if (missing.length > 0) {
    for (let i = 0; i < missing.length; i += 60) {
      const batch = missing.slice(i, i + 60);
      const url = `https://api.iconify.design/lucide.json?icons=${encodeURIComponent(batch.join(','))}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        width?: number;
        height?: number;
        icons?: Record<string, { body: string; width?: number; height?: number }>;
      };
      const defaultW = data.width ?? 24;
      const defaultH = data.height ?? 24;
      for (const name of batch) {
        const iconData = data.icons?.[name];
        if (!iconData) continue;
        const w = iconData.width ?? defaultW;
        const h = iconData.height ?? defaultH;
        const nodes = parseIconifySvgBody(iconData.body);
        if (nodes.length === 0) continue;
        remoteLucideSvgCache.set(name, {
          id: `i-lucide-${name}`,
          name,
          pascal: toPascalCaseName(name),
          collection: 'lucide',
          viewBox: `0 0 ${w} ${h}`,
          filled: false,
          nodes,
        });
      }
    }
  }
  return names
    .map((n) => remoteLucideSvgCache.get(n))
    .filter((item): item is IconCatalogItem => Boolean(item));
}

let simpleIconsNamesCache: string[] | null = null;
const simpleIconsSvgCache = new Map<string, IconCatalogItem>();

function parseIconifySvgBody(body: string): IconSvgNode[] {
  const nodes: IconSvgNode[] = [];
  const tagRegex = /<(path|circle|rect|line|polyline|polygon|ellipse)\s+([^>]*?)\/?\s*>/gi;
  let tagMatch: RegExpExecArray | null;
  while ((tagMatch = tagRegex.exec(body)) !== null) {
    const tag = tagMatch[1].toLowerCase() as IconSvgNode['tag'];
    if (!ALLOWED_TAGS.has(tag)) continue;
    const attrs: Record<string, string> = {};
    const attrRegex = /([a-zA-Z0-9_-]+)=["']([^"']*)["']/g;
    let attrMatch: RegExpExecArray | null;
    while ((attrMatch = attrRegex.exec(tagMatch[2])) !== null) {
      if (ALLOWED_ATTRS.has(attrMatch[1])) {
        attrs[attrMatch[1]] = attrMatch[2];
      }
    }
    nodes.push({ tag, attrs });
  }
  return nodes;
}

async function fetchSimpleIconsNames(): Promise<string[]> {
  if (simpleIconsNamesCache) return simpleIconsNamesCache;
  const res = await fetch('https://api.iconify.design/collection?prefix=simple-icons', {
    signal: AbortSignal.timeout(8000),
    next: { revalidate: 86400 },
  });
  if (!res.ok) throw new Error(`Iconify HTTP ${res.status}`);
  const data = (await res.json()) as {
    uncategorized?: string[];
    categories?: Record<string, string[]>;
  };
  const set = new Set<string>();
  for (const name of data.uncategorized || []) set.add(name);
  for (const arr of Object.values(data.categories || {})) {
    for (const name of arr) set.add(name);
  }
  simpleIconsNamesCache = Array.from(set).sort((a, b) => a.localeCompare(b));
  return simpleIconsNamesCache;
}

async function hydrateSimpleIcons(names: string[]): Promise<IconCatalogItem[]> {
  const missing = names.filter((n) => !simpleIconsSvgCache.has(n));
  if (missing.length > 0) {
    // Batch up to 60 names per request
    for (let i = 0; i < missing.length; i += 60) {
      const batch = missing.slice(i, i + 60);
      const url = `https://api.iconify.design/simple-icons.json?icons=${encodeURIComponent(batch.join(','))}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        width?: number;
        height?: number;
        icons?: Record<string, { body: string; width?: number; height?: number }>;
      };
      const defaultW = data.width ?? 24;
      const defaultH = data.height ?? 24;
      for (const name of batch) {
        const iconData = data.icons?.[name];
        if (!iconData) continue;
        const w = iconData.width ?? defaultW;
        const h = iconData.height ?? defaultH;
        const nodes = parseIconifySvgBody(iconData.body);
        if (nodes.length === 0) continue;
        simpleIconsSvgCache.set(name, {
          id: `i-simple-icons-${name}`,
          name,
          pascal: toPascalCaseName(name),
          collection: 'simple-icons',
          viewBox: `0 0 ${w} ${h}`,
          filled: true,
          nodes,
        });
      }
    }
  }
  return names
    .map((n) => simpleIconsSvgCache.get(n))
    .filter((item): item is IconCatalogItem => Boolean(item));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = req.nextUrl;
    const idsParam = searchParams.get('ids')?.trim();

    if (idsParam) {
      const requestedIds = idsParam
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 120);

      const { byId, unavailableOnDisk } = await loadLucideCatalog();
      const result: IconCatalogItem[] = [];
      const remoteLucideNames: string[] = [];
      const simpleNames: string[] = [];

      for (const id of requestedIds) {
        if (id.startsWith('i-lucide-')) {
          const found = byId.get(id);
          if (found) result.push(found);
          else if (unavailableOnDisk) remoteLucideNames.push(id.slice('i-lucide-'.length));
        } else if (id.startsWith('i-simple-icons-')) {
          simpleNames.push(id.slice('i-simple-icons-'.length));
        }
      }

      if (remoteLucideNames.length > 0) {
        try {
          const hydrated = await hydrateRemoteLucide(remoteLucideNames);
          result.push(...hydrated);
        } catch {
          // Offline or Iconify unreachable
        }
      }

      if (simpleNames.length > 0) {
        try {
          const hydrated = await hydrateSimpleIcons(simpleNames);
          result.push(...hydrated);
        } catch {
          // Offline or Iconify unreachable — return Lucide favorites at minimum
        }
      }

      return NextResponse.json({
        icons: result,
        total: result.length,
        nextCursor: '',
        hasMore: false,
      });
    }

    const collection = searchParams.get('collection') === 'simple-icons' ? 'simple-icons' : 'lucide';
    const search = (searchParams.get('search') || '').trim().toLowerCase();
    const cursorNum = Math.max(0, Number.parseInt(searchParams.get('cursor') || '0', 10) || 0);
    const limit = Math.min(120, Math.max(12, Number.parseInt(searchParams.get('limit') || '80', 10) || 80));

    if (collection === 'simple-icons') {
      try {
        const allNames = await fetchSimpleIconsNames();
        const filtered = search
          ? allNames.filter((n) => n.toLowerCase().includes(search))
          : allNames;
        const pageNames = filtered.slice(cursorNum, cursorNum + limit);
        const icons = await hydrateSimpleIcons(pageNames);
        const nextOffset = cursorNum + pageNames.length;
        return NextResponse.json({
          icons,
          total: filtered.length,
          nextCursor: nextOffset < filtered.length ? String(nextOffset) : '',
          hasMore: nextOffset < filtered.length,
        });
      } catch (err) {
        return NextResponse.json(
          {
            icons: [],
            total: 0,
            nextCursor: '',
            hasMore: false,
            error: err instanceof Error ? err.message : 'Simple Icons unavailable offline',
          },
          { status: 503 }
        );
      }
    }

    const { list, unavailableOnDisk } = await loadLucideCatalog();
    if (unavailableOnDisk) {
      const allNames = await fetchRemoteLucideNames();
      const filtered = search
        ? allNames.filter((n) => n.toLowerCase().includes(search))
        : allNames;
      const pageNames = filtered.slice(cursorNum, cursorNum + limit);
      const icons = await hydrateRemoteLucide(pageNames);
      const nextOffset = cursorNum + pageNames.length;
      return NextResponse.json({
        icons,
        total: filtered.length,
        nextCursor: nextOffset < filtered.length ? String(nextOffset) : '',
        hasMore: nextOffset < filtered.length,
      });
    }

    const filtered = search
      ? list.filter(
          (item) =>
            item.name.includes(search) || item.pascal.toLowerCase().includes(search)
        )
      : list;

    const slice = filtered.slice(cursorNum, cursorNum + limit);
    const nextOffset = cursorNum + slice.length;

    return NextResponse.json({
      icons: slice,
      total: filtered.length,
      nextCursor: nextOffset < filtered.length ? String(nextOffset) : '',
      hasMore: nextOffset < filtered.length,
    });
  } catch (error) {
    return NextResponse.json(
      {
        icons: [],
        total: 0,
        nextCursor: '',
        hasMore: false,
        error: error instanceof Error ? error.message : 'Failed to load icon catalog',
      },
      { status: 500 }
    );
  }
}
