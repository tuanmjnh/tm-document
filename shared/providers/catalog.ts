import {
  AI_PROVIDERS as TM_AI_PROVIDERS,
  isLocalEndpoint as tmIsLocalEndpoint,
  providerInfo as tmProviderInfo,
  type AIProviderInfo,
} from '@tuanmjnh/tm-ai-client';

export type AiAdapterType = 'google_gemini_server' | 'openai_compatible' | 'anthropic';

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
  modelDiscoveryStrategy: 'gemini_builtin' | 'openai_models' | 'anthropic_models';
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

export type StorageDriverType =
  | 'local_idb'
  | 'supabase_storage'
  | 'cloudflare_r2'
  | 'google_drive'
  | 'cloudinary'
  | 'aws_s3'
  | 'minio'
  | 'custom_s3';

export interface StorageProviderDefinition {
  driver: StorageDriverType;
  name: string;
  shortLabel: string;
  description: string;
  defaultEndpointHint: string;
  accentHex: string;
  monogram: string;
  isLocal: boolean;
  fields: Array<'endpoint' | 'bucket' | 'region' | 'publicUrl' | 'accessKeyLabel'>;
}

export interface UserStorageProvider {
  id: string;
  driver: StorageDriverType;
  name: string;
  bucket: string;
  endpoint: string;
  region: string;
  publicUrl: string;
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
 * Full 21 AI Provider Definitions synchronized from provider_definitions_rows_61e12eb4.json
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
    requiresKey: false, // Server-side GEMINI_API_KEY
    accentHex: '#2563EB',
    monogram: 'G',
    sampleModels: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'],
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
    baseUrlDefault: 'http://127.0.0.1:31415/v1',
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

export const STORAGE_PROVIDER_DEFINITIONS: StorageProviderDefinition[] = [
  {
    driver: 'local_idb',
    name: 'IndexedDB Cục Bộ (PWA Offline)',
    shortLabel: 'IndexedDB',
    description: 'Lưu trữ trực tiếp trên trình duyệt, truy cập tức thì và hoạt động 100% ngoại tuyến.',
    defaultEndpointHint: 'local://tm-document-db',
    accentHex: '#2563EB',
    monogram: 'DB',
    isLocal: true,
    fields: [],
  },
  {
    driver: 'cloudflare_r2',
    name: 'Cloudflare R2 (S3 API)',
    shortLabel: 'R2',
    description: 'Lưu trữ đối tượng không tính phí băng thông ra (egress), hỗ trợ presigned URL.',
    defaultEndpointHint: 'https://<account-id>.r2.cloudflarestorage.com',
    accentHex: '#EA580C',
    monogram: 'R2',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
  },
  {
    driver: 'supabase_storage',
    name: 'Supabase Storage',
    shortLabel: 'Supabase',
    description: 'Bucket lưu trữ quản lý trực tiếp cùng dự án Supabase với signed URL.',
    defaultEndpointHint: 'https://<project-ref>.supabase.co/storage/v1',
    accentHex: '#16A34A',
    monogram: 'SB',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
  },
  {
    driver: 'aws_s3',
    name: 'Amazon S3',
    shortLabel: 'AWS S3',
    description: 'Lưu trữ chuẩn doanh nghiệp trên hạ tầng Amazon Web Services.',
    defaultEndpointHint: 'https://s3.ap-southeast-1.amazonaws.com',
    accentHex: '#D97706',
    monogram: 'S3',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'region', 'publicUrl', 'accessKeyLabel'],
  },
  {
    driver: 'minio',
    name: 'MinIO Self-Hosted',
    shortLabel: 'MinIO',
    description: 'Máy chủ S3 nội bộ hoặc trên VPS riêng của tổ chức.',
    defaultEndpointHint: 'https://s3.company.internal',
    accentHex: '#DC2626',
    monogram: 'MN',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'region', 'accessKeyLabel'],
  },
  {
    driver: 'google_drive',
    name: 'Google Drive',
    shortLabel: 'Drive',
    description: 'Đồng bộ và lưu trữ văn bản trực tiếp vào thư mục Google Drive của bạn.',
    defaultEndpointHint: 'https://www.googleapis.com/drive/v3',
    accentHex: '#0F9D58',
    monogram: 'GD',
    isLocal: false,
    fields: ['bucket', 'publicUrl', 'accessKeyLabel'],
  },
  {
    driver: 'cloudinary',
    name: 'Cloudinary Media CDN',
    shortLabel: 'Cloudinary',
    description: 'Lưu trữ và tối ưu hóa ảnh scan, chữ ký số và PDF preview qua CDN.',
    defaultEndpointHint: 'https://api.cloudinary.com/v1_1/<cloud-name>',
    accentHex: '#3448C5',
    monogram: 'CL',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'publicUrl', 'accessKeyLabel'],
  },
  {
    driver: 'custom_s3',
    name: 'Custom S3-Compatible',
    shortLabel: 'Custom S3',
    description: 'Tương thích Backblaze B2, DigitalOcean Spaces, Wasabi hoặc dịch vụ S3 khác.',
    defaultEndpointHint: 'https://s3.provider.example',
    accentHex: '#64748B',
    monogram: 'CS',
    isLocal: false,
    fields: ['endpoint', 'bucket', 'region', 'publicUrl', 'accessKeyLabel'],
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
    return {
      id: tmInfo.key,
      key: tmInfo.key,
      name: tmInfo.name,
      shortLabel: tmInfo.name,
      adapterType: tmInfo.family === 'anthropic' ? 'anthropic' : 'openai_compatible',
      baseUrlDefault: tmInfo.defaultBaseUrl || 'https://api.openai.com/v1',
      capabilitiesSupported: ['chat'],
      modelDiscoveryStrategy: tmInfo.family === 'anthropic' ? 'anthropic_models' : 'openai_models',
      docsUrl: tmInfo.docsUrl,
      isBuiltin: true,
      isLocalOnly: tmIsLocalEndpoint(tmInfo.defaultBaseUrl || ''),
      requiresKey: !tmInfo.keyless,
      accentHex: '#2563EB',
      monogram: tmInfo.name.slice(0, 2).toUpperCase(),
      sampleModels: [],
    };
  }
  return AI_PROVIDER_DEFINITIONS[AI_PROVIDER_DEFINITIONS.length - 1];
}

export function getStorageDefinition(driver: StorageDriverType): StorageProviderDefinition {
  return (
    STORAGE_PROVIDER_DEFINITIONS.find((d) => d.driver === driver) ||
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
