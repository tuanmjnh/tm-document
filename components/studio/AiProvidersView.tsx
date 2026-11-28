'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Loader2,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Star,
  Trash2,
  XCircle,
} from 'lucide-react';
import {
  AI_PROVIDER_DEFINITIONS,
  TM_AI_PROVIDERS,
  getAiDefinition,
  getTmAiProviderInfo,
  isLoopbackUrl,
  type UserAiProvider,
} from '@/shared/providers/catalog';
import { deleteAiProvider, saveAiProvider, setDefaultAiProvider } from '@/lib/cache/offline-db';
import {
  deleteSessionSecret,
  hasSessionSecret,
  setSessionSecret,
} from '@/lib/providers/session-vault';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { BentoCard, BasePage, CompactButton, PageHeader } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';
import { ConfirmModal, DropdownActions, Slideover } from '@/components/ui/Overlays';
import { AppSelect } from '@/components/ui/select';

interface AiProvidersViewProps {
  aiProviders: UserAiProvider[];
  onDataChanged: () => Promise<void>;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  embedded?: boolean;
}

export function AiProvidersView({
  aiProviders,
  onDataChanged,
  onTestAiProvider,
  embedded = false,
}: AiProvidersViewProps) {
  const { t, locale } = useI18n();
  const [aiQuery, setAiQuery] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testingAllAi, setTestingAllAi] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiCatalogSearch, setAiCatalogSearch] = useState('');
  const [aiForm, setAiForm] = useState<{
    id: string | null;
    definitionKey: string;
    name: string;
    baseUrl: string;
    modelsCsv: string;
    selectedModel: string;
    sessionSecret: string;
    isActive: boolean;
    isDefault: boolean;
  }>({
    id: null,
    definitionKey: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    modelsCsv: 'gpt-4o-mini, gpt-4.1',
    selectedModel: 'gpt-4o-mini',
    sessionSecret: '',
    isActive: true,
    isDefault: false,
  });

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const filteredAiProviders = useMemo(() => {
    const q = aiQuery.trim().toLowerCase();
    if (!q) return aiProviders;
    return aiProviders.filter((p) => {
      const def = getAiDefinition(p.definitionKey);
      return (
        p.name.toLowerCase().includes(q) ||
        def.name.toLowerCase().includes(q) ||
        p.baseUrl.toLowerCase().includes(q) ||
        p.models.some((m) => m.toLowerCase().includes(q))
      );
    });
  }, [aiProviders, aiQuery]);

  const mergedCatalogDefs = useMemo(() => {
    const knownKeys = new Set(AI_PROVIDER_DEFINITIONS.map((d) => d.key));
    const extras = TM_AI_PROVIDERS.filter((info) => !knownKeys.has(info.key)).map((info) =>
      getAiDefinition(info.key)
    );
    return [...AI_PROVIDER_DEFINITIONS, ...extras];
  }, []);

  const filteredCatalogDefs = useMemo(() => {
    const q = aiCatalogSearch.trim().toLowerCase();
    if (!q) return mergedCatalogDefs;
    return mergedCatalogDefs.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.shortLabel.toLowerCase().includes(q) ||
        d.key.toLowerCase().includes(q)
    );
  }, [aiCatalogSearch, mergedCatalogDefs]);

  const openAddAiDrawer = (presetKey = 'openai') => {
    const def = getAiDefinition(presetKey);
    setAiCatalogSearch('');
    setAiForm({
      id: null,
      definitionKey: def.key,
      name: def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      modelsCsv: def.sampleModels.join(', '),
      selectedModel: def.sampleModels[0] || '',
      sessionSecret: '',
      isActive: true,
      isDefault: false,
    });
    setAiDrawerOpen(true);
  };

  const openEditAiDrawer = (provider: UserAiProvider) => {
    setAiCatalogSearch('');
    setAiForm({
      id: provider.id,
      definitionKey: provider.definitionKey,
      name: provider.name,
      baseUrl: provider.baseUrl,
      modelsCsv: provider.models.join(', '),
      selectedModel: provider.selectedModel,
      sessionSecret: '',
      isActive: provider.isActive,
      isDefault: provider.isDefault,
    });
    setAiDrawerOpen(true);
  };

  const handleSelectAiDef = (key: string) => {
    const def = getAiDefinition(key);
    setAiForm((prev) => ({
      ...prev,
      definitionKey: def.key,
      name: prev.id ? prev.name : def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      modelsCsv: def.sampleModels.join(', '),
      selectedModel: def.sampleModels[0] || '',
    }));
  };

  const handleSaveAiForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const def = getAiDefinition(aiForm.definitionKey);
    const id = aiForm.id || `ai-${def.key}-${crypto.randomUUID().slice(0, 8)}`;
    const models = aiForm.modelsCsv
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const finalModels =
      models.length > 0 ? models : def.sampleModels.length > 0 ? def.sampleModels : ['default'];
    const selected = finalModels.includes(aiForm.selectedModel)
      ? aiForm.selectedModel
      : finalModels[0];

    if (def.adapterType !== 'google_gemini_server' && aiForm.sessionSecret.trim()) {
      setSessionSecret(id, aiForm.sessionSecret.trim());
    }

    const existing = aiProviders.find((p) => p.id === id);
    const now = new Date().toISOString();
    const baseUrl =
      def.adapterType === 'google_gemini_server'
        ? '/api/v1/ai/tasks'
        : aiForm.baseUrl.trim() || def.baseUrlDefault;

    const record: UserAiProvider = {
      id,
      definitionKey: def.key,
      name: aiForm.name.trim() || def.name,
      adapterType: def.adapterType,
      baseUrl,
      mode: def.isLocalOnly || isLoopbackUrl(baseUrl) ? 'browser_local' : 'server',
      isActive: aiForm.isActive,
      isDefault: aiForm.isDefault,
      hasKeyConfigured:
        def.adapterType === 'google_gemini_server'
          ? true
          : !def.requiresKey || hasSessionSecret(id) || Boolean(aiForm.sessionSecret.trim()),
      models: finalModels,
      selectedModel: selected,
      capabilities: def.capabilitiesSupported,
      health: existing?.health || { status: 'idle' },
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };

    await saveAiProvider(record);
    await onDataChanged();
    setAiDrawerOpen(false);
    setStatusBanner(t.shell.savedAiBanner.replace('{name}', record.name));
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    deleteSessionSecret(deleteTarget.id);
    await deleteAiProvider(deleteTarget.id);
    await onDataChanged();
    setStatusBanner(t.shell.deletedBanner.replace('{name}', deleteTarget.name));
    setDeleteTarget(null);
  };

  const handleRunSingleAiTest = async (p: UserAiProvider) => {
    setTestingId(p.id);
    try {
      await onTestAiProvider(p);
    } finally {
      setTestingId(null);
    }
  };

  const handleRunAllAiTests = async () => {
    setTestingAllAi(true);
    try {
      for (const p of aiProviders.filter((x) => x.isActive)) {
        await onTestAiProvider(p);
      }
      setStatusBanner(t.shell.testedAllAiBanner);
    } finally {
      setTestingAllAi(false);
    }
  };

  const healthyAiCount = aiProviders.filter((p) => p.health.status === 'healthy').length;
  const quotaIssueCount = aiProviders.filter((p) => p.health.status === 'quota_exceeded').length;
  const totalModelsCount = aiProviders.reduce((acc, p) => acc + p.models.length, 0);
  const defaultAi = aiProviders.find((p) => p.isDefault);
  const currentAiDef = getAiDefinition(aiForm.definitionKey);
  const currentTmInfo = getTmAiProviderInfo(aiForm.definitionKey);
  const parsedModels = aiForm.modelsCsv
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);

  const content = (
    <>
      {!embedded ? (
        <PageHeader
          title={t.aiPage.title}
          subtitle={t.aiPage.subtitle}
          actions={
            <div className="flex items-center gap-2">
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                disabled={testingAllAi}
                onClick={handleRunAllAiTests}
              >
                <Activity className={`h-3.5 w-3.5 ${testingAllAi ? 'animate-spin' : ''}`} />
                <span>{testingAllAi ? t.settings.testing : t.settings.testAll}</span>
              </CompactButton>
              <CompactButton
                type="button"
                variant="primary"
                size="md"
                onClick={() => openAddAiDrawer('openai')}
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.settings.addAiBtn}</span>
              </CompactButton>
            </div>
          }
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {t.aiPage.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.aiPage.subtitle}</p>
          </div>
          <div className="flex items-center gap-2">
            <CompactButton
              type="button"
              variant="secondary"
              size="md"
              disabled={testingAllAi}
              onClick={handleRunAllAiTests}
            >
              <Activity className={`h-3.5 w-3.5 ${testingAllAi ? 'animate-spin' : ''}`} />
              <span>{testingAllAi ? t.settings.testing : t.settings.testAll}</span>
            </CompactButton>
            <CompactButton
              type="button"
              variant="primary"
              size="md"
              onClick={() => openAddAiDrawer('openai')}
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t.settings.addAiBtn}</span>
            </CompactButton>
          </div>
        </div>
      )}

      {statusBanner && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 dark:border-blue-800/60 bg-blue-50/80 dark:bg-blue-950/30 px-3.5 py-2.5 text-xs text-blue-800 dark:text-blue-200">
          <span>{statusBanner}</span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-blue-600 dark:text-blue-300 hover:underline shrink-0"
          >
            {t.common.close}
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <BentoCard
          className="lg:col-span-5"
          title={t.aiPage.defaultModelLabel}
          subtitle={defaultAi?.selectedModel || '—'}
          actions={<Cpu className="h-4 w-4 text-blue-600 dark:text-blue-400" />}
        >
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
            {defaultAi?.name || '—'}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {t.aiPage.catalogBadge.replace('{count}', String(mergedCatalogDefs.length))}
          </p>
        </BentoCard>

        <BentoCard
          className="lg:col-span-7"
          bodyClassName="grid grid-cols-2 sm:grid-cols-4 gap-3"
        >
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settings.configuredProviders}
            </p>
            <p className="mt-0.5 text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {aiProviders.length}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settings.totalModels}
            </p>
            <p className="mt-0.5 text-xl font-bold font-mono-tabular text-slate-900 dark:text-slate-100">
              {totalModelsCount}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settings.healthyCount}
            </p>
            <p className="mt-0.5 text-xl font-bold font-mono-tabular text-emerald-600 dark:text-emerald-400">
              {healthyAiCount}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.aiPage.quotaAlertLabel}
            </p>
            <p
              className={`mt-0.5 text-xl font-bold font-mono-tabular ${
                quotaIssueCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-900 dark:text-slate-100'
              }`}
            >
              {quotaIssueCount}
            </p>
          </div>
        </BentoCard>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <TextInput
          type="search"
          value={aiQuery}
          maxLength={80}
          onChange={(e) => setAiQuery(e.target.value)}
          placeholder={t.settings.searchAiPlaceholder}
          leftIcon={<Search className="h-3.5 w-3.5" />}
          containerClassName="flex-1 max-w-md"
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        {filteredAiProviders.map((provider) => {
          const def = getAiDefinition(provider.definitionKey);
          const health = getHealthMeta(provider.health.status, locale);
          const isTesting = testingId === provider.id;
          const sessionKeyLoaded =
            provider.adapterType === 'google_gemini_server' ||
            !def.requiresKey ||
            hasSessionSecret(provider.id);

          return (
            <div
              key={provider.id}
              className={`glass-surface rounded-lg p-4 flex flex-col justify-between gap-3 transition-opacity ${
                provider.isActive ? '' : 'opacity-60'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <ProviderBadge
                      kind="ai"
                      providerKey={provider.definitionKey}
                      display="icon"
                      size="md"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {provider.name}
                        </h3>
                        {provider.isDefault && (
                          <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 shrink-0">
                            · {t.common.defaultBadge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono-tabular">
                        {provider.baseUrl}
                      </p>
                    </div>
                  </div>

                  <DropdownActions
                    label={`${t.common.actions} ${provider.name}`}
                    items={[
                      {
                        id: 'test',
                        label: t.settings.testQuotaAction,
                        icon: RefreshCw,
                        disabled: isTesting,
                        onClick: () => handleRunSingleAiTest(provider),
                      },
                      {
                        id: 'default',
                        label: t.common.setDefault,
                        icon: Star,
                        disabled: provider.isDefault,
                        onClick: async () => {
                          await setDefaultAiProvider(provider.id);
                          await onDataChanged();
                        },
                      },
                      {
                        id: 'edit',
                        label: t.settings.editConfigAction,
                        icon: Pencil,
                        onClick: () => openEditAiDrawer(provider),
                      },
                      {
                        id: 'toggle',
                        label: provider.isActive
                          ? t.settings.disableProvider
                          : t.settings.enableProvider,
                        icon: Power,
                        onClick: async () => {
                          await saveAiProvider({ ...provider, isActive: !provider.isActive });
                          await onDataChanged();
                        },
                      },
                      {
                        id: 'delete',
                        label: t.settings.deleteProvider,
                        icon: Trash2,
                        danger: true,
                        disabled: aiProviders.length <= 1,
                        onClick: () => setDeleteTarget({ id: provider.id, name: provider.name }),
                      },
                    ]}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-mono-tabular text-slate-800 dark:text-slate-200">
                    {provider.selectedModel}
                  </span>
                  <span>·</span>
                  <span>{provider.models.length} models</span>
                  <span>·</span>
                  <span>
                    {provider.mode === 'browser_local'
                      ? t.settings.browserDirect
                      : t.settings.viaServer}
                  </span>
                  <span>·</span>
                  <span>
                    {provider.adapterType === 'google_gemini_server'
                      ? t.settings.serverKeySafe
                      : !def.requiresKey
                      ? t.settings.noKeyRequired
                      : sessionKeyLoaded
                      ? t.settings.sessionKeyLoaded
                      : t.settings.sessionKeyMissing}
                  </span>
                </div>

                <div className="flex items-start gap-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/70 px-3 py-2.5 text-xs">
                  {isTesting ? (
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0 mt-0.5" />
                  ) : provider.health.status === 'healthy' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  ) : provider.health.status === 'quota_exceeded' ? (
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  ) : provider.health.status === 'auth_error' ||
                    provider.health.status === 'error' ? (
                    <XCircle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <Activity className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className={`font-medium ${health.textClass}`}>
                      {health.label}
                      {provider.health.latencyMs ? ` · ${provider.health.latencyMs} ms` : ''}
                      {provider.health.quotaRemaining
                        ? ` · ${t.modelSelector.remaining}: ${provider.health.quotaRemaining}`
                        : ''}
                    </p>
                    {provider.health.message && (
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300">
                        {provider.health.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 pt-3">
                <CompactButton
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openEditAiDrawer(provider)}
                >
                  {t.settings.configModelsBtn}
                </CompactButton>
                <CompactButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={isTesting}
                  onClick={() => handleRunSingleAiTest(provider)}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                  <span>{t.settings.testBtn}</span>
                </CompactButton>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add / Edit AI Provider Slideover */}
      <Slideover
        open={aiDrawerOpen}
        onClose={() => setAiDrawerOpen(false)}
        title={aiForm.id ? t.aiPage.editDrawerTitle : t.aiPage.addDrawerTitle}
        subtitle={t.aiPage.drawerSubtitle}
        widthClass="sm:max-w-lg"
      >
        <form onSubmit={handleSaveAiForm} className="space-y-4">
          {!aiForm.id && (
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.aiPage.catalogLabel}
              </label>
              <TextInput
                type="search"
                value={aiCatalogSearch}
                maxLength={60}
                onChange={(e) => setAiCatalogSearch(e.target.value)}
                placeholder={t.aiPage.catalogSearchPlaceholder}
                leftIcon={<Search className="h-3.5 w-3.5" />}
              />
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-44 overflow-y-auto p-1">
                {filteredCatalogDefs.map((def) => {
                  const selected = aiForm.definitionKey === def.key;
                  return (
                    <button
                      key={def.key}
                      type="button"
                      onClick={() => handleSelectAiDef(def.key)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                        selected
                          ? 'border-blue-500 bg-blue-50/80 dark:bg-blue-950/40 text-blue-700 dark:text-blue-200'
                          : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <ProviderBadge kind="ai" providerKey={def.key} display="icon" size="sm" />
                      <span className="truncate">{def.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <TextInput
              label={t.aiPage.providerNameLabel}
              value={aiForm.name}
              maxLength={80}
              required
              onChange={(e) => setAiForm((p) => ({ ...p, name: e.target.value }))}
            />
            <TextInput
              label="Base URL"
              value={aiForm.baseUrl}
              maxLength={200}
              disabled={currentAiDef.adapterType === 'google_gemini_server'}
              onChange={(e) => setAiForm((p) => ({ ...p, baseUrl: e.target.value }))}
            />
          </div>

          <TextArea
            label={t.aiPage.modelsCsvLabel}
            value={aiForm.modelsCsv}
            maxLength={600}
            rows={2}
            onChange={(e) => setAiForm((p) => ({ ...p, modelsCsv: e.target.value }))}
          />

          {parsedModels.length > 0 && (
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t.aiPage.defaultModelLabel}
              </label>
              <AppSelect
                value={
                  parsedModels.includes(aiForm.selectedModel)
                    ? aiForm.selectedModel
                    : parsedModels[0]
                }
                onValueChange={(val) => setAiForm((p) => ({ ...p, selectedModel: val }))}
              >
                {parsedModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </AppSelect>
            </div>
          )}

          {currentAiDef.adapterType !== 'google_gemini_server' && (
            <TextInput
              label={t.aiPage.apiKeyLabel}
              type="password"
              value={aiForm.sessionSecret}
              maxLength={240}
              placeholder={
                aiForm.id && hasSessionSecret(aiForm.id)
                  ? t.aiPage.apiKeyKeepPlaceholder
                  : 'sk-...'
              }
              onChange={(e) => setAiForm((p) => ({ ...p, sessionSecret: e.target.value }))}
            />
          )}

          {(currentTmInfo?.docsUrl || currentAiDef.docsUrl) && (
            <a
              href={(currentTmInfo?.docsUrl || currentAiDef.docsUrl) as string}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 hover:underline"
            >
              <span>{t.aiPage.viewDocs}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          )}

          <div className="flex items-center gap-5 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={aiForm.isActive}
                onChange={(e) => setAiForm((p) => ({ ...p, isActive: e.target.checked }))}
                className="rounded border-slate-300"
              />
              <span>{t.aiPage.activeLabel}</span>
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={aiForm.isDefault}
                onChange={(e) => setAiForm((p) => ({ ...p, isDefault: e.target.checked }))}
                className="rounded border-slate-300"
              />
              <span>{t.aiPage.setDefaultLabel}</span>
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 pt-4">
            <CompactButton
              type="button"
              variant="secondary"
              onClick={() => setAiDrawerOpen(false)}
            >
              {t.common.cancel}
            </CompactButton>
            <CompactButton type="submit" variant="primary">
              {t.common.save}
            </CompactButton>
          </div>
        </form>
      </Slideover>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title={t.settings.deleteProvider}
        description={t.aiPage.deleteConfirm.replace('{name}', deleteTarget?.name || '')}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        variant="danger"
      />
    </>
  );

  if (embedded) {
    return <div className="space-y-4">{content}</div>;
  }

  return <BasePage className="gap-4">{content}</BasePage>;
}
