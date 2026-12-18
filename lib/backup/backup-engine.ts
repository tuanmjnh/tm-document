'use client';

import {
  addNotificationRecord,
  bulkSaveAiPresets,
  bulkSaveDocumentTemplates,
  clearJobs,
  clearNotifications,
  deleteDoc,
  deleteProfile,
  getKvValue,
  invalidateMemoryCache,
  listAiPresets,
  listAiProviders,
  listDocs,
  listDocumentTemplates,
  listJobs,
  listNotifications,
  listProfiles,
  listStorageProviders,
  saveAiProvider,
  saveDoc,
  saveJob,
  saveProfile,
  saveStorageProvider,
  setKvValue,
  type AppNotification,
  type JobRecord,
  type NotificationSettings,
  type StoredDoc,
} from '@/lib/cache/offline-db';
import { PAGE_OPTIONS_PREFIX } from '@/lib/storage/page-options';
import { hydrateSessionSecrets } from '@/lib/providers/session-vault';
import type { StyleProfile } from '@/shared/profiles/vn-profiles';
import type { AiPromptPreset } from '@/shared/ai/presets';
import type { UserAiProvider, UserStorageProvider } from '@/shared/providers/catalog';
import type { DocumentTemplateRecord } from '@/shared/templates/template-engine';
import {
  listVnJsonTemplates,
  VN_JSON_TEMPLATES_KV_KEY,
  type VnJsonTemplateRecord,
} from '@/shared/docmodel/vn-json-templates';
import {
  getAllAutoSaveDrafts,
  restoreAutoSaveDrafts,
  clearEditorAutoDraft,
  clearTemplateAutoDraft,
  type AutoSaveDraftBundle,
} from '@/lib/storage/autosave-drafts';
import {
  exportContractLibrarySnapshot,
  listContractCases,
  restoreContractCasesSnapshot,
  restoreContractLibrarySnapshot,
  type ContractLibrarySnapshot,
} from '@/lib/contracts/contract-store';
import type { ContractCase } from '@/shared/contracts/schema';
import {
  listBiddingProjects,
  restoreBiddingProjectsSnapshot,
} from '@/lib/bidding/bidding-store';
import type { BiddingProject } from '@/shared/bidding/schema';
import {
  loadCapacityProfile,
  restoreCapacityProfileSnapshot,
} from '@/lib/capacity/capacity-store';
import type { CapacityProfile } from '@/shared/capacity/schema';
import {
  listDispatchRecords,
  restoreDispatchRecordsSnapshot,
} from '@/lib/dispatch/dispatch-store';
import type { DispatchRecord } from '@/shared/dispatch/schema';

export type BackupSectionKey =
  | 'docs'
  | 'templates'
  | 'vnJsonTemplates'
  | 'autoSaveDrafts'
  | 'contractLibrary'
  | 'contractCases'
  | 'biddingProjects'
  | 'capacityProfile'
  | 'dispatchRecords'
  | 'profiles'
  | 'aiPresets'
  | 'aiProviders'
  | 'storageProviders'
  | 'pageOptions'
  | 'notifications'
  | 'jobs';

export interface BackupSectionDescriptor {
  key: BackupSectionKey;
  label: string;
  labelEn: string;
  description: string;
  descriptionEn: string;
  important: boolean;
}

export const BACKUP_SECTIONS: BackupSectionDescriptor[] = [
  {
    key: 'docs',
    label: 'Văn bản & Phiên bản',
    labelEn: 'Documents & History',
    description: 'Toàn bộ tài liệu đã soạn thảo cùng lịch sử phiên bản lưu cục bộ.',
    descriptionEn: 'All authored documents and their local version snapshots.',
    important: true,
  },
  {
    key: 'templates',
    label: 'Mẫu Template Word & Excel',
    labelEn: 'Word & Excel Templates',
    description: 'Toàn bộ biểu mẫu .docx/.xlsx tùy chỉnh cùng cấu hình biến điền tự động.',
    descriptionEn: 'All custom .docx/.xlsx templates and placeholder variable schemas.',
    important: true,
  },
  {
    key: 'vnJsonTemplates',
    label: 'Mẫu JSON Nghị định 30/2020',
    labelEn: 'Decree 30/2020 JSON Templates',
    description: 'Kho cấu trúc văn bản hành chính NĐ 30/2020 lưu dạng JSON trong IndexedDB.',
    descriptionEn: 'Structured Vietnamese official document JSON templates stored in IndexedDB.',
    important: true,
  },
  {
    key: 'autoSaveDrafts',
    label: 'Bản nháp tự động lưu (30s)',
    labelEn: '30s Auto-Save Drafts',
    description: 'Bản nháp gần nhất của trình soạn thảo Editor và biểu mẫu đang điền dở.',
    descriptionEn: 'Latest periodic 30-second auto-saved drafts from Editor and Templates.',
    important: true,
  },
  {
    key: 'contractLibrary',
    label: 'Thư viện Hợp đồng (Danh bạ, Kho hàng, Bộ mẫu)',
    labelEn: 'Contract Studio Library',
    description: 'Danh bạ Bên A/B, Kho hàng hóa/dịch vụ, Căn cứ pháp lý, Điều khoản và Bộ mẫu tùy chỉnh.',
    descriptionEn: 'Saved counterparties, catalog items, legal citations, clauses, and custom packs.',
    important: true,
  },
  {
    key: 'contractCases',
    label: 'Hồ sơ Hợp đồng đã lập',
    labelEn: 'Contract Cases & Dossiers',
    description: 'Toàn bộ các bộ hợp đồng đa chứng từ đã soạn trong Contract Studio.',
    descriptionEn: 'All multi-document contract dossiers authored in Contract Studio.',
    important: true,
  },
  {
    key: 'biddingProjects',
    label: 'Hồ sơ Đấu thầu & Tiến độ',
    labelEn: 'Bidding Projects & Checklists',
    description: 'Toàn bộ gói thầu, tiến độ 7 giai đoạn Chủ đầu tư/Nhà thầu và tệp đính kèm.',
    descriptionEn: 'All bidding packages, 7-stage investor/contractor workflows, and deliverables.',
    important: true,
  },
  {
    key: 'capacityProfile',
    label: 'Hồ sơ Năng lực Nhà thầu',
    labelEn: 'Contractor Capacity Profile',
    description: 'Danh sách hợp đồng tương tự, nhân sự chủ chốt, chứng chỉ và tài chính 3 năm.',
    descriptionEn: 'Similar contracts, key personnel certificates, and multi-year financial capacity.',
    important: true,
  },
  {
    key: 'dispatchRecords',
    label: 'Sổ Công văn Đến / Đi',
    labelEn: 'Dispatch Book Records',
    description: 'Toàn bộ sổ đăng ký công văn đến/đi, hạn xử lý SLA và liên kết gói thầu.',
    descriptionEn: 'Incoming/outgoing dispatch registers, SLA deadlines, and package links.',
    important: true,
  },
  {
    key: 'profiles',
    label: 'Bộ quy chuẩn thể thức VN',
    labelEn: 'VN Style Profiles',
    description: 'Các bộ quy chuẩn NĐ 30/2020 và quy chuẩn tùy chỉnh của bạn.',
    descriptionEn: 'Decree 30/2020 and custom administrative formatting profiles.',
    important: true,
  },
  {
    key: 'aiPresets',
    label: 'AI Prompt Presets',
    labelEn: 'AI Prompt Presets',
    description: 'Danh sách preset trích xuất bảng giá, CSV/JSON và mẫu prompt tùy chỉnh.',
    descriptionEn: 'Saved extraction presets, CSV/JSON templates, and custom prompts.',
    important: true,
  },
  {
    key: 'aiProviders',
    label: 'Cấu hình Nhà cung cấp AI',
    labelEn: 'AI Provider Configs',
    description: 'Danh sách nhà cung cấp AI, endpoint, model mặc định (không gồm khóa bí mật khi lên cloud).',
    descriptionEn: 'AI provider endpoints and model selections (secrets excluded on cloud).',
    important: true,
  },
  {
    key: 'storageProviders',
    label: 'Cấu hình Kho lưu trữ TM-Hub',
    labelEn: 'TM-Hub Storage Configs',
    description: 'Danh sách kết nối R2, S3, Cloudinary, Backblaze, Pexels... (chỉ siêu dữ liệu khi lên cloud).',
    descriptionEn: 'Connected storage & media provider settings (metadata only on cloud).',
    important: true,
  },
  {
    key: 'pageOptions',
    label: 'Tùy chọn từng trang (localStorage)',
    labelEn: 'Per-Page UI Options',
    description: 'Các tùy chọn đã lưu theo từng trang, giao diện sáng/tối và ngôn ngữ.',
    descriptionEn: 'Saved per-page options, theme preference, badge mode, and locale.',
    important: true,
  },
  {
    key: 'notifications',
    label: 'Thông báo & Cài đặt nhắc việc',
    labelEn: 'Notifications & Preferences',
    description: 'Cài đặt thông báo đẩy và lịch sử thông báo cục bộ.',
    descriptionEn: 'Notification preferences and local notification feed.',
    important: false,
  },
  {
    key: 'jobs',
    label: 'Nhật ký tác vụ xử lý',
    labelEn: 'Activity & Job Logs',
    description: 'Lịch sử các tác vụ chuyển đổi, ghép/tách PDF và trích xuất AI.',
    descriptionEn: 'History of conversion, PDF processing, and AI extraction jobs.',
    important: false,
  },
];

export const ALL_BACKUP_SECTION_KEYS: BackupSectionKey[] = BACKUP_SECTIONS.map((s) => s.key);

export const IMPORTANT_BACKUP_SECTION_KEYS: BackupSectionKey[] = BACKUP_SECTIONS.filter(
  (s) => s.important
).map((s) => s.key);

export interface BackupCounts {
  docs: number;
  templates?: number;
  vnJsonTemplates?: number;
  autoSaveDrafts?: number;
  contractLibrary?: number;
  contractCases?: number;
  biddingProjects?: number;
  capacityProfile?: number;
  dispatchRecords?: number;
  profiles: number;
  aiPresets: number;
  aiProviders: number;
  storageProviders: number;
  pageOptions: number;
  notifications: number;
  jobs: number;
}

export interface BackupPayloadData {
  docs?: StoredDoc[];
  templates?: DocumentTemplateRecord[];
  vnJsonTemplates?: VnJsonTemplateRecord[];
  autoSaveDrafts?: AutoSaveDraftBundle;
  contractLibrary?: ContractLibrarySnapshot;
  contractCases?: ContractCase[];
  biddingProjects?: BiddingProject[];
  capacityProfile?: CapacityProfile;
  dispatchRecords?: DispatchRecord[];
  profiles?: StyleProfile[];
  aiPresets?: AiPromptPreset[];
  aiProviders?: UserAiProvider[];
  storageProviders?: UserStorageProvider[];
  pageOptions?: Record<string, string>;
  notifications?: {
    items: AppNotification[];
    settings: NotificationSettings | null;
  };
  jobs?: JobRecord[];
  /** Strictly local-file only (never uploaded to MongoDB cloud) */
  localSecrets?: {
    providerSecrets: Record<string, string>;
    providerCredentials: Record<string, Record<string, string>>;
  };
}

export interface TmBackupArchive {
  app: 'tm-document';
  schemaVersion: number;
  appVersion: string;
  label: string;
  note: string;
  scopeMode: 'full' | 'selective';
  sections: BackupSectionKey[];
  counts: BackupCounts;
  createdAt: string;
  integrity?: {
    algorithm: 'SHA-256';
    sha256: string;
  };
  data: BackupPayloadData;
}

export interface EncryptedBackupEnvelope {
  app: 'tm-document';
  encrypted: true;
  schema: 'tm-document-encrypted-backup-v1';
  cipher: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltBase64: string;
  ivBase64: string;
  ciphertextBase64: string;
  label: string;
  createdAt: string;
}

const KNOWN_APP_LOCAL_KEYS = new Set([
  'tm_doc_theme',
  'tm_doc_badge_mode',
  'tm_doc_lang',
  'tm_doc_util_editor_engine_v1',
  'tm_doc_util_favorite_icons_v1',
  'tm_doc_contract_prefs_v1',
  'tm_doc_spell_custom_dict_v1',
]);

function readAppLocalStorageOptions(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  const out: Record<string, string> = {};
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if (k.startsWith(PAGE_OPTIONS_PREFIX) || KNOWN_APP_LOCAL_KEYS.has(k)) {
        const val = window.localStorage.getItem(k);
        if (val !== null) out[k] = val;
      }
    }
  } catch {
    // ignore storage errors
  }
  return out;
}

function countAutoDrafts(bundle?: AutoSaveDraftBundle | null): number {
  if (!bundle) return 0;
  return (bundle.editorDraft ? 1 : 0) + (bundle.templateDraft ? 1 : 0);
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export async function computePayloadSha256(data: BackupPayloadData): Promise<string> {
  const encoded = new TextEncoder().encode(JSON.stringify(data));
  const digest = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function isEncryptedBackupJson(rawText: string): boolean {
  try {
    const parsed = JSON.parse(rawText) as Record<string, unknown>;
    return (
      Boolean(parsed) &&
      typeof parsed === 'object' &&
      parsed.app === 'tm-document' &&
      parsed.encrypted === true &&
      typeof parsed.ciphertextBase64 === 'string'
    );
  } catch {
    return false;
  }
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as unknown as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackupArchive(
  archive: TmBackupArchive,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 6) {
    throw new Error('Mật khẩu mã hóa sao lưu phải có ít nhất 6 ký tự.');
  }
  const iterations = 150_000;
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(cleanPass, salt, iterations);
  const plaintext = new TextEncoder().encode(JSON.stringify(archive));
  const ciphertextBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as unknown as BufferSource },
    key,
    plaintext
  );
  return {
    app: 'tm-document',
    encrypted: true,
    schema: 'tm-document-encrypted-backup-v1',
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations,
    saltBase64: bytesToBase64(salt),
    ivBase64: bytesToBase64(iv),
    ciphertextBase64: bytesToBase64(new Uint8Array(ciphertextBuf)),
    label: archive.label,
    createdAt: archive.createdAt,
  };
}

export async function decryptBackupArchive(
  rawText: string,
  passphrase: string
): Promise<TmBackupArchive> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp JSON mã hóa không hợp lệ.');
  }
  const env = parsed as Partial<EncryptedBackupEnvelope>;
  if (
    env.app !== 'tm-document' ||
    env.encrypted !== true ||
    !env.saltBase64 ||
    !env.ivBase64 ||
    !env.ciphertextBase64
  ) {
    throw new Error('Cấu trúc tệp sao lưu mã hóa không hợp lệ.');
  }
  const salt = base64ToBytes(env.saltBase64);
  const iv = base64ToBytes(env.ivBase64);
  const ciphertext = base64ToBytes(env.ciphertextBase64);
  const iterations =
    typeof env.iterations === 'number' && env.iterations >= 50_000 && env.iterations <= 1_000_000
      ? env.iterations
      : 150_000;
  const key = await deriveAesKey(passphrase.trim(), salt, iterations);
  let decryptedBuf: ArrayBuffer;
  try {
    decryptedBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as unknown as BufferSource },
      key,
      ciphertext as unknown as BufferSource
    );
  } catch {
    throw new Error('Mật khẩu giải mã không đúng hoặc tệp sao lưu đã bị chỉnh sửa.');
  }
  const plaintext = new TextDecoder().decode(decryptedBuf);
  return parseAndValidateBackupJson(plaintext);
}

export async function verifyArchiveIntegrity(
  archive: TmBackupArchive
): Promise<'verified' | 'mismatch' | 'unsigned'> {
  if (!archive.integrity?.sha256) return 'unsigned';
  try {
    const computed = await computePayloadSha256(archive.data);
    return computed === archive.integrity.sha256 ? 'verified' : 'mismatch';
  } catch {
    return 'unsigned';
  }
}

export async function getLiveBackupCounts(): Promise<BackupCounts> {
  const [
    docs,
    templates,
    vnJsonTemplates,
    autoDrafts,
    contractLib,
    contractCases,
    biddingProjects,
    capacityProfile,
    dispatchRecords,
    profiles,
    aiPresets,
    aiProviders,
    storageProviders,
    notifications,
    jobs,
  ] = await Promise.all([
    listDocs(),
    listDocumentTemplates(),
    listVnJsonTemplates(),
    getAllAutoSaveDrafts(),
    exportContractLibrarySnapshot().catch(() => ({
      parties: [],
      catalog: [],
      citations: [],
      clauses: [],
      customPacks: [],
    })),
    listContractCases().catch(() => []),
    listBiddingProjects().catch(() => []),
    loadCapacityProfile().catch(() => null),
    listDispatchRecords().catch(() => []),
    listProfiles(),
    listAiPresets(),
    listAiProviders(),
    listStorageProviders(),
    listNotifications(),
    listJobs(),
  ]);
  const pageOptions = readAppLocalStorageOptions();
  const libCount =
    contractLib.parties.length + contractLib.catalog.length + contractLib.customPacks.length;
  return {
    docs: docs.length,
    templates: templates.length,
    vnJsonTemplates: vnJsonTemplates.length,
    autoSaveDrafts: countAutoDrafts(autoDrafts),
    contractLibrary: libCount,
    contractCases: contractCases.length,
    biddingProjects: biddingProjects.length,
    capacityProfile: capacityProfile
      ? capacityProfile.similarContracts.length + capacityProfile.personnel.length
      : 0,
    dispatchRecords: dispatchRecords.length,
    profiles: profiles.length,
    aiPresets: aiPresets.length,
    aiProviders: aiProviders.length,
    storageProviders: storageProviders.length,
    pageOptions: Object.keys(pageOptions).length,
    notifications: notifications.length,
    jobs: jobs.length,
  };
}

export async function collectBackupSnapshot(options: {
  sections: BackupSectionKey[];
  label: string;
  note?: string;
  includeLocalSecrets?: boolean;
}): Promise<TmBackupArchive> {
  const uniqueSections = Array.from(new Set(options.sections));
  const data: BackupPayloadData = {};
  const counts: BackupCounts = {
    docs: 0,
    templates: 0,
    vnJsonTemplates: 0,
    autoSaveDrafts: 0,
    contractLibrary: 0,
    contractCases: 0,
    biddingProjects: 0,
    capacityProfile: 0,
    dispatchRecords: 0,
    profiles: 0,
    aiPresets: 0,
    aiProviders: 0,
    storageProviders: 0,
    pageOptions: 0,
    notifications: 0,
    jobs: 0,
  };

  if (uniqueSections.includes('docs')) {
    const docs = await listDocs();
    data.docs = docs;
    counts.docs = docs.length;
  }
  if (uniqueSections.includes('templates')) {
    const templates = await listDocumentTemplates();
    data.templates = templates;
    counts.templates = templates.length;
  }
  if (uniqueSections.includes('vnJsonTemplates')) {
    const vnJsonTemplates = await listVnJsonTemplates();
    data.vnJsonTemplates = vnJsonTemplates;
    counts.vnJsonTemplates = vnJsonTemplates.length;
  }
  if (uniqueSections.includes('autoSaveDrafts')) {
    const autoSaveDrafts = await getAllAutoSaveDrafts();
    data.autoSaveDrafts = autoSaveDrafts;
    counts.autoSaveDrafts = countAutoDrafts(autoSaveDrafts);
  }
  if (uniqueSections.includes('contractLibrary')) {
    const contractLibrary = await exportContractLibrarySnapshot();
    data.contractLibrary = contractLibrary;
    counts.contractLibrary =
      contractLibrary.parties.length +
      contractLibrary.catalog.length +
      contractLibrary.customPacks.length;
  }
  if (uniqueSections.includes('contractCases')) {
    const contractCases = await listContractCases(true);
    data.contractCases = contractCases;
    counts.contractCases = contractCases.filter((c) => !c.deletedAt).length;
  }
  if (uniqueSections.includes('biddingProjects')) {
    const biddingProjects = await listBiddingProjects(true);
    data.biddingProjects = biddingProjects;
    counts.biddingProjects = biddingProjects.filter((p) => !p.deletedAt).length;
  }
  if (uniqueSections.includes('capacityProfile')) {
    const capacityProfile = await loadCapacityProfile();
    data.capacityProfile = capacityProfile;
    counts.capacityProfile =
      capacityProfile.similarContracts.length + capacityProfile.personnel.length;
  }
  if (uniqueSections.includes('dispatchRecords')) {
    const dispatchRecords = await listDispatchRecords();
    data.dispatchRecords = dispatchRecords;
    counts.dispatchRecords = dispatchRecords.length;
  }
  if (uniqueSections.includes('profiles')) {
    const profiles = await listProfiles();
    data.profiles = profiles;
    counts.profiles = profiles.length;
  }
  if (uniqueSections.includes('aiPresets')) {
    const presets = await listAiPresets();
    data.aiPresets = presets;
    counts.aiPresets = presets.length;
  }
  if (uniqueSections.includes('aiProviders')) {
    const aiProviders = await listAiProviders();
    data.aiProviders = aiProviders;
    counts.aiProviders = aiProviders.length;
  }
  if (uniqueSections.includes('storageProviders')) {
    const storageProviders = await listStorageProviders();
    data.storageProviders = storageProviders;
    counts.storageProviders = storageProviders.length;
  }
  if (uniqueSections.includes('pageOptions')) {
    const pageOptions = readAppLocalStorageOptions();
    data.pageOptions = pageOptions;
    counts.pageOptions = Object.keys(pageOptions).length;
  }
  if (uniqueSections.includes('notifications')) {
    const [items, settings] = await Promise.all([
      listNotifications(),
      getKvValue<NotificationSettings | null>('notification_settings', null),
    ]);
    data.notifications = { items, settings };
    counts.notifications = items.length;
  }
  if (uniqueSections.includes('jobs')) {
    const jobs = await listJobs();
    data.jobs = jobs;
    counts.jobs = jobs.length;
  }

  if (options.includeLocalSecrets) {
    const [providerSecrets, providerCredentials] = await Promise.all([
      getKvValue<Record<string, string>>('provider_secrets_v1', {}),
      getKvValue<Record<string, Record<string, string>>>('provider_credentials_v1', {}),
    ]);
    data.localSecrets = {
      providerSecrets,
      providerCredentials,
    };
  }

  const scopeMode: 'full' | 'selective' =
    uniqueSections.length === ALL_BACKUP_SECTION_KEYS.length ? 'full' : 'selective';

  let integrity: TmBackupArchive['integrity'];
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      integrity = {
        algorithm: 'SHA-256',
        sha256: await computePayloadSha256(data),
      };
    }
  } catch {
    integrity = undefined;
  }

  return {
    app: 'tm-document',
    schemaVersion: 3,
    appVersion: '1.0.0',
    label: options.label.trim() || 'TM Document Backup',
    note: (options.note || '').trim(),
    scopeMode,
    sections: uniqueSections,
    counts,
    createdAt: new Date().toISOString(),
    integrity,
    data,
  };
}

export function exportBackupToFile(
  archiveOrEnvelope: TmBackupArchive | EncryptedBackupEnvelope
): string {
  const now = new Date();
  const stamp = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    '-',
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
  ].join('');
  const suffix =
    'scopeMode' in archiveOrEnvelope ? archiveOrEnvelope.scopeMode : 'encrypted';
  const filename = `tm-document-backup-${suffix}-${stamp}.json`;
  const blob = new Blob([JSON.stringify(archiveOrEnvelope, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 2500);
  return filename;
}

export function parseAndValidateBackupJson(rawText: string): TmBackupArchive {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('Tệp JSON không hợp lệ hoặc bị hỏng.');
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Cấu trúc tệp sao lưu không đúng định dạng TM Document.');
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'tm-document' || !obj.data || typeof obj.data !== 'object') {
    throw new Error('Tệp này không phải bản sao lưu hợp lệ của TM Document.');
  }

  const data = obj.data as BackupPayloadData;
  const detectedSections = ALL_BACKUP_SECTION_KEYS.filter((k) => k in data);
  if (detectedSections.length === 0) {
    throw new Error('Bản sao lưu không chứa phân mục dữ liệu nào.');
  }

  const counts: BackupCounts = {
    docs: Array.isArray(data.docs) ? data.docs.length : 0,
    templates: Array.isArray(data.templates) ? data.templates.length : 0,
    vnJsonTemplates: Array.isArray(data.vnJsonTemplates) ? data.vnJsonTemplates.length : 0,
    autoSaveDrafts: countAutoDrafts(data.autoSaveDrafts),
    contractLibrary: data.contractLibrary
      ? (data.contractLibrary.parties?.length || 0) +
        (data.contractLibrary.catalog?.length || 0) +
        (data.contractLibrary.customPacks?.length || 0)
      : 0,
    contractCases: Array.isArray(data.contractCases) ? data.contractCases.length : 0,
    biddingProjects: Array.isArray(data.biddingProjects) ? data.biddingProjects.length : 0,
    capacityProfile: data.capacityProfile
      ? (data.capacityProfile.similarContracts?.length || 0) +
        (data.capacityProfile.personnel?.length || 0)
      : 0,
    dispatchRecords: Array.isArray(data.dispatchRecords) ? data.dispatchRecords.length : 0,
    profiles: Array.isArray(data.profiles) ? data.profiles.length : 0,
    aiPresets: Array.isArray(data.aiPresets) ? data.aiPresets.length : 0,
    aiProviders: Array.isArray(data.aiProviders) ? data.aiProviders.length : 0,
    storageProviders: Array.isArray(data.storageProviders) ? data.storageProviders.length : 0,
    pageOptions:
      data.pageOptions && typeof data.pageOptions === 'object'
        ? Object.keys(data.pageOptions).length
        : 0,
    notifications: Array.isArray(data.notifications?.items) ? data.notifications.items.length : 0,
    jobs: Array.isArray(data.jobs) ? data.jobs.length : 0,
  };

  const rawIntegrity =
    obj.integrity && typeof obj.integrity === 'object'
      ? (obj.integrity as Record<string, unknown>)
      : null;
  const integrity =
    rawIntegrity &&
    rawIntegrity.algorithm === 'SHA-256' &&
    typeof rawIntegrity.sha256 === 'string' &&
    /^[a-f0-9]{64}$/i.test(rawIntegrity.sha256)
      ? { algorithm: 'SHA-256' as const, sha256: rawIntegrity.sha256 }
      : undefined;

  return {
    app: 'tm-document',
    schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 3,
    appVersion: typeof obj.appVersion === 'string' ? obj.appVersion : '1.0.0',
    label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : 'Imported Backup',
    note: typeof obj.note === 'string' ? obj.note : '',
    scopeMode: detectedSections.length === ALL_BACKUP_SECTION_KEYS.length ? 'full' : 'selective',
    sections: detectedSections,
    counts,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : new Date().toISOString(),
    integrity,
    data,
  };
}

export async function restoreBackupSnapshot(
  archive: TmBackupArchive,
  selectedSections: BackupSectionKey[],
  mode: 'merge' | 'replace',
  restoreLocalSecrets = false
): Promise<{ restoredSections: BackupSectionKey[]; itemCount: number }> {
  const data = archive.data;
  const restoredSections: BackupSectionKey[] = [];
  let itemCount = 0;

  if (selectedSections.includes('docs') && Array.isArray(data.docs)) {
    if (mode === 'replace') {
      const existing = await listDocs();
      await Promise.all(existing.map((d) => deleteDoc(d.id)));
    }
    for (const doc of data.docs) {
      if (doc && typeof doc.id === 'string' && doc.model) {
        await saveDoc(doc, 'Khôi phục từ bản sao lưu');
        itemCount++;
      }
    }
    restoredSections.push('docs');
  }

  if (selectedSections.includes('templates') && Array.isArray(data.templates)) {
    if (mode === 'replace') {
      await bulkSaveDocumentTemplates(data.templates);
      itemCount += data.templates.length;
    } else {
      const existing = await listDocumentTemplates();
      const map = new Map<string, DocumentTemplateRecord>();
      for (const tpl of existing) map.set(tpl.id, tpl);
      for (const tpl of data.templates) {
        if (tpl && typeof tpl.id === 'string' && typeof tpl.contentBase64 === 'string') {
          map.set(tpl.id, tpl);
          itemCount++;
        }
      }
      await bulkSaveDocumentTemplates(Array.from(map.values()));
    }
    restoredSections.push('templates');
  }

  if (selectedSections.includes('vnJsonTemplates') && Array.isArray(data.vnJsonTemplates)) {
    const validIncoming = data.vnJsonTemplates.filter(
      (item): item is VnJsonTemplateRecord =>
        Boolean(item) && typeof item.id === 'string' && Boolean(item.model)
    );
    if (mode === 'replace') {
      await setKvValue(VN_JSON_TEMPLATES_KV_KEY, validIncoming);
      itemCount += validIncoming.length;
    } else {
      const existing = await listVnJsonTemplates();
      const map = new Map<string, VnJsonTemplateRecord>();
      for (const tpl of existing) map.set(tpl.id, tpl);
      for (const tpl of validIncoming) {
        map.set(tpl.id, tpl);
        itemCount++;
      }
      await setKvValue(VN_JSON_TEMPLATES_KV_KEY, Array.from(map.values()));
    }
    restoredSections.push('vnJsonTemplates');
  }

  if (selectedSections.includes('autoSaveDrafts') && data.autoSaveDrafts) {
    if (mode === 'replace') {
      await Promise.all([clearEditorAutoDraft(), clearTemplateAutoDraft()]);
    }
    itemCount += await restoreAutoSaveDrafts(data.autoSaveDrafts);
    restoredSections.push('autoSaveDrafts');
  }

  if (selectedSections.includes('contractLibrary') && data.contractLibrary) {
    itemCount += await restoreContractLibrarySnapshot(data.contractLibrary, mode);
    restoredSections.push('contractLibrary');
  }

  if (selectedSections.includes('contractCases') && Array.isArray(data.contractCases)) {
    itemCount += await restoreContractCasesSnapshot(data.contractCases, mode);
    restoredSections.push('contractCases');
  }

  if (selectedSections.includes('biddingProjects') && Array.isArray(data.biddingProjects)) {
    itemCount += await restoreBiddingProjectsSnapshot(data.biddingProjects, mode);
    restoredSections.push('biddingProjects');
  }

  if (selectedSections.includes('capacityProfile') && data.capacityProfile) {
    const ok = await restoreCapacityProfileSnapshot(data.capacityProfile);
    if (ok) itemCount += 1;
    restoredSections.push('capacityProfile');
  }

  if (selectedSections.includes('dispatchRecords') && Array.isArray(data.dispatchRecords)) {
    itemCount += await restoreDispatchRecordsSnapshot(data.dispatchRecords, mode);
    restoredSections.push('dispatchRecords');
  }

  if (selectedSections.includes('profiles') && Array.isArray(data.profiles)) {
    if (mode === 'replace') {
      const existing = await listProfiles();
      await Promise.all(existing.filter((p) => !p.isSystem).map((p) => deleteProfile(p.id)));
    }
    for (const prof of data.profiles) {
      if (prof && typeof prof.id === 'string') {
        await saveProfile(prof);
        itemCount++;
      }
    }
    restoredSections.push('profiles');
  }

  if (selectedSections.includes('aiPresets') && Array.isArray(data.aiPresets)) {
    if (mode === 'replace') {
      await bulkSaveAiPresets(data.aiPresets);
      itemCount += data.aiPresets.length;
    } else {
      const existing = await listAiPresets();
      const map = new Map<string, AiPromptPreset>();
      for (const p of existing) map.set(p.id, p);
      for (const p of data.aiPresets) {
        if (p && typeof p.id === 'string') {
          map.set(p.id, p);
          itemCount++;
        }
      }
      await bulkSaveAiPresets(Array.from(map.values()));
    }
    restoredSections.push('aiPresets');
  }

  if (selectedSections.includes('aiProviders') && Array.isArray(data.aiProviders)) {
    if (mode === 'replace') {
      await setKvValue('ai_providers_v2', data.aiProviders);
      itemCount += data.aiProviders.length;
    } else {
      for (const prov of data.aiProviders) {
        if (prov && typeof prov.id === 'string') {
          await saveAiProvider(prov);
          itemCount++;
        }
      }
    }
    restoredSections.push('aiProviders');
  }

  if (selectedSections.includes('storageProviders') && Array.isArray(data.storageProviders)) {
    if (mode === 'replace') {
      await setKvValue('storage_providers_v2', data.storageProviders);
      itemCount += data.storageProviders.length;
    } else {
      for (const st of data.storageProviders) {
        if (st && typeof st.id === 'string') {
          await saveStorageProvider(st);
          itemCount++;
        }
      }
    }
    restoredSections.push('storageProviders');
  }

  if (
    selectedSections.includes('pageOptions') &&
    data.pageOptions &&
    typeof data.pageOptions === 'object' &&
    typeof window !== 'undefined'
  ) {
    for (const [k, v] of Object.entries(data.pageOptions)) {
      if (
        typeof v === 'string' &&
        (k.startsWith(PAGE_OPTIONS_PREFIX) || KNOWN_APP_LOCAL_KEYS.has(k))
      ) {
        try {
          window.localStorage.setItem(k, v);
          itemCount++;
        } catch {
          // ignore quota error
        }
      }
    }
    restoredSections.push('pageOptions');
  }

  if (selectedSections.includes('notifications') && data.notifications) {
    if (mode === 'replace') {
      await clearNotifications();
    }
    if (data.notifications.settings) {
      await setKvValue('notification_settings', data.notifications.settings);
    }
    if (Array.isArray(data.notifications.items)) {
      for (const n of data.notifications.items.slice(0, 50)) {
        if (n && typeof n.title === 'string') {
          await addNotificationRecord({
            title: n.title,
            body: n.body || '',
            category: n.category || 'system',
            targetView: n.targetView,
          });
          itemCount++;
        }
      }
    }
    restoredSections.push('notifications');
  }

  if (selectedSections.includes('jobs') && Array.isArray(data.jobs)) {
    if (mode === 'replace') {
      await clearJobs();
    }
    for (const job of data.jobs.slice(0, 100)) {
      if (job && typeof job.id === 'string') {
        await saveJob(job);
        itemCount++;
      }
    }
    restoredSections.push('jobs');
  }

  if (restoreLocalSecrets && data.localSecrets) {
    if (
      data.localSecrets.providerSecrets &&
      typeof data.localSecrets.providerSecrets === 'object'
    ) {
      const existing = await getKvValue<Record<string, string>>('provider_secrets_v1', {});
      await setKvValue('provider_secrets_v1', {
        ...(mode === 'merge' ? existing : {}),
        ...data.localSecrets.providerSecrets,
      });
    }
    if (
      data.localSecrets.providerCredentials &&
      typeof data.localSecrets.providerCredentials === 'object'
    ) {
      const existing = await getKvValue<Record<string, Record<string, string>>>(
        'provider_credentials_v1',
        {}
      );
      await setKvValue('provider_credentials_v1', {
        ...(mode === 'merge' ? existing : {}),
        ...data.localSecrets.providerCredentials,
      });
    }
    await hydrateSessionSecrets();
  }

  invalidateMemoryCache();
  return { restoredSections, itemCount };
}
