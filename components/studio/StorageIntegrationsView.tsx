'use client';

import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  HardDrive,
  KeyRound,
  Loader2,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Unlink,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  STORAGE_PROVIDER_DEFINITIONS,
  getStorageDefinition,
  normalizeStorageDriver,
  type StorageDriverType,
  type StorageProviderCategory,
  type StorageProviderDefinition,
  type UserStorageProvider,
} from '@/shared/providers/catalog';
import {
  deleteSessionSecret,
  getProviderCredentials,
  hasProviderCredentials,
  replaceProviderCredentials,
} from '@/lib/providers/session-vault';
import {
  deleteStorageProvider,
  saveStorageProvider,
  setDefaultStorageProvider,
} from '@/lib/cache/offline-db';
import { useI18n } from '@/lib/i18n/I18nProvider';
import { usePageOptions } from '@/lib/storage/page-options';
import { ProviderBadge } from '@/components/providers/ProviderBadge';
import { ConfirmModal, DropdownActions, Slideover } from '@/components/ui/Overlays';
import { CompactButton } from '@/components/ui/BasePage';
import { TextArea, TextInput } from '@/components/ui/FormControls';

type StorageFilterTab = 'all' | 'connected' | 'object_storage' | 'media_stock' | 'local_cloud';

interface StorageIntegrationsViewProps {
  isOnline: boolean;
  storageProviders: UserStorageProvider[];
  usedMb: string;
  quotaGb: string;
  onTestStorageProvider: (storage: UserStorageProvider) => Promise<void>;
  onDataChanged: () => Promise<void>;
  onStatusMessage: (msg: string) => void;
}

interface StorageCatalogEntry {
  key: string;
  def: StorageProviderDefinition;
  saved: UserStorageProvider | null;
  isExtraInstance: boolean;
}

interface DrawerFormState {
  id: string | null;
  driver: StorageDriverType;
  name: string;
  bucket: string;
  endpoint: string;
  region: string;
  publicUrl: string;
  accountLabel: string;
  maxQuotaMb: number;
  isActive: boolean;
  isDefault: boolean;
  fields: Record<string, string>;
  hasStoredSecrets: boolean;
  quickConnectMode: boolean;
  quickConnectRaw: string;
  testAfterSave: boolean;
}

function parseQuickConnectInput(
  driver: StorageDriverType,
  raw: string
): Partial<{
  endpoint: string;
  bucket: string;
  region: string;
  publicUrl: string;
  accountLabel: string;
  fields: Record<string, string>;
}> {
  const trimmed = raw.trim();
  if (!trimmed) return {};

  const outFields: Record<string, string> = {};
  const result: Partial<{
    endpoint: string;
    bucket: string;
    region: string;
    publicUrl: string;
    accountLabel: string;
    fields: Record<string, string>;
  }> = { fields: outFields };

  // Cloudinary URI: cloudinary://<api_key>:<api_secret>@<cloud_name>
  const cloudinaryMatch = trimmed.match(/cloudinary:\/\/([^:@\s]+):([^@\s]+)@([a-zA-Z0-9_-]+)/i);
  if (driver === 'cloudinary' && cloudinaryMatch) {
    outFields.apiKey = cloudinaryMatch[1].trim();
    outFields.apiSecret = cloudinaryMatch[2].trim();
    outFields.cloudName = cloudinaryMatch[3].trim();
    result.accountLabel = cloudinaryMatch[3].trim();
    result.endpoint = `https://api.cloudinary.com/v1_1/${cloudinaryMatch[3].trim()}`;
    return result;
  }

  // Parse KEY=VALUE lines (.env style)
  const kv: Record<string, string> = {};
  for (const line of trimmed.split(/\r?\n/)) {
    const clean = line.trim().replace(/^export\s+/i, '');
    if (!clean || clean.startsWith('#')) continue;
    const eqIdx = clean.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = clean.slice(0, eqIdx).trim().toUpperCase();
    const v = clean
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (k && v) kv[k] = v;
  }

  if (Object.keys(kv).length > 0) {
    const pick = (...names: string[]) => {
      for (const n of names) {
        if (kv[n]) return kv[n];
      }
      return '';
    };

    const endpoint = pick(
      'R2_ENDPOINT',
      'S3_ENDPOINT',
      'B2_ENDPOINT',
      'STORAGE_ENDPOINT',
      'ENDPOINT',
      'SUPABASE_URL',
      'NEXT_PUBLIC_SUPABASE_URL'
    );
    const bucket = pick('R2_BUCKET', 'AWS_S3_BUCKET', 'S3_BUCKET', 'SUPABASE_BUCKET', 'BUCKET');
    const region = pick('AWS_REGION', 'S3_REGION', 'R2_REGION', 'B2_REGION', 'REGION');
    const publicUrl = pick('R2_PUBLIC_URL', 'S3_PUBLIC_URL', 'PUBLIC_URL', 'CDN_URL');
    const accessKeyId = pick(
      'R2_ACCESS_KEY_ID',
      'AWS_ACCESS_KEY_ID',
      'S3_ACCESS_KEY_ID',
      'B2_APPLICATION_KEY_ID',
      'ACCESS_KEY_ID'
    );
    const secretAccessKey = pick(
      'R2_SECRET_ACCESS_KEY',
      'AWS_SECRET_ACCESS_KEY',
      'S3_SECRET_ACCESS_KEY',
      'B2_APPLICATION_KEY',
      'SECRET_ACCESS_KEY'
    );
    const cloudName = pick('CLOUDINARY_CLOUD_NAME', 'CLOUD_NAME');
    const apiKey = pick(
      'CLOUDINARY_API_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_ANON_KEY',
      'PEXELS_API_KEY',
      'PIXABAY_API_KEY',
      'API_KEY'
    );
    const apiSecret = pick('CLOUDINARY_API_SECRET', 'API_SECRET');
    const token = pick('UPLOADTHING_TOKEN', 'TOKEN');
    const accessToken = pick('GOOGLE_ACCESS_TOKEN', 'ACCESS_TOKEN');

    if (endpoint) {
      result.endpoint = endpoint;
      outFields.endpoint = endpoint;
    }
    if (bucket) {
      result.bucket = bucket;
      outFields.bucket = bucket;
    }
    if (region) {
      result.region = region;
      outFields.region = region;
    }
    if (publicUrl) {
      result.publicUrl = publicUrl;
      outFields.publicUrl = publicUrl;
    }
    if (accessKeyId) outFields.accessKeyId = accessKeyId;
    if (secretAccessKey) outFields.secretAccessKey = secretAccessKey;
    if (cloudName) {
      outFields.cloudName = cloudName;
      result.accountLabel = cloudName;
    }
    if (apiKey) outFields.apiKey = apiKey;
    if (apiSecret) outFields.apiSecret = apiSecret;
    if (token) outFields.token = token;
    if (accessToken) outFields.accessToken = accessToken;
    return result;
  }

  // Single raw token / API key fallback
  if (driver === 'pexels' || driver === 'pixabay' || driver === 'supabase_storage') {
    outFields.apiKey = trimmed;
  } else if (driver === 'uploadthing') {
    outFields.token = trimmed;
  } else if (driver === 'google_drive') {
    outFields.accessToken = trimmed;
  }

  return result;
}

function formatLastTestTime(iso?: string, isEn = false): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(isEn ? 'en-US' : 'vi-VN', {
      month: 'numeric',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function isCategoryMatch(category: StorageProviderCategory, filter: StorageFilterTab): boolean {
  if (filter === 'all') return true;
  if (filter === 'object_storage') return category === 'object_storage';
  if (filter === 'media_stock') return category === 'media_cdn' || category === 'stock_media';
  if (filter === 'local_cloud') return category === 'local' || category === 'cloud_workspace';
  return true;
}

export function StorageIntegrationsView({
  isOnline,
  storageProviders,
  usedMb,
  quotaGb,
  onTestStorageProvider,
  onDataChanged,
  onStatusMessage,
}: StorageIntegrationsViewProps) {
  const { t, locale } = useI18n();
  const isEn = locale === 'en';

  const { options: filterOpts, setOption: setFilterOpt } = usePageOptions<{
    filterTab: StorageFilterTab;
  }>('settings_storage', { filterTab: 'all' }, (raw) => {
    const valid: StorageFilterTab[] = [
      'all',
      'connected',
      'object_storage',
      'media_stock',
      'local_cloud',
    ];
    return valid.includes(raw.filterTab as StorageFilterTab)
      ? { filterTab: raw.filterTab as StorageFilterTab }
      : {};
  });

  const [query, setQuery] = useState('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [disconnectTarget, setDisconnectTarget] = useState<UserStorageProvider | null>(null);

  const [form, setForm] = useState<DrawerFormState>({
    id: null,
    driver: 'cloudinary',
    name: 'Cloudinary',
    bucket: '',
    endpoint: '',
    region: '',
    publicUrl: '',
    accountLabel: '',
    maxQuotaMb: 5120,
    isActive: true,
    isDefault: false,
    fields: {},
    hasStoredSecrets: false,
    quickConnectMode: false,
    quickConnectRaw: '',
    testAfterSave: true,
  });

  // Merge all 13 catalog definitions with saved UserStorageProvider records
  const catalogEntries = useMemo<StorageCatalogEntry[]>(() => {
    const savedByDriver = new Map<StorageDriverType, UserStorageProvider[]>();
    for (const sp of storageProviders) {
      const norm = normalizeStorageDriver(sp.driver);
      const list = savedByDriver.get(norm) || [];
      list.push(sp);
      savedByDriver.set(norm, list);
    }

    const entries: StorageCatalogEntry[] = [];
    for (const def of STORAGE_PROVIDER_DEFINITIONS) {
      const matches = savedByDriver.get(def.driver) || [];
      if (matches.length === 0) {
        entries.push({
          key: `catalog-${def.driver}`,
          def,
          saved: null,
          isExtraInstance: false,
        });
      } else {
        matches.forEach((saved, idx) => {
          entries.push({
            key: saved.id,
            def,
            saved,
            isExtraInstance: idx > 0,
          });
        });
      }
    }
    return entries;
  }, [storageProviders]);

  const connectedEntries = useMemo(
    () =>
      catalogEntries.filter((entry) => {
        if (entry.def.isLocal) return true;
        return Boolean(entry.saved && entry.saved.isActive);
      }),
    [catalogEntries]
  );

  const localEntry = useMemo(
    () => catalogEntries.find((e) => e.def.driver === 'local_idb') || null,
    [catalogEntries]
  );

  const cloudEntries = useMemo(
    () => catalogEntries.filter((e) => e.def.driver !== 'local_idb'),
    [catalogEntries]
  );

  const cloudConnectedCount = useMemo(
    () => cloudEntries.filter((e) => Boolean(e.saved && e.saved.isActive)).length,
    [cloudEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return catalogEntries.filter((entry) => {
      const isConnected = entry.def.isLocal || Boolean(entry.saved && entry.saved.isActive);
      if (filterOpts.filterTab === 'connected' && !isConnected) return false;
      if (
        filterOpts.filterTab !== 'all' &&
        filterOpts.filterTab !== 'connected' &&
        !isCategoryMatch(entry.def.category, filterOpts.filterTab)
      ) {
        return false;
      }
      if (!q) return true;
      return (
        entry.def.name.toLowerCase().includes(q) ||
        entry.def.shortLabel.toLowerCase().includes(q) ||
        entry.def.description.toLowerCase().includes(q) ||
        entry.def.descriptionEn.toLowerCase().includes(q) ||
        entry.def.driver.toLowerCase().includes(q) ||
        (entry.saved?.name || '').toLowerCase().includes(q) ||
        (entry.saved?.bucket || '').toLowerCase().includes(q) ||
        (entry.saved?.endpoint || '').toLowerCase().includes(q) ||
        (entry.saved?.accountLabel || '').toLowerCase().includes(q)
      );
    });
  }, [catalogEntries, filterOpts.filterTab, query]);

  const openConfigureDrawer = (
    def: StorageProviderDefinition,
    saved: UserStorageProvider | null,
    opts?: { quickConnect?: boolean; forceNew?: boolean }
  ) => {
    const record = opts?.forceNew ? null : saved;
    const storedCreds = record ? getProviderCredentials(record.id) : {};
    const initialFields: Record<string, string> = {};

    for (const f of def.credentialFields) {
      if (f.secret) {
        // Keep password fields empty unless user explicitly updates them (show placeholder when saved)
        initialFields[f.key] = '';
      } else if (f.key === 'endpoint') {
        initialFields[f.key] = record?.endpoint || storedCreds.endpoint || '';
      } else if (f.key === 'bucket') {
        initialFields[f.key] = record?.bucket || storedCreds.bucket || '';
      } else if (f.key === 'region') {
        initialFields[f.key] = record?.region || storedCreds.region || def.defaultRegion || '';
      } else if (f.key === 'publicUrl') {
        initialFields[f.key] = record?.publicUrl || storedCreds.publicUrl || '';
      } else if (f.key === 'cloudName') {
        initialFields[f.key] = storedCreds.cloudName || record?.accountLabel || '';
      } else if (f.key === 'accountEmail') {
        initialFields[f.key] = storedCreds.accountEmail || record?.accountLabel || '';
      } else {
        initialFields[f.key] = storedCreds[f.key] || '';
      }
    }

    setForm({
      id: record?.id || null,
      driver: def.driver,
      name: record?.name || def.name,
      bucket: record?.bucket || (def.isLocal ? 'tm-document-db' : ''),
      endpoint: record?.endpoint || (def.isLocal ? def.defaultEndpointHint : ''),
      region: record?.region || def.defaultRegion || '',
      publicUrl: record?.publicUrl || '',
      accountLabel: record?.accountLabel || '',
      maxQuotaMb: record?.maxQuotaMb || (def.isLocal ? 512 : 5120),
      isActive: record ? record.isActive : true,
      isDefault: record ? record.isDefault : false,
      fields: initialFields,
      hasStoredSecrets: Boolean(record && hasProviderCredentials(record.id)),
      quickConnectMode: Boolean(opts?.quickConnect && def.supportsQuickConnect),
      quickConnectRaw: '',
      testAfterSave: !def.isLocal,
    });
    setDrawerOpen(true);
  };

  const handleApplyQuickConnect = () => {
    const parsed = parseQuickConnectInput(form.driver, form.quickConnectRaw);
    setForm((prev) => ({
      ...prev,
      endpoint: parsed.endpoint || prev.endpoint,
      bucket: parsed.bucket || prev.bucket,
      region: parsed.region || prev.region,
      publicUrl: parsed.publicUrl || prev.publicUrl,
      accountLabel: parsed.accountLabel || prev.accountLabel,
      fields: {
        ...prev.fields,
        ...(parsed.fields || {}),
      },
      quickConnectMode: false,
    }));
  };

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const def = getStorageDefinition(form.driver);
      const id = form.id || `storage-${def.driver}-${crypto.randomUUID().slice(0, 8)}`;
      const existing = storageProviders.find((s) => s.id === id);
      const existingCreds = existing ? getProviderCredentials(id) : {};

      // Merge new values with existing stored secrets (if user left a secret field blank on edit)
      const nextCreds: Record<string, string> = {};
      for (const spec of def.credentialFields) {
        const inputVal = (form.fields[spec.key] || '').trim();
        if (inputVal) {
          nextCreds[spec.key] = inputVal;
        } else if (spec.secret && existingCreds[spec.key]) {
          nextCreds[spec.key] = existingCreds[spec.key];
        }
      }

      if (!def.isLocal) {
        replaceProviderCredentials(id, nextCreds);
      }

      const resolvedEndpoint = def.isLocal
        ? 'local://tm-document-db'
        : (form.fields.endpoint || form.endpoint || '').trim() ||
          (def.driver === 'cloudinary' && nextCreds.cloudName
            ? `https://api.cloudinary.com/v1_1/${nextCreds.cloudName}`
            : def.driver === 'aws_s3' && (form.fields.region || form.region)
            ? `https://s3.${(form.fields.region || form.region).trim()}.amazonaws.com`
            : def.defaultEndpointHint);

      const resolvedBucket = def.isLocal
        ? 'tm-document-db'
        : (form.fields.bucket || form.fields.folder || form.fields.folderId || form.bucket || '').trim();

      const resolvedRegion = (form.fields.region || form.region || def.defaultRegion || '').trim();
      const resolvedPublicUrl = (form.fields.publicUrl || form.publicUrl || '').trim();

      const resolvedAccountLabel =
        (
          nextCreds.cloudName ||
          nextCreds.accountEmail ||
          form.accountLabel ||
          (resolvedEndpoint && !resolvedEndpoint.includes('<') ? resolvedEndpoint : '') ||
          resolvedBucket ||
          def.name
        ).trim();

      const now = new Date().toISOString();
      const record: UserStorageProvider = {
        id,
        driver: def.driver,
        name: form.name.trim() || def.name,
        bucket: resolvedBucket || (def.isLocal ? 'tm-document-db' : ''),
        endpoint: resolvedEndpoint,
        region: resolvedRegion || 'auto',
        publicUrl: resolvedPublicUrl,
        accountLabel: resolvedAccountLabel,
        scopes: def.scopes,
        maxQuotaMb: Math.max(64, Number(form.maxQuotaMb) || 5120),
        isActive: form.isActive,
        isDefault: form.isDefault,
        hasCredentials: def.isLocal || Object.keys(nextCreds).length > 0,
        health: existing?.health || { status: 'idle' },
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      await saveStorageProvider(record);
      await onDataChanged();
      setDrawerOpen(false);
      onStatusMessage(t.shell.savedStorageBanner.replace('{name}', record.name));

      if (form.testAfterSave && !def.isLocal && isOnline) {
        setTestingId(record.id);
        try {
          await onTestStorageProvider(record);
        } finally {
          setTestingId(null);
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRunTest = async (storage: UserStorageProvider) => {
    setTestingId(storage.id);
    try {
      await onTestStorageProvider(storage);
    } finally {
      setTestingId(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!disconnectTarget) return;
    deleteSessionSecret(disconnectTarget.id);
    await deleteStorageProvider(disconnectTarget.id);
    await onDataChanged();
    onStatusMessage(
      isEn
        ? `Disconnected ${disconnectTarget.name} and removed local credentials.`
        : `Đã ngắt kết nối ${disconnectTarget.name} và xóa khóa cục bộ khỏi thiết bị.`
    );
    setDisconnectTarget(null);
  };

  const currentDef = getStorageDefinition(form.driver);
  const defaultStorage = storageProviders.find((s) => s.isDefault) || localEntry?.saved || null;

  return (
    <div className="space-y-4">
      {/* Local-First IndexedDB Architecture Banner */}
      <div className="glass-surface rounded-xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <ProviderBadge kind="storage" providerKey="local_idb" display="icon" size="md" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                  {isEn
                    ? 'Local-First Mode · IndexedDB (No Login, No Server DB)'
                    : 'Chế độ cục bộ · IndexedDB (Không đăng nhập, không cần CSDL máy chủ)'}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-700 dark:text-emerald-300 shrink-0">
                  <ShieldCheck className="h-3 w-3 shrink-0" />
                  <span>{isEn ? 'Active on this device' : 'Đang lưu trực tiếp trên máy'}</span>
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {isEn
                  ? 'All documents, files, AI presets, API keys, and storage credentials stay in your browser IndexedDB. Connect any optional cloud storage or stock media provider below using your own keys.'
                  : 'Mọi tài liệu, tệp thư viện, AI Presets, API key và khóa kết nối lưu trữ đều được lưu ngay trong IndexedDB trên máy của bạn. Bạn có thể kết nối thêm các dịch vụ lưu trữ/media bên dưới bằng khóa cá nhân (BYOK).'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {localEntry?.saved && (
              <button
                type="button"
                disabled={testingId === localEntry.saved.id}
                onClick={() => handleRunTest(localEntry.saved!)}
                className="btn-glass h-7 px-2.5 text-xs"
              >
                {testingId === localEntry.saved.id ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Activity className="h-3.5 w-3.5" />
                )}
                <span>{isEn ? 'Check IndexedDB' : 'Kiểm tra cục bộ'}</span>
              </button>
            )}
            <CompactButton
              type="button"
              variant="primary"
              size="sm"
              onClick={() =>
                openConfigureDrawer(getStorageDefinition('s3_compatible'), null, {
                  forceNew: true,
                })
              }
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{isEn ? 'Add Custom' : 'Thêm tùy chỉnh'}</span>
            </CompactButton>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 border-t border-slate-200/70 dark:border-white/[0.06] pt-3 sm:grid-cols-4">
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Integrations Catalog' : 'Danh mục tích hợp TM-Hub'}
            </p>
            <p className="mt-0.5 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
              {STORAGE_PROVIDER_DEFINITIONS.length} {isEn ? 'providers' : 'nhà cung cấp'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {isEn ? 'Connected' : 'Đã kết nối'}
            </p>
            <p className="mt-0.5 text-sm font-medium font-mono-tabular text-emerald-600 dark:text-emerald-400">
              {connectedEntries.length} / {catalogEntries.length}
              <span className="ml-1 text-[11px] text-slate-500 dark:text-slate-400">
                ({cloudConnectedCount} cloud)
              </span>
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settings.storageDefault}
            </p>
            <p className="mt-0.5 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
              {defaultStorage?.name || 'IndexedDB'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {t.settings.localUsed}
            </p>
            <p className="mt-0.5 text-sm font-medium font-mono-tabular text-slate-900 dark:text-slate-100">
              {usedMb} MB{' '}
              <span className="text-[11px] text-slate-500 dark:text-slate-400">/ {quotaGb} GB</span>
            </p>
          </div>
        </div>
      </div>

      {/* Search & Category Filter Toolbar */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {(
            [
              {
                id: 'all',
                label: isEn
                  ? `All (${catalogEntries.length})`
                  : `Tất cả (${catalogEntries.length})`,
              },
              {
                id: 'connected',
                label: isEn
                  ? `Connected (${connectedEntries.length})`
                  : `Đã kết nối (${connectedEntries.length})`,
              },
              {
                id: 'object_storage',
                label: isEn ? 'Object Storage (S3)' : 'Lưu trữ S3 / Bucket',
              },
              {
                id: 'media_stock',
                label: isEn ? 'Media & Stock' : 'Media & Kho ảnh',
              },
              {
                id: 'local_cloud',
                label: isEn ? 'Local & Google' : 'Cục bộ & Google',
              },
            ] as const
          ).map((tab) => {
            const active = filterOpts.filterTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterOpt('filterTab', tab.id)}
                className={`${
                  active ? 'btn-glass-primary' : 'btn-glass'
                } h-7 px-2.5 text-xs whitespace-nowrap shrink-0`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <TextInput
          type="search"
          value={query}
          maxLength={80}
          showCount={false}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            isEn
              ? 'Search Cloudinary, R2, S3, Supabase, B2, Filebase, Storj, Pexels...'
              : 'Tìm Cloudinary, R2, S3, Supabase, B2, Filebase, Storj, Pexels...'
          }
          leftIcon={<Search className="h-3.5 w-3.5" />}
          containerClassName="w-full lg:w-72"
        />
      </div>

      {/* Full TM-Hub Data & Storage Provider Grid (All 13 providers visible) */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        {filteredEntries.map((entry) => {
          const { def, saved } = entry;
          const isLocal = def.isLocal;
          const isConnected = isLocal || Boolean(saved && saved.isActive);
          const isTesting = Boolean(saved && testingId === saved.id);
          const healthStatus = saved?.health.status || (isLocal ? 'healthy' : 'idle');
          const hasError =
            isConnected && (healthStatus === 'error' || healthStatus === 'auth_error');
          const hasQuota = isConnected && healthStatus === 'quota_exceeded';

          const statusBadge = hasError
            ? {
                label: isEn ? 'Error' : 'Lỗi',
                className:
                  'border-red-500/30 bg-red-500/15 text-red-700 dark:text-red-300',
              }
            : hasQuota
            ? {
                label: isEn ? 'Quota' : 'Đầy hạn mức',
                className:
                  'border-amber-500/30 bg-amber-500/15 text-amber-700 dark:text-amber-300',
              }
            : isConnected
            ? {
                label: isEn ? 'Connected' : 'Đã kết nối',
                className:
                  'border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
              }
            : {
                label: isEn ? 'Not connected' : 'Chưa kết nối',
                className:
                  'border-slate-300/70 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400',
              };

          const modeTag =
            def.authMode === 'local'
              ? 'Local'
              : def.authMode === 'oauth'
              ? 'OAuth'
              : 'Manual';

          const accountDisplay = isLocal
            ? `local://tm-document-db · ${usedMb} MB`
            : saved?.accountLabel ||
              (saved?.endpoint && !saved.endpoint.includes('<') ? saved.endpoint : '') ||
              saved?.bucket ||
              '';

          const lastTestText = saved?.health.checkedAt
            ? formatLastTestTime(saved.health.checkedAt, isEn)
            : '';

          return (
            <div
              key={entry.key}
              className="glass-surface rounded-xl p-4 flex flex-col justify-between gap-3.5 transition-colors hover:border-blue-500/30"
            >
              <div className="space-y-2.5">
                {/* Header Row: Icon + Name + Actions, with clean wrapping badge strip */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <ProviderBadge
                      kind="storage"
                      providerKey={def.driver}
                      display="icon"
                      size="md"
                    />
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug break-words">
                        {entry.isExtraInstance && saved ? saved.name : def.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] whitespace-nowrap shrink-0 ${statusBadge.className}`}
                        >
                          {statusBadge.label}
                        </span>
                        <span className="rounded border border-blue-500/25 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-mono-tabular text-blue-700 dark:text-blue-300 shrink-0">
                          {modeTag}
                        </span>
                        {saved?.isDefault && (
                          <span className="inline-flex items-center gap-0.5 rounded border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-700 dark:text-amber-300 shrink-0">
                            <Star className="h-2.5 w-2.5" />
                            <span>{t.common.defaultBadge}</span>
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {isEn ? def.descriptionEn : def.description}
                      </p>
                    </div>
                  </div>

                  {saved && (
                    <div className="shrink-0">
                      <DropdownActions
                        label={`${t.common.actions} ${saved.name}`}
                        items={[
                          {
                            id: 'default',
                            label: t.settings.setDefaultStorage,
                            icon: Star,
                            disabled: saved.isDefault,
                            onClick: async () => {
                              await setDefaultStorageProvider(saved.id);
                              await onDataChanged();
                            },
                          },
                          {
                            id: 'add-another',
                            label: isEn ? 'Add another bucket/account' : 'Thêm cấu hình khác cùng loại',
                            icon: Plus,
                            disabled: isLocal,
                            onClick: () => openConfigureDrawer(def, null, { forceNew: true }),
                          },
                          ...(def.docsUrl
                            ? [
                                {
                                  id: 'docs',
                                  label: isEn ? 'Provider docs' : 'Tài liệu nhà cung cấp',
                                  icon: ExternalLink,
                                  onClick: () => {
                                    const link = document.createElement('a');
                                    link.href = def.docsUrl!;
                                    link.target = '_blank';
                                    link.rel = 'noopener noreferrer';
                                    link.click();
                                  },
                                },
                              ]
                            : []),
                        ]}
                      />
                    </div>
                  )}
                </div>

                {/* Connected Metadata / Account / Last Test / Scopes */}
                {isConnected ? (
                  <div className="space-y-1 rounded-lg bg-slate-100/70 dark:bg-slate-900/50 px-3 py-2 text-[11px]">
                    {accountDisplay && (
                      <p className="text-slate-600 dark:text-slate-300 truncate">
                        <span className="text-slate-400 dark:text-slate-500">
                          {isLocal ? (isEn ? 'Store: ' : 'Kho: ') : isEn ? 'Account: ' : 'Tài khoản: '}
                        </span>
                        <span className="font-mono-tabular text-slate-800 dark:text-slate-100">
                          {accountDisplay}
                        </span>
                      </p>
                    )}

                    {saved?.bucket && !isLocal && saved.bucket !== accountDisplay && (
                      <p className="text-slate-600 dark:text-slate-300 truncate">
                        <span className="text-slate-400 dark:text-slate-500">Bucket: </span>
                        <span className="font-mono-tabular">{saved.bucket}</span>
                      </p>
                    )}

                    {(lastTestText || saved?.health.message) && (
                      <div className="flex items-start gap-1.5 pt-0.5">
                        {isTesting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500 shrink-0 mt-0.5" />
                        ) : hasError ? (
                          <XCircle className="h-3.5 w-3.5 text-red-500 shrink-0 mt-0.5" />
                        ) : hasQuota ? (
                          <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0 flex-1">
                          {lastTestText && (
                            <p className="text-slate-500 dark:text-slate-400 truncate">
                              {isEn ? 'Last test: ' : 'Kiểm tra lúc: '}
                              <span
                                className={`font-mono-tabular ${
                                  hasError
                                    ? 'text-red-600 dark:text-red-400'
                                    : 'text-slate-700 dark:text-slate-200'
                                }`}
                              >
                                {lastTestText}
                              </span>
                              {saved?.health.latencyMs ? ` (${saved.health.latencyMs} ms)` : ''}
                            </p>
                          )}
                          {saved?.health.message && (
                            <p
                              className={`truncate ${
                                hasError
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                              title={saved.health.message}
                            >
                              {saved.health.message}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {def.scopes && def.scopes.length > 0 && (
                      <p className="flex items-center gap-1.5 pt-0.5 text-slate-500 dark:text-slate-400">
                        <span>Scopes:</span>
                        <span className="inline-flex items-center gap-1 rounded border border-slate-300/70 dark:border-slate-700 px-1.5 py-0.5 font-mono-tabular text-[10px] text-slate-700 dark:text-slate-200">
                          <ShieldCheck className="h-2.5 w-2.5 text-emerald-500" />
                          {def.scopes.length}
                        </span>
                      </p>
                    )}
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="font-mono-tabular truncate">{def.defaultEndpointHint}</span>
                    {def.freeTierBadge && (
                      <span className="rounded border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/70 dark:bg-slate-800/60 px-1.5 py-0.5 text-[10px] whitespace-nowrap shrink-0">
                        {def.freeTierBadge}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Action Footer */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-200/70 dark:border-white/[0.06] pt-2.5">
                {isConnected && saved ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openConfigureDrawer(def, saved)}
                      className="btn-glass h-7 px-2.5 text-xs"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Configure' : 'Cấu hình'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isTesting}
                      onClick={() => handleRunTest(saved)}
                      className="btn-glass h-7 px-2.5 text-xs disabled:opacity-50"
                    >
                      {isTesting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Activity className="h-3.5 w-3.5" />
                      )}
                      <span>{isEn ? 'Test' : 'Kiểm tra'}</span>
                    </button>
                    {!isLocal && (
                      <button
                        type="button"
                        onClick={() => setDisconnectTarget(saved)}
                        className="btn-glass-danger h-7 px-2.5 text-xs"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Disconnect' : 'Ngắt kết nối'}</span>
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {def.supportsQuickConnect && (
                      <button
                        type="button"
                        onClick={() =>
                          openConfigureDrawer(def, saved, { quickConnect: true })
                        }
                        className="btn-glass h-7 px-2.5 text-xs"
                      >
                        <Zap className="h-3.5 w-3.5" />
                        <span>{isEn ? 'Quick Connect' : 'Kết nối nhanh'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openConfigureDrawer(def, saved)}
                      className="btn-glass-primary h-7 px-2.5 text-xs"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      <span>{isEn ? 'Connect' : 'Kết nối'}</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {filteredEntries.length === 0 && (
        <div className="glass-surface rounded-xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {isEn
            ? 'No matching storage or media providers found.'
            : 'Không tìm thấy nhà cung cấp lưu trữ hoặc media phù hợp.'}
        </div>
      )}

      {/* SLIDEOVER: CONNECT / CONFIGURE STORAGE PROVIDER */}
      <Slideover
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={
          form.id
            ? `${isEn ? 'Configure' : 'Cấu hình'} ${currentDef.name}`
            : `${isEn ? 'Connect' : 'Kết nối'} ${currentDef.name}`
        }
        subtitle={
          isEn
            ? 'Credentials are saved locally in IndexedDB on this device only (never synced to any database).'
            : 'Thông tin kết nối & API key được lưu cục bộ trong IndexedDB trên thiết bị của bạn, không đồng bộ lên CSDL bên ngoài.'
        }
        footer={
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="btn-glass h-8 px-3 text-xs"
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              form="storage-integration-form"
              disabled={saving}
              className="btn-glass-primary h-8 px-3 text-xs disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              <span>
                {form.id
                  ? isEn
                    ? 'Save configuration'
                    : 'Lưu cấu hình'
                  : isEn
                  ? 'Save & Connect'
                  : 'Lưu & Kết nối'}
              </span>
            </button>
          </div>
        }
      >
        <form id="storage-integration-form" onSubmit={handleSaveForm} className="space-y-4">
          {/* Provider Header Info */}
          <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg bg-slate-100/80 dark:bg-slate-800/70 p-3">
            <div className="flex items-start gap-2.5 min-w-0 flex-1 basis-[180px]">
              <ProviderBadge
                kind="storage"
                providerKey={currentDef.driver}
                display="icon"
                size="md"
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                  {currentDef.name}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                  {isEn ? currentDef.descriptionEn : currentDef.description}
                </p>
              </div>
            </div>
            {currentDef.supportsQuickConnect && (
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({ ...prev, quickConnectMode: !prev.quickConnectMode }))
                }
                className={`${
                  form.quickConnectMode ? 'btn-glass-primary' : 'btn-glass'
                } h-7 px-2 text-[11px] shrink-0`}
              >
                <Zap className="h-3 w-3" />
                <span>{isEn ? 'Quick Paste' : 'Dán nhanh'}</span>
              </button>
            )}
          </div>

          {/* Quick Connect Paste Helper */}
          {form.quickConnectMode && currentDef.supportsQuickConnect && (
            <div className="space-y-2 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3">
              <TextArea
                label={
                  isEn
                    ? 'Paste connection URI or .env block (parsed locally)'
                    : 'Dán chuỗi kết nối hoặc khối .env (tự động tách trên máy bạn)'
                }
                rows={4}
                maxLength={1200}
                value={form.quickConnectRaw}
                onChange={(e) => setForm({ ...form, quickConnectRaw: e.target.value })}
                placeholder={currentDef.quickConnectHint || 'KEY=VALUE'}
                className="font-mono-tabular text-xs"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleApplyQuickConnect}
                  disabled={!form.quickConnectRaw.trim()}
                  className="btn-glass-primary h-7 px-2.5 text-xs disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" />
                  <span>{isEn ? 'Auto-fill fields' : 'Tự điền vào biểu mẫu'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Display Name & Quota */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <TextInput
                label={t.settings.storageNameLabel}
                type="text"
                required
                maxLength={80}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <TextInput
              label={t.settings.quotaWarnLabel}
              type="number"
              min={64}
              showCount={false}
              value={form.maxQuotaMb}
              onChange={(e) => setForm({ ...form, maxQuotaMb: Number(e.target.value) })}
              className="font-mono-tabular"
            />
          </div>

          {/* Provider-Specific Dynamic Credential Fields */}
          {currentDef.credentialFields.length > 0 && (
            <div className="space-y-3 border-t border-slate-200/80 dark:border-white/[0.06] pt-3">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {isEn ? 'Connection & Local Credentials' : 'Thông số kết nối & Khóa lưu cục bộ'}
              </p>

              {currentDef.credentialFields.map((spec) => {
                const isSecretAndSaved = Boolean(spec.secret && form.hasStoredSecrets && form.id);
                return (
                  <TextInput
                    key={spec.key}
                    label={isEn ? spec.labelEn : spec.label}
                    type={spec.type}
                    required={spec.required && !isSecretAndSaved}
                    autoComplete="off"
                    maxLength={500}
                    value={form.fields[spec.key] || ''}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        fields: { ...prev.fields, [spec.key]: e.target.value },
                      }))
                    }
                    placeholder={
                      isSecretAndSaved
                        ? isEn
                          ? 'Saved locally on this device (leave blank to keep)'
                          : 'Đã lưu cục bộ trên máy (để trống nếu giữ nguyên)'
                        : spec.placeholder
                    }
                    className="font-mono-tabular"
                  />
                );
              })}
            </div>
          )}

          {/* Local IndexedDB info */}
          {currentDef.isLocal && (
            <div className="flex items-start gap-2 rounded-lg bg-blue-500/10 px-3 py-2.5 text-xs text-blue-700 dark:text-blue-300">
              <HardDrive className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {isEn
                  ? 'IndexedDB runs directly inside your browser with zero credentials or server dependencies.'
                  : 'IndexedDB chạy trực tiếp ngay trong trình duyệt của bạn, không cần API key hay máy chủ ngoài.'}
              </span>
            </div>
          )}

          {/* Options */}
          <div className="flex flex-wrap items-center gap-5 border-t border-slate-200/80 dark:border-white/[0.06] pt-3 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span className="text-slate-700 dark:text-slate-300">{t.common.active}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isDefault}
                onChange={(e) => setForm({ ...form, isDefault: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span className="text-slate-700 dark:text-slate-300">
                {t.settings.setDefaultStorage}
              </span>
            </label>
            {!currentDef.isLocal && (
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.testAfterSave}
                  onChange={(e) => setForm({ ...form, testAfterSave: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600"
                />
                <span className="text-slate-700 dark:text-slate-300">
                  {isEn ? 'Test connection after saving' : 'Kiểm tra kết nối ngay sau khi lưu'}
                </span>
              </label>
            )}
          </div>
        </form>
      </Slideover>

      {/* CONFIRM DISCONNECT MODAL */}
      <ConfirmModal
        open={Boolean(disconnectTarget)}
        onClose={() => setDisconnectTarget(null)}
        variant="danger"
        title={isEn ? 'Disconnect integration?' : 'Ngắt kết nối nhà cung cấp?'}
        subtitle={
          isEn
            ? 'Local credentials stored in IndexedDB will be permanently removed.'
            : 'Khóa truy cập lưu cục bộ trên máy sẽ bị xóa khỏi IndexedDB.'
        }
        confirmLabel={isEn ? 'Disconnect' : 'Ngắt kết nối'}
        onConfirm={handleConfirmDisconnect}
        description={
          <>
            {isEn
              ? 'Are you sure you want to disconnect '
              : 'Bạn có chắc muốn ngắt kết nối và xóa khóa cục bộ của '}
            <strong className="text-slate-900 dark:text-slate-100">
              {disconnectTarget?.name}
            </strong>
            ?
          </>
        }
      />
    </div>
  );
}
