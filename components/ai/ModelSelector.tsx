'use client';

import { useMemo, useState } from 'react';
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
  Activity,
  Cpu,
} from 'lucide-react';
import {
  getAiDefinition,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import {
  RadixPopover,
  RadixPopoverContent,
  RadixPopoverTrigger,
} from '@/components/ui/popover';
import { Slideover } from '@/components/ui/Overlays';
import { CharCounter } from '@/components/ui/FormControls';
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
  /** Render as compact icon button on mobile that opens a Slideover */
  mobileIconOnly?: boolean;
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
  mobileIconOnly = false,
}: ModelSelectorProps) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [providerFilter, setProviderFilter] = useState<string>('all');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAll, setTestingAll] = useState(false);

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
    if (!onTestProvider || testingId || testingAll) return;
    setTestingId(provider.id);
    try {
      await onTestProvider(provider);
    } finally {
      setTestingId(null);
    }
  };

  const handleTestCurrentOrAll = async () => {
    if (!onTestProvider || testingAll || testingId) return;
    setTestingAll(true);
    try {
      if (currentProvider) {
        await onTestProvider(currentProvider);
      } else {
        for (const p of activeProviders) {
          await onTestProvider(p);
        }
      }
    } finally {
      setTestingAll(false);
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

  const statusDotClass =
    currentProvider?.health.status === 'healthy'
      ? 'bg-emerald-500'
      : currentProvider?.health.status === 'quota_exceeded'
      ? 'bg-amber-500'
      : currentProvider?.health.status === 'auth_error' || currentProvider?.health.status === 'error'
      ? 'bg-red-500'
      : 'bg-slate-400';

  const pickerContent = (
    <div className="flex flex-col min-h-0 flex-1">
      <div className="border-b border-slate-200/80 dark:border-white/[0.06] p-2.5 space-y-2 shrink-0">
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-slate-400" />
          <input
            type="search"
            value={query}
            maxLength={80}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.modelSelector.searchPlaceholder}
            className="w-full h-8 rounded-md border border-slate-200/90 dark:border-white/[0.08] bg-white/85 dark:bg-slate-950/75 pl-8 pr-14 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <span className="pointer-events-none absolute right-2.5">
            <CharCounter current={query.length} max={80} />
          </span>
        </div>

        {/* Active provider health & quota quick-check bar */}
        {currentProvider && onTestProvider && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/70 dark:border-white/[0.06] bg-slate-50/70 dark:bg-slate-900/50 px-2.5 py-1.5">
            <div className="flex items-center gap-1.5 min-w-0 text-[11px]">
              {renderStatusIcon(
                currentProvider.health.status,
                testingAll || testingId === currentProvider.id
              )}
              <span className={`truncate ${healthMeta?.textClass || 'text-slate-500'}`}>
                {healthMeta?.label}
                {currentProvider.health.latencyMs ? ` · ${currentProvider.health.latencyMs}ms` : ''}
                {currentProvider.health.quotaRemaining
                  ? ` · ${currentProvider.health.quotaRemaining}`
                  : ''}
              </span>
            </div>
            <button
              type="button"
              disabled={testingAll || Boolean(testingId)}
              onClick={handleTestCurrentOrAll}
              className="btn-glass h-6 px-2 text-[11px] shrink-0"
              title={t.modelSelector.testTooltip}
            >
              <Activity
                className={`h-3 w-3 ${
                  testingAll || testingId === currentProvider.id ? 'animate-spin' : ''
                }`}
              />
              <span>
                {testingAll || testingId === currentProvider.id
                  ? t.settings.testing
                  : t.shell.checkAndQuota}
              </span>
            </button>
          </div>
        )}

        {activeProviders.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            <button
              type="button"
              onClick={() => setProviderFilter('all')}
              className={`rounded-md px-2 py-1 text-[11px] font-normal transition-colors whitespace-nowrap shrink-0 ${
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
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-normal transition-colors whitespace-nowrap shrink-0 ${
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

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-2.5">
        {filteredGroups.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {t.modelSelector.emptySearch} &ldquo;{query}&rdquo;.
          </div>
        ) : (
          filteredGroups.map(({ provider, def, models }) => {
            const pHealth = getHealthMeta(provider.health.status, locale);
            const isTesting = testingId === provider.id || (testingAll && currentProvider?.id === provider.id);
            return (
              <div key={provider.id} className="space-y-1">
                <div className="flex items-center justify-between gap-2 px-1.5 py-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <ProviderBadge
                      kind="ai"
                      providerKey={provider.definitionKey}
                      display="both"
                      size="sm"
                      customName={provider.name}
                    />
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`inline-flex items-center gap-1 text-[11px] ${pHealth.textClass}`}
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
                        className="btn-glass h-6 w-6 p-0"
                        title={t.modelSelector.testTooltip}
                        aria-label={provider.name}
                      >
                        <RefreshCw className={`h-3 w-3 ${isTesting ? 'animate-spin' : ''}`} />
                      </button>
                    )}
                  </div>
                </div>

                {provider.health.status === 'quota_exceeded' && (
                  <p className="mx-1.5 rounded-md bg-amber-50 dark:bg-amber-950/50 px-2 py-1 text-[11px] text-amber-800 dark:text-amber-300">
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
                        className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                          isSelected
                            ? 'bg-blue-50/90 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                            : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-mono-tabular text-xs truncate">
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
        <div className="border-t border-slate-200/80 dark:border-white/[0.06] p-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenManage();
            }}
            className="btn-glass-ghost w-full h-7 text-blue-600 dark:text-blue-400"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>{t.modelSelector.manageLink}</span>
          </button>
        </div>
      )}
    </div>
  );

  if (mobileIconOnly) {
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn-glass relative h-8 w-8 p-0"
          aria-label={t.modelSelector.mobileTitle}
          title={currentModel ? `${currentModel} (${healthMeta?.label || ''})` : t.modelSelector.mobileTitle}
        >
          {currentProvider ? (
            <ProviderBadge
              kind="ai"
              providerKey={currentProvider.definitionKey}
              display="icon"
              size="sm"
            />
          ) : (
            <Cpu className="h-3.5 w-3.5" />
          )}
          <span
            className={`absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${statusDotClass}`}
          />
        </button>

        <Slideover
          open={open}
          onClose={() => setOpen(false)}
          title={t.modelSelector.mobileTitle}
          subtitle={currentModel ? `${currentProvider?.name || ''} · ${currentModel}` : undefined}
          widthClass="sm:max-w-md"
        >
          <div className="flex flex-col min-h-0 h-full -mx-4 -my-3.5">
            {pickerContent}
          </div>
        </Slideover>
      </>
    );
  }

  return (
    <RadixPopover open={open} onOpenChange={setOpen}>
      <RadixPopoverTrigger asChild>
        <button
          type="button"
          aria-expanded={open}
          className={`flex items-center justify-between gap-2 rounded-md border border-slate-200/90 dark:border-white/[0.08] bg-white/85 dark:bg-slate-900/75 text-left hover:border-blue-400/70 dark:hover:border-blue-500/70 transition-colors ${
            compact ? 'h-8 px-2.5 max-w-[220px]' : 'w-full px-3 py-2'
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
                  <span className="font-mono-tabular text-xs font-normal text-slate-900 dark:text-slate-100 truncate">
                    {currentModel}
                  </span>
                  {renderStatusIcon(
                    currentProvider.health.status,
                    testingAll || testingId === currentProvider.id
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
      </RadixPopoverTrigger>

      <RadixPopoverContent
        align={align === 'right' ? 'end' : 'start'}
        className="w-[min(calc(100vw-1.5rem),24rem)] p-0 overflow-hidden"
      >
        <div className="flex flex-col max-h-[min(75dvh,440px)] min-h-0">
          {pickerContent}
        </div>
      </RadixPopoverContent>
    </RadixPopover>
  );
}
