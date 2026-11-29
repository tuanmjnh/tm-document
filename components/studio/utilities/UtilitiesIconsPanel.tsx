'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Copy, Loader2, Search, Star, StarOff, Tag } from 'lucide-react';
import { toast } from 'sonner';
import type { IconCatalogItem, IconSvgNode } from '@/app/api/v1/icons/route';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { BentoCard, CompactButton } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';

const FAVORITES_STORAGE_KEY = 'tm_doc_util_favorite_icons_v1';
const PAGE_SIZE = 80;

function renderSvgNode(node: IconSvgNode, idx: number) {
  switch (node.tag) {
    case 'path':
      return <path key={idx} {...node.attrs} />;
    case 'circle':
      return <circle key={idx} {...node.attrs} />;
    case 'rect':
      return <rect key={idx} {...node.attrs} />;
    case 'line':
      return <line key={idx} {...node.attrs} />;
    case 'polyline':
      return <polyline key={idx} {...node.attrs} />;
    case 'polygon':
      return <polygon key={idx} {...node.attrs} />;
    case 'ellipse':
      return <ellipse key={idx} {...node.attrs} />;
    default:
      return null;
  }
}

function buildRawSvgMarkup(item: IconCatalogItem, size: number, color: string): string {
  const inner = item.nodes
    .map((n) => {
      const attrs = Object.entries(n.attrs)
        .map(([k, v]) => `${k}="${v.replace(/"/g, '&quot;')}"`)
        .join(' ');
      return `<${n.tag} ${attrs} />`;
    })
    .join('');
  if (item.filled) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${item.viewBox}" fill="${color}">${inner}</svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${item.viewBox}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

function IconPreviewGlyph({
  item,
  size,
  color,
}: {
  item: IconCatalogItem;
  size: number;
  color: string;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={item.viewBox}
      fill={item.filled ? color : 'none'}
      stroke={item.filled ? 'none' : color}
      strokeWidth={item.filled ? undefined : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {item.nodes.map((node, idx) => renderSvgNode(node, idx))}
    </svg>
  );
}

export function UtilitiesIconsPanel() {
  const { t } = useI18n();
  const { options: iconOpts, setOption: setIconOpt } = usePageOptions<{
    collection: 'lucide' | 'simple-icons';
    showFavorites: boolean;
    previewSize: number;
    previewColor: string;
  }>(
    'util_icons',
    {
      collection: 'lucide',
      showFavorites: false,
      previewSize: 24,
      previewColor: '#3b82f6',
    },
    (raw) => {
      const out: Partial<{
        collection: 'lucide' | 'simple-icons';
        showFavorites: boolean;
        previewSize: number;
        previewColor: string;
      }> = {};
      if (raw.collection === 'lucide' || raw.collection === 'simple-icons') {
        out.collection = raw.collection;
      }
      if (typeof raw.showFavorites === 'boolean') out.showFavorites = raw.showFavorites;
      if (typeof raw.previewSize === 'number' && raw.previewSize >= 12 && raw.previewSize <= 96) {
        out.previewSize = Math.round(raw.previewSize);
      }
      if (typeof raw.previewColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.previewColor)) {
        out.previewColor = raw.previewColor;
      }
      return out;
    }
  );
  const { collection, showFavorites, previewSize, previewColor } = iconOpts;
  const setCollection = (next: 'lucide' | 'simple-icons') => setIconOpt('collection', next);
  const setShowFavorites = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(showFavorites) : next;
    setIconOpt('showFavorites', val);
  };
  const setPreviewSize = (next: number) => setIconOpt('previewSize', next);
  const setPreviewColor = (next: string) => setIconOpt('previewColor', next);

  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoriteItems, setFavoriteItems] = useState<IconCatalogItem[]>([]);

  const [icons, setIcons] = useState<IconCatalogItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [cursor, setCursor] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const [selected, setSelected] = useState<IconCatalogItem | null>(null);

  // Load persisted favorites once (deferred to avoid synchronous setState in effect)
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      try {
        const raw = localStorage.getItem(FAVORITES_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setFavorites(parsed.filter((item): item is string => typeof item === 'string'));
          }
        }
      } catch {
        // ignore
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Debounce search query (300ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const fetchIconPage = useCallback(
    async (nextCursor: string, append: boolean, targetCollection: string, query: string) => {
      setIsFetching(true);
      setFetchError('');
      try {
        const params = new URLSearchParams({
          collection: targetCollection,
          limit: String(PAGE_SIZE),
        });
        if (query) params.set('search', query);
        if (nextCursor) params.set('cursor', nextCursor);

        const res = await fetch(`/api/v1/icons?${params.toString()}`);
        const data = (await res.json()) as {
          icons?: IconCatalogItem[];
          total?: number;
          nextCursor?: string;
          hasMore?: boolean;
          error?: string;
        };

        if (!res.ok) {
          setFetchError(
            targetCollection === 'simple-icons'
              ? t.utilities.icons.offlineSimpleIcons
              : data.error || t.utilities.icons.noIconsFound
          );
          if (!append) {
            setIcons([]);
            setTotalCount(0);
            setHasMore(false);
          }
          return;
        }

        const loaded = data.icons || [];
        setIcons((prev) => (append ? [...prev, ...loaded] : loaded));
        setTotalCount(data.total ?? loaded.length);
        setCursor(data.nextCursor || '');
        setHasMore(Boolean(data.hasMore));
      } catch {
        setFetchError(
          targetCollection === 'simple-icons'
            ? t.utilities.icons.offlineSimpleIcons
            : t.utilities.icons.noIconsFound
        );
      } finally {
        setIsFetching(false);
      }
    },
    [t.utilities.icons.noIconsFound, t.utilities.icons.offlineSimpleIcons]
  );

  // Reload whenever collection or debouncedSearch changes (primitives only!)
  useEffect(() => {
    if (showFavorites) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) {
        fetchIconPage('', false, collection, debouncedSearch);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [collection, debouncedSearch, showFavorites, fetchIconPage]);

  // Hydrate favorite icon items when Favorites view is active
  const favoritesKey = favorites.join(',');
  useEffect(() => {
    if (!showFavorites || !favoritesKey) return;
    let cancelled = false;
    Promise.resolve()
      .then(() => {
        if (!cancelled) setIsFetching(true);
        return fetch(`/api/v1/icons?ids=${encodeURIComponent(favoritesKey)}`);
      })
      .then((res) => res.json())
      .then((data: { icons?: IconCatalogItem[] }) => {
        if (!cancelled) {
          setFavoriteItems(data.icons || []);
        }
      })
      .catch(() => {
        if (!cancelled) setFavoriteItems([]);
      })
      .finally(() => {
        if (!cancelled) setIsFetching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showFavorites, favoritesKey]);

  const toggleFavorite = (iconId: string) => {
    setFavorites((prev) => {
      const next = prev.includes(iconId)
        ? prev.filter((id) => id !== iconId)
        : [...prev, iconId];
      try {
        localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota error
      }
      return next;
    });
  };

  const displayedIcons = useMemo(() => {
    if (!showFavorites) return icons;
    if (favorites.length === 0) return [];
    const activeFavSet = new Set(favorites);
    const hydrated = favoriteItems.filter((item) => activeFavSet.has(item.id));
    const q = debouncedSearch.toLowerCase();
    if (!q) return hydrated;
    return hydrated.filter(
      (item) => item.name.includes(q) || item.pascal.toLowerCase().includes(q)
    );
  }, [showFavorites, icons, favorites, favoriteItems, debouncedSearch]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t.utilities.copiedToast);
    } catch {
      toast.error(t.utilities.copyFailedToast);
    }
  };

  const snippets = useMemo(() => {
    if (!selected) return [];
    const list: Array<{ label: string; code: string }> = [
      { label: t.utilities.icons.copyName, code: selected.name },
      { label: t.utilities.icons.copyIconify, code: selected.id },
    ];
    if (selected.collection === 'lucide') {
      list.push(
        { label: t.utilities.icons.copyReact, code: `<${selected.pascal} className="h-4 w-4" />` },
        {
          label: t.utilities.icons.copyImport,
          code: `import { ${selected.pascal} } from 'lucide-react';`,
        }
      );
    }
    list.push({
      label: t.utilities.icons.copySvg,
      code: buildRawSvgMarkup(selected, previewSize, previewColor),
    });
    return list;
  }, [selected, previewSize, previewColor, t]);

  return (
    <div className="space-y-4">
      <BentoCard bodyClassName="space-y-3.5">
        {/* Search & Collection bar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <TextInput
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t.utilities.icons.searchPlaceholder}
            leftIcon={<Search className="h-3.5 w-3.5" />}
            showCount={false}
            maxLength={100}
            containerClassName="flex-1"
          />

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <CompactButton
              type="button"
              variant={!showFavorites && collection === 'lucide' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setShowFavorites(false);
                setCollection('lucide');
              }}
            >
              Lucide
            </CompactButton>
            <CompactButton
              type="button"
              variant={!showFavorites && collection === 'simple-icons' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => {
                setShowFavorites(false);
                setCollection('simple-icons');
              }}
            >
              Simple Icons
            </CompactButton>
            <CompactButton
              type="button"
              variant={showFavorites ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => setShowFavorites((prev) => !prev)}
            >
              <Star className="h-3.5 w-3.5" />
              <span>
                {t.utilities.icons.favorites} ({favorites.length})
              </span>
            </CompactButton>
          </div>
        </div>

        {/* Size & Color controls */}
        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <span>{t.utilities.icons.size}</span>
            <input
              type="range"
              min={16}
              max={48}
              value={previewSize}
              onChange={(e) => setPreviewSize(Number(e.target.value))}
              className="w-28 accent-blue-600"
            />
            <span className="w-9 font-mono-tabular text-slate-700 dark:text-slate-200">
              {previewSize}px
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span>{t.utilities.icons.color}</span>
            <input
              type="color"
              value={previewColor}
              onChange={(e) => setPreviewColor(e.target.value)}
              className="h-6 w-8 cursor-pointer rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-transparent p-0.5"
            />
            <span className="font-mono-tabular text-[11px]">{previewColor}</span>
          </div>

          <span className="font-mono-tabular">
            <strong className="font-medium text-slate-800 dark:text-slate-100">
              {showFavorites
                ? displayedIcons.length.toLocaleString()
                : `${displayedIcons.length.toLocaleString()} / ${totalCount.toLocaleString()}`}
            </strong>{' '}
            {t.utilities.icons.iconCount}
          </span>
        </div>

        {/* Scrollable Icon Grid */}
        <div className="max-h-[420px] overflow-y-auto rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/40 dark:bg-slate-950/30 p-3">
          {displayedIcons.length > 0 && (
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10">
              {displayedIcons.map((icon) => {
                const isSel = selected?.id === icon.id;
                const isFav = favorites.includes(icon.id);
                return (
                  <div
                    key={icon.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setSelected(icon)}
                    onDoubleClick={() => copyText(icon.name)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelected(icon);
                      }
                    }}
                    title={icon.id}
                    className={`group relative flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border p-2 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                      isSel
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-transparent hover:border-slate-300/80 dark:hover:border-white/15 hover:bg-white/70 dark:hover:bg-slate-900/60'
                    }`}
                  >
                    <IconPreviewGlyph item={icon} size={previewSize} color={previewColor} />
                    <span className="w-full truncate text-center text-[10px] leading-tight text-slate-500 dark:text-slate-400 group-hover:text-slate-900 dark:group-hover:text-slate-100">
                      {icon.name}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(icon.id);
                      }}
                      aria-label={
                        isFav ? t.utilities.icons.removeFromFavorites : t.utilities.icons.addToFavorites
                      }
                      className={`btn-glass-ghost absolute top-0.5 right-0.5 h-5 w-5 p-0 transition-opacity ${
                        isFav ? 'opacity-100 text-amber-500' : 'opacity-0 group-hover:opacity-100 text-slate-400'
                      }`}
                    >
                      {isFav ? <Star className="h-3 w-3 fill-amber-500" /> : <StarOff className="h-3 w-3" />}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {isFetching && (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
              <span>{t.utilities.icons.loading}</span>
            </div>
          )}

          {!isFetching && displayedIcons.length === 0 && (
            <div className="py-10 text-center space-y-1">
              <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                {fetchError || t.utilities.icons.noIconsFound}
              </p>
              {!fetchError && !showFavorites && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500">
                  {t.utilities.icons.tryAnotherQuery}
                </p>
              )}
            </div>
          )}

          {!isFetching && !showFavorites && hasMore && (
            <div className="pt-3 flex justify-center">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => fetchIconPage(cursor, true, collection, debouncedSearch)}
              >
                {t.utilities.icons.loadMore}
              </CompactButton>
            </div>
          )}

          {!isFetching && !showFavorites && !hasMore && displayedIcons.length > 0 && (
            <p className="pt-3 text-center text-[11px] text-slate-400 dark:text-slate-500">
              {t.utilities.icons.allLoaded}
            </p>
          )}
        </div>
      </BentoCard>

      {/* Selected Icon Inspector */}
      {selected && (
        <BentoCard bodyClassName="space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-11 w-11 items-center justify-center rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/70 dark:bg-slate-950/50 shrink-0">
                <IconPreviewGlyph item={selected} size={28} color={previewColor} />
              </div>
              <div className="min-w-0">
                <div className="font-mono text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {selected.id}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t.utilities.icons.previewDetails}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <CompactButton
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => copyText(selected.name)}
              >
                <Tag className="h-3.5 w-3.5" />
                <span>{t.utilities.icons.copyName}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant={favorites.includes(selected.id) ? 'primary' : 'secondary'}
                size="sm"
                onClick={() => toggleFavorite(selected.id)}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    favorites.includes(selected.id) ? 'fill-current' : ''
                  }`}
                />
                <span>
                  {favorites.includes(selected.id)
                    ? t.utilities.icons.removeFromFavorites
                    : t.utilities.icons.addToFavorites}
                </span>
              </CompactButton>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t.utilities.icons.snippets}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {snippets.map((snip) => (
                <div
                  key={snip.label}
                  className="rounded-md border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/60 dark:bg-slate-950/50 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      {snip.label}
                    </span>
                    <CompactButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => copyText(snip.code)}
                      title={t.utilities.text.copy}
                      aria-label={t.utilities.text.copy}
                    >
                      <Copy className="h-3 w-3" />
                    </CompactButton>
                  </div>
                  <pre className="overflow-x-auto font-mono text-[11px] text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-all max-h-20">
                    {snip.code}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </BentoCard>
      )}
    </div>
  );
}
