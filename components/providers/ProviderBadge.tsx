'use client';

import {
  Sparkles,
  Bot,
  Brain,
  Zap,
  Globe,
  Cpu,
  Terminal,
  GitBranch,
  Flame,
  Layers,
  Server,
  HardDrive,
  Cloud,
  CloudUpload,
  Database,
  Box,
  Compass,
  Code2,
  Upload,
  Camera,
  Image as ImageIcon,
  FolderKanban,
} from 'lucide-react';
import {
  getAiDefinition,
  getStorageDefinition,
  normalizeStorageDriver,
  type ProviderHealthStatus,
  type StorageDriverType,
} from '@/shared/providers/catalog';
import type { Locale } from '@/lib/i18n/translations';

function renderProviderIcon(kind: 'ai' | 'storage', key: string, className: string) {
  if (kind === 'storage') {
    const normalized = normalizeStorageDriver(key as StorageDriverType);
    switch (normalized) {
      case 'local_idb':
        return <HardDrive className={className} />;
      case 'cloudinary':
        return <CloudUpload className={className} />;
      case 'cloudflare_r2':
        return <Cloud className={className} />;
      case 'aws_s3':
        return <Box className={className} />;
      case 'supabase_storage':
        return <Database className={className} />;
      case 'backblaze_b2':
        return <Flame className={className} />;
      case 'filebase':
        return <Layers className={className} />;
      case 'storj':
        return <Globe className={className} />;
      case 's3_compatible':
        return <Server className={className} />;
      case 'uploadthing':
        return <Upload className={className} />;
      case 'google_drive':
        return <FolderKanban className={className} />;
      case 'pexels':
        return <Camera className={className} />;
      case 'pixabay':
        return <ImageIcon className={className} />;
      default:
        return <Box className={className} />;
    }
  }

  switch (key) {
    case 'google_ai':
      return <Sparkles className={className} />;
    case 'chrome_local':
      return <Cpu className={className} />;
    case 'openai':
      return <Bot className={className} />;
    case 'anthropic':
      return <Brain className={className} />;
    case 'deepseek':
      return <Compass className={className} />;
    case 'groq':
    case 'cerebras':
      return <Zap className={className} />;
    case 'openrouter':
      return <Globe className={className} />;
    case 'mistral':
      return <Flame className={className} />;
    case 'nvidia':
    case 'amd_radeon':
      return <Cpu className={className} />;
    case 'together':
    case 'cohere':
      return <Layers className={className} />;
    case 'github_models':
      return <GitBranch className={className} />;
    case 'ollama':
    case 'freellmapi':
      return <Terminal className={className} />;
    case 'opencode':
      return <Code2 className={className} />;
    default:
      return <Server className={className} />;
  }
}

interface ProviderBadgeProps {
  kind: 'ai' | 'storage';
  providerKey: string;
  display?: 'icon' | 'text' | 'both';
  size?: 'sm' | 'md';
  customName?: string;
}

export function ProviderBadge({
  kind,
  providerKey,
  display = 'both',
  size = 'sm',
  customName,
}: ProviderBadgeProps) {
  const def =
    kind === 'ai'
      ? getAiDefinition(providerKey)
      : getStorageDefinition(providerKey as StorageDriverType);

  const label = customName || def.shortLabel;
  const boxClass = size === 'md' ? 'h-8 w-8 rounded-lg' : 'h-6 w-6 rounded-md';
  const iconClass = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';

  return (
    <span
      className={
        display === 'icon'
          ? 'inline-flex items-center shrink-0'
          : 'inline-flex items-center gap-2 min-w-0'
      }
    >
      {display !== 'text' && (
        <span
          className={`inline-flex items-center justify-center shrink-0 text-white shadow-xs ${boxClass}`}
          style={{ backgroundColor: def.accentHex }}
          title={def.name}
          aria-hidden={display === 'both'}
        >
          {renderProviderIcon(kind, providerKey, iconClass)}
        </span>
      )}
      {display !== 'icon' && (
        <span
          className={`truncate font-medium text-slate-800 dark:text-slate-100 ${
            size === 'md' ? 'text-sm' : 'text-xs'
          }`}
        >
          {label}
        </span>
      )}
    </span>
  );
}

export function getHealthMeta(
  status: ProviderHealthStatus,
  locale: Locale = 'vi'
): {
  label: string;
  textClass: string;
} {
  const isEn = locale === 'en';
  switch (status) {
    case 'healthy':
      return {
        label: isEn ? 'Healthy' : 'Ổn định',
        textClass: 'text-emerald-600 dark:text-emerald-400',
      };
    case 'quota_exceeded':
      return {
        label: isEn ? 'Quota exceeded (429)' : 'Hết quota (429)',
        textClass: 'text-amber-600 dark:text-amber-400',
      };
    case 'auth_error':
      return {
        label: isEn ? 'Auth error' : 'Lỗi xác thực',
        textClass: 'text-red-600 dark:text-red-400',
      };
    case 'testing':
      return {
        label: isEn ? 'Testing...' : 'Đang kiểm tra...',
        textClass: 'text-blue-600 dark:text-blue-400',
      };
    case 'error':
      return {
        label: isEn ? 'Connection error' : 'Lỗi kết nối',
        textClass: 'text-red-600 dark:text-red-400',
      };
    default:
      return {
        label: isEn ? 'Not tested' : 'Chưa kiểm tra',
        textClass: 'text-slate-500 dark:text-slate-400',
      };
  }
}
