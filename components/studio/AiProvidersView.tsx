'use client';

import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Cpu,
  DownloadCloud,
  ExternalLink,
  ListFilter,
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
import { runBatchPool } from '@tuanmjnh/tm-core';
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
import {
  fetchAiProviderModels,
  testAiProviderConnection,
} from '@/lib/providers/provider-client';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { ProviderBadge, getHealthMeta } from '@/components/providers/ProviderBadge';
import { BentoCard, BasePage, CompactButton, PageHeader } from '@/components/ui/BasePage';
import { TextInput } from '@/components/ui/FormControls';
import { ConfirmModal, DropdownActions, Modal, Slideover } from '@/components/ui/Overlays';
import { AiPresetsManager } from '@/components/ai/AiPresetsManager';
import { AiTransferModal } from '@/components/studio/ai/AiTransferModal';
import { ChromeAiStatusCard } from '@/components/studio/ai/ChromeAiStatusCard';

interface AiProvidersViewProps {
  aiProviders: UserAiProvider[];
  onDataChanged: () => Promise<void>;
  onTestAiProvider: (provider: UserAiProvider) => Promise<void>;
  embedded?: boolean;
}

interface ModelsModalContext {
  mode: 'form' | 'provider';
  providerId?: string;
  providerName: string;
  definitionKey: string;
  baseUrl: string;
  overrideSecret?: string;
  models: string[];
  selectedModel: string;
}

function dedupeModels(list: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const clean = raw.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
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
    models: string[];
    selectedModel: string;
    sessionSecret: string;
    isActive: boolean;
    isDefault: boolean;
  }>({
    id: null,
    definitionKey: 'openai',
    name: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    models: ['gpt-4o-mini', 'gpt-4.1'],
    selectedModel: 'gpt-4o-mini',
    sessionSecret: '',
    isActive: true,
    isDefault: false,
  });
  const [formLoadStatus, setFormLoadStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);
  const [loadingFormConfig, setLoadingFormConfig] = useState(false);

  const [modelsModal, setModelsModal] = useState<ModelsModalContext | null>(null);
  const [modelSearch, setModelSearch] = useState('');
  const [newModelInput, setNewModelInput] = useState('');
  const [loadingModalConfig, setLoadingModalConfig] = useState(false);
  const [testingModalModel, setTestingModalModel] = useState(false);
  const [modalLoadStatus, setModalLoadStatus] = useState<{
    kind: 'ok' | 'error';
    message: string;
  } | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);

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

  const filteredModalModels = useMemo(() => {
    if (!modelsModal) return [];
    const q = modelSearch.trim().toLowerCase();
    if (!q) return modelsModal.models;
    return modelsModal.models.filter((m) => m.toLowerCase().includes(q));
  }, [modelsModal, modelSearch]);

  const openAddAiDrawer = (presetKey = 'openai') => {
    const def = getAiDefinition(presetKey);
    const initialModels = dedupeModels(def.sampleModels.length > 0 ? def.sampleModels : ['default']);
    setAiCatalogSearch('');
    setFormLoadStatus(null);
    setAiForm({
      id: null,
      definitionKey: def.key,
      name: def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      models: initialModels,
      selectedModel: initialModels[0] || '',
      sessionSecret: '',
      isActive: true,
      isDefault: false,
    });
    setAiDrawerOpen(true);
  };

  const openEditAiDrawer = (provider: UserAiProvider) => {
    const initialModels = dedupeModels(
      provider.models.length > 0 ? provider.models : [provider.selectedModel || 'default']
    );
    setAiCatalogSearch('');
    setFormLoadStatus(null);
    setAiForm({
      id: provider.id,
      definitionKey: provider.definitionKey,
      name: provider.name,
      baseUrl: provider.baseUrl,
      models: initialModels,
      selectedModel: initialModels.includes(provider.selectedModel)
        ? provider.selectedModel
        : initialModels[0] || '',
      sessionSecret: '',
      isActive: provider.isActive,
      isDefault: provider.isDefault,
    });
    setAiDrawerOpen(true);
  };

  const handleSelectAiDef = (key: string) => {
    const def = getAiDefinition(key);
    const sampleModels = dedupeModels(def.sampleModels.length > 0 ? def.sampleModels : ['default']);
    setFormLoadStatus(null);
    setAiForm((prev) => ({
      ...prev,
      definitionKey: def.key,
      name: prev.id ? prev.name : def.name,
      baseUrl: def.key === 'google_ai' ? '/api/v1/ai/tasks' : def.baseUrlDefault,
      models: sampleModels,
      selectedModel: sampleModels[0] || '',
    }));
  };

  const buildTempProviderForFetch = (ctx: {
    id?: string | null;
    definitionKey: string;
    name: string;
    baseUrl: string;
    models: string[];
    selectedModel: string;
  }): UserAiProvider => {
    const def = getAiDefinition(ctx.definitionKey);
    const resolvedBase =
      def.adapterType === 'google_gemini_server'
        ? '/api/v1/ai/tasks'
        : ctx.baseUrl.trim() || def.baseUrlDefault;
    const now = new Date().toISOString();
    return {
      id: ctx.id || `temp-${def.key}`,
      definitionKey: def.key,
      name: ctx.name || def.name,
      adapterType: def.adapterType,
      baseUrl: resolvedBase,
      mode: def.isLocalOnly || isLoopbackUrl(resolvedBase) ? 'browser_local' : 'server',
      isActive: true,
      isDefault: false,
      hasKeyConfigured: true,
      models: ctx.models,
      selectedModel: ctx.selectedModel,
      capabilities: def.capabilitiesSupported,
      health: { status: 'idle' },
      createdAt: now,
      updatedAt: now,
    };
  };

  const handleLoadConfigInForm = async () => {
    setLoadingFormConfig(true);
    setFormLoadStatus(null);
    try {
      const tempProvider = buildTempProviderForFetch({
        id: aiForm.id,
        definitionKey: aiForm.definitionKey,
        name: aiForm.name,
        baseUrl: aiForm.baseUrl,
        models: aiForm.models,
        selectedModel: aiForm.selectedModel,
      });
      const secretOverride = aiForm.sessionSecret.trim() || undefined;
      const res = await fetchAiProviderModels(tempProvider, secretOverride);

      if (res.status === 'healthy' && res.models && res.models.length > 0) {
        const fetched = dedupeModels(res.models);
        setAiForm((prev) => ({
          ...prev,
          models: fetched,
          selectedModel: fetched.includes(prev.selectedModel) ? prev.selectedModel : fetched[0],
        }));
        setFormLoadStatus({
          kind: 'ok',
          message: t.aiPage.loadConfigSuccess
            .replace('{count}', String(fetched.length))
            .replace('{ms}', String(res.latencyMs)),
        });
      } else if (res.status === 'healthy') {
        setFormLoadStatus({
          kind: 'ok',
          message: t.aiPage.loadConfigNoModels,
        });
      } else {
        setFormLoadStatus({
          kind: 'error',
          message: res.message || t.aiPage.loadConfigFailed,
        });
      }
    } catch {
      setFormLoadStatus({
        kind: 'error',
        message: t.aiPage.loadConfigFailed,
      });
    } finally {
      setLoadingFormConfig(false);
    }
  };

  const openModelsModalFromForm = () => {
    setModelSearch('');
    setNewModelInput('');
    setModalLoadStatus(null);
    setModelsModal({
      mode: 'form',
      providerId: aiForm.id || undefined,
      providerName: aiForm.name || getAiDefinition(aiForm.definitionKey).name,
      definitionKey: aiForm.definitionKey,
      baseUrl: aiForm.baseUrl,
      overrideSecret: aiForm.sessionSecret.trim() || undefined,
      models: [...aiForm.models],
      selectedModel: aiForm.selectedModel || aiForm.models[0] || '',
    });
  };

  const openModelsModalForProvider = (provider: UserAiProvider) => {
    setModelSearch('');
    setNewModelInput('');
    setModalLoadStatus(null);
    const list = dedupeModels(
      provider.models.length > 0 ? provider.models : [provider.selectedModel || 'default']
    );
    setModelsModal({
      mode: 'provider',
      providerId: provider.id,
      providerName: provider.name,
      definitionKey: provider.definitionKey,
      baseUrl: provider.baseUrl,
      models: list,
      selectedModel: list.includes(provider.selectedModel) ? provider.selectedModel : list[0] || '',
    });
  };

  const handleLoadConfigInModal = async () => {
    if (!modelsModal) return;
    setLoadingModalConfig(true);
    setModalLoadStatus(null);
    try {
      const tempProvider = buildTempProviderForFetch({
        id: modelsModal.providerId,
        definitionKey: modelsModal.definitionKey,
        name: modelsModal.providerName,
        baseUrl: modelsModal.baseUrl,
        models: modelsModal.models,
        selectedModel: modelsModal.selectedModel,
      });
      const res = await fetchAiProviderModels(tempProvider, modelsModal.overrideSecret);

      if (res.status === 'healthy' && res.models && res.models.length > 0) {
        const fetched = dedupeModels(res.models);
        setModelsModal((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            models: fetched,
            selectedModel: fetched.includes(prev.selectedModel) ? prev.selectedModel : fetched[0],
          };
        });
        setModalLoadStatus({
          kind: 'ok',
          message: t.aiPage.loadConfigSuccess
            .replace('{count}', String(fetched.length))
            .replace('{ms}', String(res.latencyMs)),
        });
      } else if (res.status === 'healthy') {
        setModalLoadStatus({
          kind: 'ok',
          message: t.aiPage.loadConfigNoModels,
        });
      } else {
        setModalLoadStatus({
          kind: 'error',
          message: res.message || t.aiPage.loadConfigFailed,
        });
      }
    } catch {
      setModalLoadStatus({
        kind: 'error',
        message: t.aiPage.loadConfigFailed,
      });
    } finally {
      setLoadingModalConfig(false);
    }
  };

  const handleTestSelectedModelInModal = async () => {
    if (!modelsModal || !modelsModal.selectedModel) return;
    setTestingModalModel(true);
    setModalLoadStatus(null);
    try {
      const tempProvider = buildTempProviderForFetch({
        id: modelsModal.providerId,
        definitionKey: modelsModal.definitionKey,
        name: modelsModal.providerName,
        baseUrl: modelsModal.baseUrl,
        models: modelsModal.models,
        selectedModel: modelsModal.selectedModel,
      });
      const res = await testAiProviderConnection(tempProvider, modelsModal.overrideSecret);
      setModalLoadStatus({
        kind: res.status === 'healthy' ? 'ok' : 'error',
        message: res.message,
      });
    } catch {
      setModalLoadStatus({
        kind: 'error',
        message: t.aiPage.loadConfigFailed,
      });
    } finally {
      setTestingModalModel(false);
    }
  };

  const handleAddCustomModelInModal = () => {
    if (!modelsModal || !newModelInput.trim()) return;
    const added = newModelInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (added.length === 0) return;

    setModelsModal((prev) => {
      if (!prev) return null;
      const merged = dedupeModels([...added, ...prev.models]);
      return {
        ...prev,
        models: merged,
        selectedModel: prev.selectedModel || merged[0] || '',
      };
    });
    setNewModelInput('');
  };

  const handleRemoveModelInModal = (modelId: string) => {
    setModelsModal((prev) => {
      if (!prev || prev.models.length <= 1) return prev;
      const nextModels = prev.models.filter((m) => m !== modelId);
      const nextSelected =
        prev.selectedModel === modelId ? nextModels[0] || '' : prev.selectedModel;
      return {
        ...prev,
        models: nextModels,
        selectedModel: nextSelected,
      };
    });
  };

  const handleConfirmModelsModal = async () => {
    if (!modelsModal) return;
    const finalModels = dedupeModels(modelsModal.models);
    const safeModels = finalModels.length > 0 ? finalModels : ['default'];
    const safeSelected = safeModels.includes(modelsModal.selectedModel)
      ? modelsModal.selectedModel
      : safeModels[0];

    if (modelsModal.mode === 'form') {
      setAiForm((prev) => ({
        ...prev,
        models: safeModels,
        selectedModel: safeSelected,
      }));
      setModelsModal(null);
      return;
    }

    if (modelsModal.providerId) {
      const target = aiProviders.find((p) => p.id === modelsModal.providerId);
      if (target) {
        await saveAiProvider({
          ...target,
          models: safeModels,
          selectedModel: safeSelected,
        });
        await onDataChanged();
        setStatusBanner(t.shell.savedAiBanner.replace('{name}', target.name));
      }
    }
    setModelsModal(null);
  };

  const handleSaveAiForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const def = getAiDefinition(aiForm.definitionKey);
    const id = aiForm.id || `ai-${def.key}-${crypto.randomUUID().slice(0, 8)}`;
    const cleaned = dedupeModels(aiForm.models);
    const finalModels =
      cleaned.length > 0 ? cleaned : def.sampleModels.length > 0 ? def.sampleModels : ['default'];
    const selected = finalModels.includes(aiForm.selectedModel)
      ? aiForm.selectedModel
      : finalModels[0];

    if (
      def.adapterType !== 'google_gemini_server' &&
      def.adapterType !== 'chrome_local' &&
      aiForm.sessionSecret.trim()
    ) {
      setSessionSecret(id, aiForm.sessionSecret.trim());
    }

    const existing = aiProviders.find((p) => p.id === id);
    const now = new Date().toISOString();
    const baseUrl =
      def.adapterType === 'google_gemini_server'
        ? '/api/v1/ai/tasks'
        : def.adapterType === 'chrome_local'
        ? 'chrome://ai'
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
        def.adapterType === 'google_gemini_server' || def.adapterType === 'chrome_local'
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
      const poolItems = aiProviders
        .filter((x) => x.isActive)
        .map((provider) => ({
          id: provider.id,
          status: 'waiting' as const,
          retry: 0,
          provider,
        }));
      await runBatchPool(poolItems, {
        concurrency: () => 3,
        pauseMs: () => 0,
        maxRetry: () => 0,
        isPaused: () => false,
        isStopping: () => false,
        run: async (item) => {
          await onTestAiProvider(item.provider);
        },
      });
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

  const content = (
    <>
      {!embedded ? (
        <PageHeader
          title={t.aiPage.title}
          subtitle={t.aiPage.subtitle}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <CompactButton
                type="button"
                variant="secondary"
                size="md"
                onClick={() => setTransferModalOpen(true)}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                <span>{locale === 'en' ? 'Import / Export' : 'Nhập / Xuất'}</span>
              </CompactButton>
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
          <div className="min-w-0 flex-1 basis-[200px]">
            <h2 className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {t.aiPage.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{t.aiPage.subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CompactButton
              type="button"
              variant="secondary"
              size="md"
              onClick={() => setTransferModalOpen(true)}
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
              <span>{locale === 'en' ? 'Import / Export' : 'Nhập / Xuất'}</span>
            </CompactButton>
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

      {/* Chrome Built-in AI On-Device Readiness & Model Downloader */}
      <ChromeAiStatusCard aiProviders={aiProviders} onDataChanged={onDataChanged} />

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
              className={`glass-surface rounded-lg p-4 min-w-0 flex flex-col gap-3 transition-opacity ${
                provider.isActive ? '' : 'opacity-60'
              }`}
            >
              <div className="space-y-3 min-w-0">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                    <ProviderBadge
                      kind="ai"
                      providerKey={provider.definitionKey}
                      display="icon"
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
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

                  <div className="shrink-0">
                    <DropdownActions
                      label={`${t.common.actions} ${provider.name}`}
                      items={[
                        {
                          id: 'models',
                          label: t.aiPage.manageModelsBtn,
                          icon: ListFilter,
                          onClick: () => openModelsModalForProvider(provider),
                        },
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
                </div>

                <div className="flex flex-col gap-1.5 text-xs text-slate-600 dark:text-slate-400 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <button
                      type="button"
                      onClick={() => openModelsModalForProvider(provider)}
                      className="btn-glass h-7 px-2 font-mono-tabular text-[11px] max-w-full min-w-0"
                      title={t.aiPage.manageModelsBtn}
                    >
                      <ListFilter className="h-3 w-3 text-blue-600 dark:text-blue-400 shrink-0" />
                      <span className="truncate min-w-0 text-slate-800 dark:text-slate-200">
                        {provider.selectedModel}
                      </span>
                      <span className="text-slate-400 shrink-0">·</span>
                      <span className="shrink-0">
                        {provider.models.length} {t.settings.modelsUnit}
                      </span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>
                      {provider.mode === 'browser_local' && !provider.baseUrl.startsWith('/')
                        ? t.settings.browserDirect
                        : t.settings.viaServer}
                    </span>
                    <span aria-hidden="true">·</span>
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
                </div>

                <div className="flex items-start gap-2 rounded-md bg-slate-100/80 dark:bg-slate-800/70 px-3 py-2.5 text-xs">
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
                    <p className={`font-medium break-words ${health.textClass}`}>
                      {health.label}
                      {provider.health.latencyMs ? ` · ${provider.health.latencyMs} ms` : ''}
                      {provider.health.quotaRemaining
                        ? ` · ${t.modelSelector.remaining}: ${provider.health.quotaRemaining}`
                        : ''}
                    </p>
                    {provider.health.message && (
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 break-words">
                        {provider.health.message}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Centralized AI Prompt Presets Library */}
      <AiPresetsManager />

      {/* Add / Edit AI Provider Slideover (temporarily steps aside while Models Modal is open so Radix focus/scroll never conflicts) */}
      <Slideover
        open={aiDrawerOpen && !modelsModal}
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
                      className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-xs font-normal transition-colors ${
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
              label={t.aiPage.baseUrlLabel}
              value={aiForm.baseUrl}
              maxLength={200}
              disabled={
                currentAiDef.adapterType === 'google_gemini_server' ||
                currentAiDef.adapterType === 'chrome_local'
              }
              onChange={(e) => setAiForm((p) => ({ ...p, baseUrl: e.target.value }))}
            />
          </div>

          {currentAiDef.adapterType !== 'google_gemini_server' &&
            currentAiDef.adapterType !== 'chrome_local' && (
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

          {/* Unified Default Model & Model List Section + Load Config */}
          <div className="space-y-2.5 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/70 dark:bg-slate-900/50 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {t.aiPage.defaultModelLabel}
                </p>
                <p className="mt-0.5 text-xs font-mono-tabular text-blue-700 dark:text-blue-300 truncate">
                  {aiForm.selectedModel || aiForm.models[0] || '—'}
                  <span className="text-slate-400 font-sans ml-1.5">
                    ({aiForm.models.length} {t.settings.modelsUnit})
                  </span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={loadingFormConfig}
                  onClick={handleLoadConfigInForm}
                  className="btn-glass h-7 px-2.5 disabled:opacity-50"
                >
                  {loadingFormConfig ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {loadingFormConfig ? t.aiPage.loadingConfig : t.aiPage.loadConfigBtn}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={openModelsModalFromForm}
                  className="btn-glass-primary h-7 px-2.5"
                >
                  <ListFilter className="h-3.5 w-3.5" />
                  <span>{t.aiPage.manageModelsBtn}</span>
                </button>
              </div>
            </div>

            {formLoadStatus && (
              <p
                className={`text-[11px] flex items-center gap-1.5 ${
                  formLoadStatus.kind === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {formLoadStatus.kind === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{formLoadStatus.message}</span>
              </p>
            )}
          </div>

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

      {/* UNIFIED MODELS & DEFAULT SELECTION MODAL (Bounded scroll + Load Config) */}
      <Modal
        open={Boolean(modelsModal)}
        onClose={() => setModelsModal(null)}
        title={
          modelsModal
            ? `${t.aiPage.modelsModalTitle} · ${modelsModal.providerName}`
            : t.aiPage.modelsModalTitle
        }
        subtitle={t.aiPage.modelsModalSub}
        maxWidthClass="max-w-lg"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 truncate">
              {modelsModal
                ? t.aiPage.modelsCountSummary
                    .replace('{shown}', String(filteredModalModels.length))
                    .replace('{total}', String(modelsModal.models.length))
                : ''}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setModelsModal(null)}
                className="btn-glass h-8 px-3"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={handleConfirmModelsModal}
                className="btn-glass-primary h-8 px-3"
              >
                {t.common.save}
              </button>
            </div>
          </div>
        }
      >
        {modelsModal && (
          <div className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <TextInput
                type="search"
                value={modelSearch}
                maxLength={100}
                showCount={false}
                onChange={(e) => setModelSearch(e.target.value)}
                placeholder={t.aiPage.searchModelsPh}
                leftIcon={<Search className="h-3.5 w-3.5" />}
                containerClassName="flex-1"
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={loadingModalConfig || testingModalModel}
                  onClick={handleLoadConfigInModal}
                  className="btn-glass h-8 px-2.5 shrink-0 disabled:opacity-50"
                >
                  {loadingModalConfig ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <DownloadCloud className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {loadingModalConfig ? t.aiPage.loadingConfig : t.aiPage.loadConfigBtn}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={testingModalModel || loadingModalConfig || !modelsModal.selectedModel}
                  onClick={handleTestSelectedModelInModal}
                  className="btn-glass h-8 px-2.5 shrink-0 disabled:opacity-50"
                  title={modelsModal.selectedModel}
                >
                  {testingModalModel ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>{t.settings.testBtn}</span>
                </button>
              </div>
            </div>

            {modalLoadStatus && (
              <div
                className={`flex items-center gap-2 rounded-md border px-3 py-2 text-xs ${
                  modalLoadStatus.kind === 'ok'
                    ? 'border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                    : 'border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 text-red-700 dark:text-red-300'
                }`}
              >
                {modalLoadStatus.kind === 'ok' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <XCircle className="h-3.5 w-3.5 shrink-0" />
                )}
                <span>{modalLoadStatus.message}</span>
              </div>
            )}

            <div className="flex items-center gap-2">
              <TextInput
                type="text"
                value={newModelInput}
                maxLength={160}
                showCount={false}
                onChange={(e) => setNewModelInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddCustomModelInModal();
                  }
                }}
                placeholder={t.aiPage.addModelPh}
                containerClassName="flex-1"
                className="font-mono-tabular"
              />
              <button
                type="button"
                disabled={!newModelInput.trim()}
                onClick={handleAddCustomModelInModal}
                className="btn-glass h-8 px-3 shrink-0 disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t.aiPage.addModelBtn}</span>
              </button>
            </div>

            <div className="max-h-[320px] overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-800/70 rounded-lg border border-slate-200/80 dark:border-slate-800/80 bg-white/60 dark:bg-slate-950/50">
              {filteredModalModels.length === 0 ? (
                <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  {t.aiPage.noModelsMatch}
                </p>
              ) : (
                filteredModalModels.map((modelId) => {
                  const isDefaultModel = modelsModal.selectedModel === modelId;
                  return (
                    <div
                      key={modelId}
                      className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                        isDefaultModel
                          ? 'bg-blue-50/80 dark:bg-blue-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-900/70'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setModelsModal((prev) =>
                            prev ? { ...prev, selectedModel: modelId } : null
                          )
                        }
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                        title={t.aiPage.clickToSetDefault}
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                            isDefaultModel
                              ? 'border-blue-600 bg-blue-600 text-white'
                              : 'border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          {isDefaultModel && <Check className="h-2.5 w-2.5" />}
                        </span>
                        <span className="font-mono-tabular truncate text-slate-900 dark:text-slate-100">
                          {modelId}
                        </span>
                        {isDefaultModel && (
                          <span className="shrink-0 rounded-md bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
                            {t.common.defaultBadge}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={modelsModal.models.length <= 1}
                        onClick={() => handleRemoveModelInModal(modelId)}
                        className="rounded-md p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-25 shrink-0"
                        aria-label={t.common.delete}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}
      </Modal>

      <AiTransferModal
        open={transferModalOpen}
        onClose={() => setTransferModalOpen(false)}
        aiProviders={aiProviders}
        onImported={async (msg) => {
          await onDataChanged();
          setStatusBanner(msg);
        }}
      />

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
