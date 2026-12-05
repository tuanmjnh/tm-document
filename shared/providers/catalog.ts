import {
  AI_PROVIDERS as TM_AI_PROVIDERS,
  isLocalEndpoint as tmIsLocalEndpoint,
  providerInfo as tmProviderInfo,
  type AIProviderInfo,
} from '@tuanmjnh/tm-ai-client';
import type { HubStorageProviderKey } from '@tuanmjnh/tm-hub-client';

export type AiAdapterType =
  | 'google_gemini_server'
  | 'openai_compatible'
  | 'anthropic'
  | 'chrome_local';

export type ProviderHealthStatus =
  | 'idle'
  | 'testing'
  | 'healthy'
  | 'quota_exceeded'
  | 'auth_error'
  | 'error';

export interface AiProviderDefinition {
  id: string;
  key: string;
  name: string;
  shortLabel: string;
  adapterType: AiAdapterType;
  baseUrlDefault: string;
  capabilitiesSupported: string[];
  modelDiscoveryStrategy: 'gemini_builtin' | 'openai_models' | 'anthropic_models' | 'chrome_builtin';
  docsUrl: string | null;
  isBuiltin: boolean;
  isLocalOnly: boolean;
  requiresKey: boolean;
  accentHex: string;
  monogram: string;
  sampleModels: string[];
}

export interface UserAiProvider {
  id: string;
  definitionKey: string;
  name: string;
  adapterType: AiAdapterType;
  baseUrl: string;
  mode: 'server' | 'browser_local';
  isActive: boolean;
  isDefault: boolean;
  hasKeyConfigured: boolean;
  models: string[];
  selectedModel: string;
  capabilities: string[];
  health: {
    status: ProviderHealthStatus;
    message?: string;
    latencyMs?: number;
    checkedAt?: string;
    quotaRemaining?: string;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Unified storage & media integration driver keys:
 * - 'local_idb': Built-in local-first browser IndexedDB
 * - HubStorageProviderKey (from @tuanmjnh/tm-hub-client): cloudflare_r2, aws_s3,
 *   supabase_storage, backblaze_b2, filebase, storj, s3_compatible, uploadthing
 * - Additional TM-Hub data/media integrations: cloudinary, google_drive, pexels, pixabay
 * - Legacy aliases kept for backwards compatibility: minio, custom_s3
 */
export type StorageDriverType =
  | 'local_idb'
  | HubStorageProviderKey
  | 'cloudinary'
  | 'google_drive'
  | 'pexels'
  | 'pixabay'
  | 'minio'
  | 'custom_s3';

export type StorageProviderCategory =
  | 'local'
  | 'object_storage'
  | 'media_cdn'
  | 'cloud_workspace'
  | 'stock_media';

export type StorageAuthMode = 'local' | 'manual' | 'oauth';

export interface StorageFieldSpec {
  key: string;
  label: string;
  labelEn: string;
  placeholder: string;
  type: 'text' | 'password' | 'url';
  required: boolean;
  /** True when value is sensitive and must stay strictly in local IndexedDB credential vault */
  secret?: boolean;
}

export interface StorageProviderDefinition {
  driver: StorageDriverType;
  name: string;
  shortLabel: string;
  description: string;
  descriptionEn: string;
  category: StorageProviderCategory;
  authMode: StorageAuthMode;
  defaultEndpointHint: string;
  defaultRegion?: string;
  accentHex: string;
  monogram: string;
  isLocal: boolean;
  supportsQuickConnect?: boolean;
  quickConnectHint?: string;
  freeTierBadge?: string;
  scopes?: string[];
  docsUrl?: string;
  fields: Array<'endpoint' | 'bucket' | 'region' | 'publicUrl' | 'accessKeyLabel'>;
  credentialFields: StorageFieldSpec[];
}

export interface UserStorageProvider {
  id: string;
  driver: StorageDriverType;
  name: string;
  bucket: string;
  endpoint: string;
  region: string;
  publicUrl: string;
  accountLabel?: string;
  scopes?: string[];
  maxQuotaMb: number;
  isActive: boolean;
  isDefault: boolean;
  hasCredentials: boolean;
  health: {
    status: ProviderHealthStatus;
    message?: string;
    latencyMs?: number;
    checkedAt?: string;
    usedMb?: number;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Full 21 AI Provider Definitions synchronized from TM Platform
 */
export const AI_PROVIDER_DEFINITIONS: AiProviderDefinition[] = [
  {
    id: 'e7833c8a-57df-4e02-a2e3-bb2dbfa8402b',
    key: 'google_ai',
    name: 'Google AI (Gemini)',
    shortLabel: 'Gemini',
    adapterType: 'google_gemini_server',
    baseUrlDefault: 'https://generativelanguage.googleapis.com/v1beta/openai',
    capabilitiesSupported: ['chat', 'vision'],
    modelDiscoveryStrategy: 'gemini_builtin',
    docsUrl: 'https://ai.google.dev/api',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: false,
    accentHex: '#2563EB',
    monogram: 'G',
    sampleModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
  },
  {
    id: '4f3f6c9a-94cb-49db-a5b7-67f9a8ce1e91',
    key: 'chrome_local',
    name: 'Chrome Built-in AI (Gemini Nano)',
    shortLabel: 'Chrome AI',
    adapterType: 'chrome_local',
    baseUrlDefault: 'chrome://ai',
    capabilitiesSupported: ['chat', 'summarize', 'rewrite', 'proofread', 'translate'],
    modelDiscoveryStrategy: 'chrome_builtin',
    docsUrl: 'https://developer.chrome.com/docs/ai/built-in',
    isBuiltin: true,
    isLocalOnly: true,
    requiresKey: false,
    accentHex: '#0F9D58',
    monogram: 'CA',
    sampleModels: [
      'gemini-nano',
      'summarizer',
      'translator',
      'language-detector',
      'writer',
      'rewriter',
      'proofreader',
    ],
  },
  {
    id: 'fb23803f-b77e-490c-bb1c-67c0700cb63f',
    key: 'openai',
    name: 'OpenAI',
    shortLabel: 'OpenAI',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.openai.com/v1',
    capabilitiesSupported: ['chat', 'transcribe', 'embeddings'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://platform.openai.com/docs/api-reference',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#10A37F',
    monogram: 'OA',
    sampleModels: ['gpt-4o-mini', 'gpt-4.1', 'o4-mini'],
  },
  {
    id: '385fda54-96ef-4878-b8ce-9c5f0a1e9a1f',
    key: 'anthropic',
    name: 'Anthropic',
    shortLabel: 'Claude',
    adapterType: 'anthropic',
    baseUrlDefault: 'https://api.anthropic.com/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'anthropic_models',
    docsUrl: 'https://docs.anthropic.com/en/api',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#D97757',
    monogram: 'AN',
    sampleModels: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-latest'],
  },
  {
    id: '4432ccad-0cd4-44b0-b066-0c0486faf16b',
    key: 'deepseek',
    name: 'DeepSeek',
    shortLabel: 'DeepSeek',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.deepseek.com/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://api-docs.deepseek.com/',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#4F46E5',
    monogram: 'DS',
    sampleModels: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: '199b2c33-b802-4e94-986b-c18bc656c4af',
    key: 'groq',
    name: 'Groq',
    shortLabel: 'Groq',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.groq.com/openai/v1',
    capabilitiesSupported: ['chat', 'transcribe'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://console.groq.com/docs/api-reference',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#EA580C',
    monogram: 'GQ',
    sampleModels: ['llama-3.3-70b-versatile', 'qwen-qwq-32b', 'whisper-large-v3'],
  },
  {
    id: 'dc7ee883-b3fd-4b57-b683-611b7d01bade',
    key: 'openrouter',
    name: 'OpenRouter',
    shortLabel: 'OpenRouter',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://openrouter.ai/api/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://openrouter.ai/docs/api-reference',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#7C3AED',
    monogram: 'OR',
    sampleModels: ['google/gemini-2.5-flash', 'anthropic/claude-3.7-sonnet', 'deepseek/deepseek-r1'],
  },
  {
    id: '1acb21a7-48e9-4224-9825-b3ca6f293ee6',
    key: 'mistral',
    name: 'Mistral AI',
    shortLabel: 'Mistral',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.mistral.ai/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://docs.mistral.ai/',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#F97316',
    monogram: 'MI',
    sampleModels: ['mistral-large-latest', 'mistral-small-latest'],
  },
  {
    id: '089609c8-a2e4-49a9-90fe-b892b5334434',
    key: 'nvidia',
    name: 'NVIDIA NIM',
    shortLabel: 'NVIDIA',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://integrate.api.nvidia.com/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://docs.api.nvidia.com/nim',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#65A30D',
    monogram: 'NV',
    sampleModels: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct'],
  },
  {
    id: '9aed0096-1d5f-473a-9c33-fc12afbbab30',
    key: 'together',
    name: 'Together AI',
    shortLabel: 'Together',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.together.xyz/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://docs.together.ai/',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#0284C7',
    monogram: 'TG',
    sampleModels: ['meta-llama/Llama-3.3-70B-Instruct-Turbo', 'Qwen/Qwen2.5-72B-Instruct-Turbo'],
  },
  {
    id: '873fd641-6efe-4016-92f8-6ca259e6c9ce',
    key: 'cerebras',
    name: 'Cerebras',
    shortLabel: 'Cerebras',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.cerebras.ai/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://developer.cerebras.ai/',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#DB2777',
    monogram: 'CB',
    sampleModels: ['llama-3.3-70b', 'qwen-3-32b'],
  },
  {
    id: '5b3ef260-3717-4394-9a0e-2c2f9b71d1d3',
    key: 'cohere',
    name: 'Cohere (compatibility API)',
    shortLabel: 'Cohere',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.cohere.ai/compatibility/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://docs.cohere.com/docs',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#0D9488',
    monogram: 'CO',
    sampleModels: ['command-a-03-2025', 'command-r-plus'],
  },
  {
    id: '6407fbac-65ec-4ecc-acce-93a37d5ef19c',
    key: 'github_models',
    name: 'GitHub Models',
    shortLabel: 'GitHub',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://models.inference.ai.azure.com',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://docs.github.com/en/github-models',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#334155',
    monogram: 'GH',
    sampleModels: ['gpt-4o', 'Meta-Llama-3.1-70B-Instruct'],
  },
  {
    id: '7ed7c04d-8f00-482a-b0b7-e7d0a3aad45c',
    key: 'zhipu',
    name: 'Zhipu AI',
    shortLabel: 'Zhipu',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://open.bigmodel.cn/api/paas/v4',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://open.bigmodel.cn/dev/api',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#0EA5E9',
    monogram: 'ZP',
    sampleModels: ['glm-4-plus', 'glm-4-flash'],
  },
  {
    id: '87234106-d1bf-4671-9548-b9f95d0c9559',
    key: 'huggingface',
    name: 'Hugging Face Router',
    shortLabel: 'HF Router',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://router.huggingface.co/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://huggingface.co/docs/inference-providers',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#CA8A04',
    monogram: 'HF',
    sampleModels: ['Qwen/Qwen2.5-72B-Instruct', 'meta-llama/Llama-3.3-70B-Instruct'],
  },
  {
    id: 'f7e8c946-43f3-4749-9137-a0698f9e87b2',
    key: 'amd_radeon',
    name: 'AMD Radeon AI',
    shortLabel: 'AMD AI',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://developer.amd.com.cn/radeon/api/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://developer.amd.com.cn/radeon/api/v1',
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#DC2626',
    monogram: 'AM',
    sampleModels: ['amd-llama-3-70b'],
  },
  {
    id: 'c05f5af6-78f0-44c2-9326-e5bed59f37b9',
    key: 'ollama',
    name: 'Ollama (local)',
    shortLabel: 'Ollama',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'http://127.0.0.1:11434/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: 'https://github.com/ollama/ollama/blob/main/docs/api.md',
    isBuiltin: true,
    isLocalOnly: true,
    requiresKey: false,
    accentHex: '#0F172A',
    monogram: 'OL',
    sampleModels: ['qwen2.5:7b', 'llama3.2:latest', 'gemma3:4b'],
  },
  {
    id: 'b10f659d-aa07-4a03-8580-0c91d8010059',
    key: 'freellmapi',
    name: 'FreeLLMAPI deployment',
    shortLabel: 'FreeLLM',
    adapterType: 'openai_compatible',
    // Đi qua alias /freellmapi (rewrite trong next.config.ts) để né CORS và để port
    // đổi được qua FREELLMAPI_ORIGIN mà không phải sửa catalog hay Base URL đã lưu.
    // Khi deploy ra máy chủ từ xa không gọi được 127.0.0.1 của người dùng → phải nhập
    // URL tuyệt đối công khai và khai báo origin app vào DASHBOARD_ORIGINS của FreeLLMAPI.
    baseUrlDefault: '/freellmapi/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: null,
    isBuiltin: true,
    isLocalOnly: true,
    requiresKey: false,
    accentHex: '#059669',
    monogram: 'FL',
    sampleModels: ['auto-free'],
  },
  {
    id: 'a7a7160e-6fa7-4815-997a-066e091a7631',
    key: 'opencode',
    name: 'OpenCode server (OpenAI-compatible)',
    shortLabel: 'OpenCode',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'http://127.0.0.1:8080/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: null,
    isBuiltin: true,
    isLocalOnly: true,
    requiresKey: false,
    accentHex: '#475569',
    monogram: 'OC',
    sampleModels: ['opencode-default'],
  },
  {
    id: '1f5e1689-c14a-4d2f-afdf-569d9b682696',
    key: 'custom_xkiro',
    name: 'xKiro',
    shortLabel: 'xKiro',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.xkiro.com/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: null,
    isBuiltin: false,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#6366F1',
    monogram: 'XK',
    sampleModels: ['xkiro-chat'],
  },
  {
    id: '53ce0c25-dcb7-4928-9f1b-2d863f47a95f',
    key: 'custom_electronhub',
    name: 'ElectronHub',
    shortLabel: 'ElectronHub',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.electronhub.ai/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: null,
    isBuiltin: false,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#0891B2',
    monogram: 'EH',
    sampleModels: ['gpt-4o-mini', 'claude-3-5-sonnet'],
  },
  {
    id: '98ab1bb8-bb56-4c19-b664-5055019aaff3',
    key: 'custom_openai',
    name: 'Custom (OpenAI-compatible)',
    shortLabel: 'Custom API',
    adapterType: 'openai_compatible',
    baseUrlDefault: 'https://api.example.com/v1',
    capabilitiesSupported: ['chat'],
    modelDiscoveryStrategy: 'openai_models',
    docsUrl: null,
    isBuiltin: true,
    isLocalOnly: false,
    requiresKey: true,
    accentHex: '#64748B',
    monogram: 'CU',
    sampleModels: ['custom-model'],
  },
];

/**
 * Full 13 Data, Storage & Media Integrations synchronized with TM-Hub Storage Gateway
 * (@tuanmjnh/tm-hub-client) plus built-in local-first IndexedDB.
 */
export const STORAGE_PROVIDER_DEFINITIONS: StorageProviderDefinition[] = [
  {
    driver: 'local_idb',
    name: 'IndexedDB Cục Bộ (PWA Offline)',
    shortLabel: 'IndexedDB',
    description:
      'Lưu trữ trực tiếp trên thiết bị của bạn không cần đăng nhập hay cơ sở dữ liệu máy chủ, hoạt động 100% ngoại tuyến.',
    descriptionEn:
      'Local-first browser storage with zero sign-in and no remote database required. 100% offline capable.',
    category: 'local',
    authMode: 'local',
    defaultEndpointHint: 'local://tm-document-db',
    defaultRegion: 'local',
    accentHex: '#2563EB',
    monogram: 'DB',
    isLocal: true,
    freeTierBadge: '100% Offline',
    fields: [],
    credentialFields: [],
  },
  {
    driver: 'cloudinary',
    name: 'Cloudinary',
    shortLabel: 'Cloudinary',
    description:
      'Lưu trữ và phân phối media qua CDN (ảnh scan, chữ ký, PDF preview) với cấu hình khóa thủ công.',
    descriptionEn: 'Media storage & delivery (manual credentials).',
    category: 'media_cdn',
    authMode: 'manual',
    defaultEndpointHint: 'https://api.cloudinary.com/v1_1/<cloud-name>',
    accentHex: '#3448C5',
    monogram: 'CL',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint: 'CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>',
    freeTierBadge: '25 credits/mo',
    docsUrl: 'https://cloudinary.com/documentation',
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'cloudName',
        label: 'Cloud Name',
        labelEn: 'Cloud Name',
        placeholder: 'dvkmve9tn',
        type: 'text',
        required: true,
      },
      {
        key: 'apiKey',
        label: 'API Key',
        labelEn: 'API Key',
        placeholder: '123456789012345',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'apiSecret',
        label: 'API Secret',
        labelEn: 'API Secret',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
      {
        key: 'folder',
        label: 'Thư mục mặc định (tùy chọn)',
        labelEn: 'Default Folder (optional)',
        placeholder: 'tm-document',
        type: 'text',
        required: false,
      },
    ],
  },
  {
    driver: 'cloudflare_r2',
    name: 'Cloudflare R2',
    shortLabel: 'Cloudflare R2',
    description:
      'Lưu trữ đối tượng chuẩn S3 không tính phí băng thông ra (zero egress) cho tệp tài liệu lớn.',
    descriptionEn: 'S3-compatible object storage with zero egress fees for large assets.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://<account-id>.r2.cloudflarestorage.com',
    defaultRegion: 'auto',
    accentHex: '#EA580C',
    monogram: 'R2',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint:
      'R2_ENDPOINT=https://<account>.r2.cloudflarestorage.com\nR2_BUCKET=tm-documents\nR2_ACCESS_KEY_ID=...\nR2_SECRET_ACCESS_KEY=...',
    freeTierBadge: '10 GB · 0 egress',
    docsUrl: 'https://developers.cloudflare.com/r2/',
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'Endpoint URL (HTTPS)',
        labelEn: 'Endpoint URL (HTTPS)',
        placeholder: 'https://<account-id>.r2.cloudflarestorage.com',
        type: 'url',
        required: true,
      },
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Access Key ID',
        labelEn: 'Access Key ID',
        placeholder: 'R2 Access Key ID',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Secret Access Key',
        labelEn: 'Secret Access Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
      {
        key: 'publicUrl',
        label: 'Public CDN / Custom Domain (tùy chọn)',
        labelEn: 'Public CDN / Custom Domain (optional)',
        placeholder: 'https://files.example.com',
        type: 'url',
        required: false,
      },
    ],
  },
  {
    driver: 'aws_s3',
    name: 'Amazon S3',
    shortLabel: 'Amazon S3',
    description:
      'Lưu trữ đối tượng đám mây có khả năng mở rộng cao cho tài liệu, tệp media và sản xuất nội dung.',
    descriptionEn: 'Scalable cloud object storage for assets and video production.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://s3.ap-southeast-1.amazonaws.com',
    defaultRegion: 'ap-southeast-1',
    accentHex: '#D97706',
    monogram: 'S3',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint:
      'AWS_REGION=ap-southeast-1\nAWS_S3_BUCKET=tm-documents\nAWS_ACCESS_KEY_ID=...\nAWS_SECRET_ACCESS_KEY=...',
    docsUrl: 'https://docs.aws.amazon.com/s3/',
    fields: ['endpoint', 'bucket', 'region', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'my-documents-bucket',
        type: 'text',
        required: true,
      },
      {
        key: 'region',
        label: 'AWS Region',
        labelEn: 'AWS Region',
        placeholder: 'ap-southeast-1',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Access Key ID',
        labelEn: 'Access Key ID',
        placeholder: 'AKIA...',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Secret Access Key',
        labelEn: 'Secret Access Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
      {
        key: 'endpoint',
        label: 'Custom Endpoint (tùy chọn)',
        labelEn: 'Custom Endpoint (optional)',
        placeholder: 'https://s3.ap-southeast-1.amazonaws.com',
        type: 'url',
        required: false,
      },
    ],
  },
  {
    driver: 'supabase_storage',
    name: 'Supabase Storage',
    shortLabel: 'Supabase',
    description:
      'Kho lưu trữ tệp và media tích hợp Supabase với URL ký bảo mật (tùy chọn dùng khóa cá nhân).',
    descriptionEn: 'Postgres-integrated object storage for media and asset files.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://<project-ref>.supabase.co',
    accentHex: '#16A34A',
    monogram: 'SB',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint:
      'SUPABASE_URL=https://<project-ref>.supabase.co\nSUPABASE_BUCKET=tm-documents\nSUPABASE_SERVICE_ROLE_KEY=...',
    freeTierBadge: '1 GB free',
    docsUrl: 'https://supabase.com/docs/guides/storage',
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'Project URL (HTTPS)',
        labelEn: 'Project URL (HTTPS)',
        placeholder: 'https://<project-ref>.supabase.co',
        type: 'url',
        required: true,
      },
      {
        key: 'bucket',
        label: 'Storage Bucket',
        labelEn: 'Storage Bucket',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'apiKey',
        label: 'Service Role / Anon Key',
        labelEn: 'Service Role / Anon Key',
        placeholder: 'eyJhbGciOi...',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 'backblaze_b2',
    name: 'Backblaze B2',
    shortLabel: 'Backblaze B2',
    description:
      'Lưu trữ đám mây chuẩn S3 có gói miễn phí trọn đời 10 GB và không cần thẻ tín dụng.',
    descriptionEn:
      'S3-compatible cloud storage with a 10 GB always-free tier and no card required.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://s3.us-west-004.backblazeb2.com',
    defaultRegion: 'us-west-004',
    accentHex: '#E11D48',
    monogram: 'B2',
    isLocal: false,
    freeTierBadge: '10 GB free',
    docsUrl: 'https://www.backblaze.com/docs/cloud-storage-s3-compatible-api',
    fields: ['endpoint', 'bucket', 'region', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'S3 Endpoint URL',
        labelEn: 'S3 Endpoint URL',
        placeholder: 'https://s3.us-west-004.backblazeb2.com',
        type: 'url',
        required: true,
      },
      {
        key: 'region',
        label: 'Region',
        labelEn: 'Region',
        placeholder: 'us-west-004',
        type: 'text',
        required: true,
      },
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Application Key ID',
        labelEn: 'Application Key ID',
        placeholder: '004xxxxxxxxxxxx',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Application Key',
        labelEn: 'Application Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 'filebase',
    name: 'Filebase',
    shortLabel: 'Filebase',
    description:
      'Lưu trữ chuẩn S3 kèm gói miễn phí 5 GB, miễn phí băng thông ra và không yêu cầu thẻ.',
    descriptionEn:
      'S3-compatible storage with a 5 GB free tier, free egress and no card required.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://s3.filebase.com',
    defaultRegion: 'us-east-1',
    accentHex: '#0284C7',
    monogram: 'FB',
    isLocal: false,
    freeTierBadge: '5 GB free',
    docsUrl: 'https://docs.filebase.com/',
    fields: ['endpoint', 'bucket', 'region', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'S3 Endpoint URL',
        labelEn: 'S3 Endpoint URL',
        placeholder: 'https://s3.filebase.com',
        type: 'url',
        required: true,
      },
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Access Key',
        labelEn: 'Access Key',
        placeholder: 'Filebase Access Key',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Secret Key',
        labelEn: 'Secret Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 'storj',
    name: 'Storj',
    shortLabel: 'Storj',
    description:
      'Lưu trữ đối tượng phi tập trung chuẩn S3. Không cần thẻ thanh toán; hỗ trợ gói miễn phí.',
    descriptionEn: 'Decentralized S3-compatible storage. No card required; free tier available.',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://gateway.storjshare.io',
    defaultRegion: 'global',
    accentHex: '#2563EB',
    monogram: 'SJ',
    isLocal: false,
    freeTierBadge: 'Free tier',
    docsUrl: 'https://docs.storj.io/dcs/api-reference/s3-compatible-gateway',
    fields: ['endpoint', 'bucket', 'region', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'Gateway Endpoint URL',
        labelEn: 'Gateway Endpoint URL',
        placeholder: 'https://gateway.storjshare.io',
        type: 'url',
        required: true,
      },
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Access Key',
        labelEn: 'Access Key',
        placeholder: 'Storj S3 Access Key',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Secret Key',
        labelEn: 'Secret Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 's3_compatible',
    name: 'S3-Compatible Endpoint',
    shortLabel: 'S3-Compatible',
    description:
      'Bất kỳ máy chủ lưu trữ chuẩn S3 nào (MinIO, Wasabi, IDrive e2, Ceph, DigitalOcean Spaces...).',
    descriptionEn: 'Any S3-compatible object store (MinIO, Wasabi, IDrive e2, Ceph...).',
    category: 'object_storage',
    authMode: 'manual',
    defaultEndpointHint: 'https://s3.provider.example',
    defaultRegion: 'us-east-1',
    accentHex: '#475569',
    monogram: 'S3',
    isLocal: false,
    docsUrl: 'https://min.io/docs/minio/linux/developers/minio-drivers.html',
    fields: ['endpoint', 'bucket', 'region', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'endpoint',
        label: 'Endpoint URL (HTTPS)',
        labelEn: 'Endpoint URL (HTTPS)',
        placeholder: 'https://s3.wasabisys.com',
        type: 'url',
        required: true,
      },
      {
        key: 'region',
        label: 'Region',
        labelEn: 'Region',
        placeholder: 'us-east-1',
        type: 'text',
        required: false,
      },
      {
        key: 'bucket',
        label: 'Bucket Name',
        labelEn: 'Bucket Name',
        placeholder: 'tm-documents',
        type: 'text',
        required: true,
      },
      {
        key: 'accessKeyId',
        label: 'Access Key ID',
        labelEn: 'Access Key ID',
        placeholder: 'Access Key',
        type: 'text',
        required: true,
        secret: true,
      },
      {
        key: 'secretAccessKey',
        label: 'Secret Access Key',
        labelEn: 'Secret Access Key',
        placeholder: '••••••••••••••••••••',
        type: 'password',
        required: true,
        secret: true,
      },
      {
        key: 'publicUrl',
        label: 'Public Base URL (tùy chọn)',
        labelEn: 'Public Base URL (optional)',
        placeholder: 'https://cdn.example.com',
        type: 'url',
        required: false,
      },
    ],
  },
  {
    driver: 'uploadthing',
    name: 'UploadThing',
    shortLabel: 'UploadThing',
    description:
      'Lưu trữ tệp UploadThing (gói miễn phí, tệp công khai). Dán trực tiếp mã UPLOADTHING_TOKEN.',
    descriptionEn: 'UploadThing file storage (free plan, public files). Paste UPLOADTHING_TOKEN.',
    category: 'media_cdn',
    authMode: 'manual',
    defaultEndpointHint: 'https://api.uploadthing.com',
    accentHex: '#DC2626',
    monogram: 'UT',
    isLocal: false,
    freeTierBadge: '2 GB free',
    docsUrl: 'https://docs.uploadthing.com/',
    fields: ['accessKeyLabel'],
    credentialFields: [
      {
        key: 'token',
        label: 'UPLOADTHING_TOKEN',
        labelEn: 'UPLOADTHING_TOKEN',
        placeholder: 'eyJhcGlLZXkiOiJza19saXZlXy4uLiJ9',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 'google_drive',
    name: 'Google',
    shortLabel: 'Google',
    description: 'Kết nối Google — Drive, Sheets, Docs (chỉ đọc), Gmail (hộp thư đến) qua OAuth / Token.',
    descriptionEn: 'OAuth 2.0 — Drive, Sheets, Docs (read-only), Gmail (inbox).',
    category: 'cloud_workspace',
    authMode: 'oauth',
    defaultEndpointHint: 'https://www.googleapis.com/drive/v3',
    accentHex: '#0F9D58',
    monogram: 'G',
    isLocal: false,
    scopes: [
      'drive.file',
      'drive.readonly',
      'spreadsheets.readonly',
      'documents.readonly',
      'gmail.readonly',
      'userinfo.email',
      'userinfo.profile',
    ],
    docsUrl: 'https://developers.google.com/workspace',
    fields: ['bucket', 'publicUrl', 'accessKeyLabel'],
    credentialFields: [
      {
        key: 'accountEmail',
        label: 'Email tài khoản Google (nhãn hiển thị)',
        labelEn: 'Google Account Email (label)',
        placeholder: 'you@gmail.com',
        type: 'text',
        required: false,
      },
      {
        key: 'accessToken',
        label: 'OAuth 2.0 Access Token',
        labelEn: 'OAuth 2.0 Access Token',
        placeholder: 'ya29.a0AfH6SM...',
        type: 'password',
        required: true,
        secret: true,
      },
      {
        key: 'folderId',
        label: 'Google Drive Folder ID (tùy chọn)',
        labelEn: 'Google Drive Folder ID (optional)',
        placeholder: '1A2B3C4D5E...',
        type: 'text',
        required: false,
      },
    ],
  },
  {
    driver: 'pexels',
    name: 'Pexels',
    shortLabel: 'Pexels',
    description: 'Kho ảnh và video miễn phí bản quyền theo giấy phép Pexels dùng cho mục đích thương mại.',
    descriptionEn: 'Free stock photos & videos under Pexels License for commercial use.',
    category: 'stock_media',
    authMode: 'manual',
    defaultEndpointHint: 'https://api.pexels.com/v1',
    accentHex: '#05A081',
    monogram: 'PX',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint: 'PEXELS_API_KEY=<your_pexels_api_key>',
    freeTierBadge: 'Free API',
    docsUrl: 'https://www.pexels.com/api/documentation/',
    fields: ['accessKeyLabel'],
    credentialFields: [
      {
        key: 'apiKey',
        label: 'Pexels API Key',
        labelEn: 'Pexels API Key',
        placeholder: '563492ad6f91700001000001...',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
  {
    driver: 'pixabay',
    name: 'Pixabay',
    shortLabel: 'Pixabay',
    description:
      'Kho ảnh, hình minh họa và video miễn phí theo giấy phép nội dung Pixabay cho tài liệu & thiết kế.',
    descriptionEn: 'Free stock photos, illustrations & videos under Pixabay Content License.',
    category: 'stock_media',
    authMode: 'manual',
    defaultEndpointHint: 'https://pixabay.com/api/',
    accentHex: '#02BE6E',
    monogram: 'PB',
    isLocal: false,
    supportsQuickConnect: true,
    quickConnectHint: 'PIXABAY_API_KEY=<your_pixabay_api_key>',
    freeTierBadge: 'Free API',
    docsUrl: 'https://pixabay.com/api/docs/',
    fields: ['accessKeyLabel'],
    credentialFields: [
      {
        key: 'apiKey',
        label: 'Pixabay API Key',
        labelEn: 'Pixabay API Key',
        placeholder: '12345678-abcdef1234567890...',
        type: 'password',
        required: true,
        secret: true,
      },
    ],
  },
];

export { TM_AI_PROVIDERS };

export function getTmAiProviderInfo(key: string): AIProviderInfo | undefined {
  return tmProviderInfo(key);
}

export function getAiDefinition(key: string): AiProviderDefinition {
  const existing = AI_PROVIDER_DEFINITIONS.find((d) => d.key === key);
  if (existing) return existing;
  const tmInfo = tmProviderInfo(key);
  if (tmInfo) {
    const isChrome = tmInfo.key === 'chrome_local' || tmInfo.family === 'chrome-local';
    return {
      id: tmInfo.key,
      key: tmInfo.key,
      name: tmInfo.name,
      shortLabel: isChrome ? 'Chrome AI' : tmInfo.name,
      adapterType: isChrome
        ? 'chrome_local'
        : tmInfo.family === 'anthropic'
        ? 'anthropic'
        : 'openai_compatible',
      baseUrlDefault: isChrome ? 'chrome://ai' : tmInfo.defaultBaseUrl || 'https://api.openai.com/v1',
      capabilitiesSupported: isChrome
        ? ['chat', 'summarize', 'rewrite', 'proofread', 'translate']
        : ['chat'],
      modelDiscoveryStrategy: isChrome
        ? 'chrome_builtin'
        : tmInfo.family === 'anthropic'
        ? 'anthropic_models'
        : 'openai_models',
      docsUrl: tmInfo.docsUrl,
      isBuiltin: true,
      isLocalOnly: isChrome || tmIsLocalEndpoint(tmInfo.defaultBaseUrl || ''),
      requiresKey: !tmInfo.keyless,
      accentHex: isChrome ? '#0F9D58' : '#2563EB',
      monogram: isChrome ? 'CA' : tmInfo.name.slice(0, 2).toUpperCase(),
      sampleModels: isChrome
        ? [
            'gemini-nano',
            'summarizer',
            'translator',
            'language-detector',
            'writer',
            'rewriter',
            'proofreader',
          ]
        : [],
    };
  }
  return AI_PROVIDER_DEFINITIONS[AI_PROVIDER_DEFINITIONS.length - 1];
}

export function normalizeStorageDriver(driver: StorageDriverType): StorageDriverType {
  if (driver === 'minio' || driver === 'custom_s3') return 's3_compatible';
  return driver;
}

export function getStorageDefinition(driver: StorageDriverType): StorageProviderDefinition {
  const normalized = normalizeStorageDriver(driver);
  return (
    STORAGE_PROVIDER_DEFINITIONS.find((d) => d.driver === normalized) ||
    STORAGE_PROVIDER_DEFINITIONS[0]
  );
}

export function isLoopbackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  } catch {
    return false;
  }
}

export function isChromeLocalProvider(
  provider?: Pick<UserAiProvider, 'adapterType' | 'definitionKey' | 'baseUrl'> | null
): boolean {
  if (!provider) return false;
  return (
    provider.adapterType === 'chrome_local' ||
    provider.definitionKey === 'chrome_local' ||
    provider.baseUrl.trim().toLowerCase().startsWith('chrome://ai')
  );
}

export function createChromeLocalDefaultProvider(): UserAiProvider {
  const now = new Date().toISOString();
  return {
    id: 'ai-chrome-local',
    definitionKey: 'chrome_local',
    name: 'Chrome Built-in AI (Gemini Nano · Offline)',
    adapterType: 'chrome_local',
    baseUrl: 'chrome://ai',
    mode: 'browser_local',
    isActive: true,
    isDefault: false,
    hasKeyConfigured: true,
    models: [
      'gemini-nano',
      'summarizer',
      'translator',
      'language-detector',
      'writer',
      'rewriter',
      'proofreader',
    ],
    selectedModel: 'gemini-nano',
    capabilities: ['chat', 'summarize', 'rewrite', 'proofread', 'translate'],
    health: {
      status: 'idle',
      message: 'Chạy 100% cục bộ trên trình duyệt Chrome · Miễn phí, không cần API Key',
    },
    createdAt: now,
    updatedAt: now,
  };
}

export function createDefaultAiProviders(): UserAiProvider[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'ai-builtin-gemini',
      definitionKey: 'google_ai',
      name: 'Google AI (Gemini · Máy chủ)',
      adapterType: 'google_gemini_server',
      baseUrl: '/api/v1/ai/tasks',
      mode: 'server',
      isActive: true,
      isDefault: true,
      hasKeyConfigured: true,
      models: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
      selectedModel: 'gemini-4-hydrogen',
      capabilities: ['chat', 'vision'],
      health: { status: 'idle', message: 'Sẵn sàng kiểm tra kết nối máy chủ' },
      createdAt: now,
      updatedAt: now,
    },
    createChromeLocalDefaultProvider(),
    {
      id: 'ai-local-ollama',
      definitionKey: 'ollama',
      name: 'Ollama Cục Bộ',
      adapterType: 'openai_compatible',
      baseUrl: 'http://127.0.0.1:11434/v1',
      mode: 'browser_local',
      isActive: true,
      isDefault: false,
      hasKeyConfigured: false,
      models: ['qwen2.5:7b', 'llama3.2:latest', 'gemma3:4b'],
      selectedModel: 'qwen2.5:7b',
      capabilities: ['chat'],
      health: { status: 'idle', message: 'Chạy trực tiếp trên trình duyệt' },
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDefaultStorageProviders(): UserStorageProvider[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'storage-local-idb',
      driver: 'local_idb',
      name: 'Bộ nhớ đệm IndexedDB (Thiết bị)',
      bucket: 'tm-document-db',
      endpoint: 'local://tm-document-db',
      region: 'local',
      publicUrl: '',
      accountLabel: 'Trình duyệt cục bộ · Không cần đăng nhập',
      maxQuotaMb: 512,
      isActive: true,
      isDefault: true,
      hasCredentials: true,
      health: { status: 'healthy', message: 'Hoạt động ngoại tuyến cục bộ', latencyMs: 1 },
      createdAt: now,
      updatedAt: now,
    },
  ];
}
