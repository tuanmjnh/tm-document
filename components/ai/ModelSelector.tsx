'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronDown,
  Search,
  Check,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Loader2,
  Settings2,
  X,
} from 'lucide-react';
import {
  getAiDefinition,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { useI18n } from '@/lib/i18n/I18nProvider';

interface ModelSelectorProps {
  providers: UserAiProvider[];
  selectedProviderId: string;
  selectedModel: string;
  onSelect: (providerId: string, model: string) => void;
  onTestProvider?: (provider: UserAiProvider) => Promise<void>;
  onOpenManage?: () => void;
  displayMode?: 'icon' | 'text' | 'both';
  compact?: boolean;
  align?: 'left' | 'right';
}

export function ModelSelector({
  providers,
  selectedProviderId,
  selectedModel,
  onSelect,
  onTestProvider,
  onOpenManage,
  displayMode = 'both',
  compact = false,
  align = 'left',
}: ModelSelectorProps) {
  const { t, locale } = useI18n();
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [testingId, setTestingId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeProviders = useMemo(
    () => providers.filter((p) => p.isActive),
    [providers]
  );

  const currentProvider = useMemo(
    () =>
      activeProviders.find((p) => p.id === selectedProviderId) ||
      activeProviders.find((p) => p.isDefault) ||
      activeProviders[0] ||
      null,
    [activeProviders, selectedProviderId]
  );

  const currentModel =
    selectedModel || currentProvider?.selectedModel || currentProvider?.models[0] || '';

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeProviders
      .filter((p) => providerFilter === 'all' || p.id === providerFilter)
      .map((p) => {
        const def = getAiDefinition(p.definitionKey);
        const providerMatch =
          !q ||
          p.name.toLowerCase().includes(q) ||
          def.shortLabel.toLowerCase().includes(q) ||
          p.definitionKey.toLowerCase().includes(q);
        const models = p.models.filter((m) => providerMatch || m.toLowerCase().includes(q));
        return { provider: p, def, models };
      })
      .filter((g) => g.models.length > 0);
  }, [activeProviders, providerFilter, query]);

  const handleTest = async (provider: UserAiProvider) => {
    if (!onTestProvider || testingId) return;
    setTestingId(provider.id);
    try {
      await onTestProvider(provider);
    } finally {
      setTestingId(null);
    }
  };

  const healthMeta = currentProvider
    ? getHealthMeta(currentProvider.health.status, locale)
    : null;

  const renderStatusIcon = (status: UserAiProvider['health']['status'], isTesting: boolean) => {
    if (isTesting || status === 'testing') {
      return <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600 shrink-0" />;
    }
    if (status === 'healthy') {
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    }
    if (status === 'quota_exceeded') {
      return <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />;
    }
    if (status === 'auth_error' || status === 'error') {
      return <XCircle className="h-3.5 w-3.5 text-red-600 dark:text-red-400 shrink-0" />;
    }
    return null;
  };

  const pickerBody = (
    <div className="flex flex-col max-h-[75dvh] sm:max-h-[440px]">
      <div className="border-b border-slate-200/80 dark:border-slate-800/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 sm:hidden pb-1">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t.modelSelector.mobileTitle}
          </span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label={t.common.close}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.modelSelector.searchPlaceholder}
            className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-950/70 py-2 pl-8 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>

        {activeProviders.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setProviderFilter('all')}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                providerFilter === 'all'
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {t.modelSelector.allFilter} ({activeProviders.length})
            </button>
            {activeProviders.map((p) => {
              const def = getAiDefinition(p.definitionKey);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setProviderFilter(p.id)}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    providerFilter === p.id
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{def.shortLabel}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-2 space-y-3">
        {filteredGroups.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.modelSelector.emptySearch} &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filteredGroups.map(({ provider, def, models }) => {
            const pHealth = getHealthMeta(provider.health.status, locale);
            const isTesting = testingId === provider.id;
            return (
              <div key={provider.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 px-2 py-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <ProviderBadge
                      kind="ai"
                      providerKey={provider.definitionKey}
                      display="both"
                      size="sm"
                      customName={provider.name}
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] font-medium ${pHealth.textClass}`}
                      title={provider.health.message}
                    >
                      {renderStatusIcon(provider.health.status, isTesting)}
                      <span className="hidden sm:inline">{pHealth.label}</span>
                    </span>
                    {onTestProvider && (
                      <button
                        type="button"
                        disabled={isTesting}
                        onClick={() => handleTest(provider)}
                        className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 transition-colors"
                        title={t.modelSelector.testTooltip}
                        aria-label={provider.name}
                      >
                        <RefreshCw className={`h-3 w-3 ${isTesting ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>

                {provider.health.status === 'quota_exceeded' && (
                  <p className="mx-2 rounded-md bg-amber-50 dark:bg-amber-950/50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-300">
                    {provider.health.message || t.modelSelector.quotaBanner}
                  </p>
                )}

                <div className="space-y-0.5">
                  {models.map((modelName) => {
                    const isSelected =
                      currentProvider?.id === provider.id && currentModel === modelName;
                    return (
                      <button
                        key={`${provider.id}:${modelName}`}
                        type="button"
                        onClick={() => {
                          onSelect(provider.id, modelName);
                          setOpen(false);
                        }}
                        className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors ${
                          isSelected
                            ? 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-mono-tabular text-xs font-medium truncate">
                            {modelName}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {def.shortLabel} · {provider.capabilities.join(' · ')}
                            {provider.health.latencyMs ? ` · ${provider.health.latencyMs}ms` : ''}
                            {provider.health.quotaRemaining
                              ? ` · ${t.modelSelector.remaining} ${provider.health.quotaRemaining}`
                              : ''}
                          </p>
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 text-blue-600 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {onOpenManage && (
        <div className="border-t border-slate-200/80 dark:border-slate-800/80 p-2 pb-safe">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenManage();
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50/80 dark:hover:bg-blue-950/30 transition-colors"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>{t.modelSelector.manageLink}</span>
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/75 text-left hover:border-blue-400/70 dark:hover:border-blue-500/70 transition-colors ${
          compact ? 'h-9 px-2.5 max-w-[220px]' : 'w-full px-3 py-2'
        }`}
      >
        {currentProvider ? (
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <ProviderBadge
              kind="ai"
              providerKey={currentProvider.definitionKey}
              display={displayMode === 'text' ? 'text' : 'icon'}
              size="sm"
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-mono-tabular text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {currentModel}
                </span>
                {renderStatusIcon(
                  currentProvider.health.status,
                  testingId === currentProvider.id
                )}
              </div>
              {!compact && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {displayMode !== 'icon' ? `${currentProvider.name} · ` : ''}
                  <span className={healthMeta?.textClass}>{healthMeta?.label}</span>
                </p>
              )}
            </div>
          </div>
        ) : (
          <span className="text-xs text-slate-500">{t.modelSelector.noProvider}</span>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 text-slate-400 shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <AnimatePresence>
        {open && (
          <>
            <motion.div
              initial={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: 4, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              className={`hidden sm:block glass-overlay absolute top-full mt-2 z-50 w-96 rounded-2xl shadow-2xl overflow-hidden ${
                align === 'right' ? 'right-0' : 'left-0'
              }`}
            >
              {pickerBody}
            </motion.div>

            <div className="fixed inset-0 z-50 flex items-end sm:hidden">
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setOpen(false)}
                className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
              />
              <motion.div
                initial={reducedMotion ? { opacity: 0 } : { y: 32, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={reducedMotion ? { opacity: 0 } : { y: 24, opacity: 0 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="glass-overlay relative z-10 w-full rounded-t-2xl shadow-2xl overflow-hidden"
              >
                <div className="flex justify-center pt-2.5 pb-1">
                  <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
                </div>
                {pickerBody}
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
