import mongoose, { Schema, type Connection, type Model } from 'mongoose';
import { createMongoConnectionManager } from '@tuanmjnh/tm-mongo';

const POOL_NAME = 'tm-document-main';

const mongoManager = createMongoConnectionManager<Connection>({
  createConnection: (uri, options) => mongoose.createConnection(uri, options),
  cooldownMs: 15_000,
});

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI && process.env.MONGODB_URI.trim().length > 0);
}

export function getMongoDbName(): string {
  const raw = process.env.MONGODB_DB_NAME?.trim();
  return raw || 'tm-document';
}

export async function getMongoConnection(): Promise<Connection | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  const authSource = process.env.MONGODB_AUTH_SOURCE?.trim() || undefined;
  return mongoManager.get(uri, getMongoDbName(), POOL_NAME, {
    maxPoolSize: 4,
    serverSelectionTimeoutMS: 6000,
    socketTimeoutMS: 20_000,
    connectTimeoutMS: 6000,
    authSource,
  });
}

// --- Account Document Schema (tm_accounts) ---
export interface TmAccountDoc {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  provider: 'google';
  role: 'owner' | 'member';
  projectTag: string;
  firebaseProjectId: string;
  lastLoginAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TmAccountSchema = new Schema<TmAccountDoc>(
  {
    uid: { type: String, required: true, unique: true, index: true, maxlength: 128 },
    email: { type: String, required: true, index: true, maxlength: 256 },
    displayName: { type: String, default: '', maxlength: 160 },
    photoURL: { type: String, default: '', maxlength: 1000 },
    provider: { type: String, enum: ['google'], default: 'google' },
    role: { type: String, enum: ['owner', 'member'], default: 'member' },
    projectTag: { type: String, default: 'tm-document', maxlength: 80 },
    firebaseProjectId: { type: String, default: '', maxlength: 128 },
    lastLoginAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'tm_accounts',
    timestamps: true,
  }
);

// --- Cloud Backup Snapshot Schema (tm_backups) ---
export interface TmBackupCounts {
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

export interface TmBackupDoc {
  uid: string;
  email: string;
  label: string;
  note: string;
  appVersion: string;
  schemaVersion: number;
  scopeMode: 'full' | 'selective';
  sections: string[];
  counts: TmBackupCounts;
  sizeBytes: number;
  checksumSha256: string;
  payload: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const TmBackupSchema = new Schema<TmBackupDoc>(
  {
    uid: { type: String, required: true, index: true, maxlength: 128 },
    email: { type: String, default: '', maxlength: 256 },
    label: { type: String, required: true, maxlength: 120 },
    note: { type: String, default: '', maxlength: 300 },
    appVersion: { type: String, default: '1.0.0', maxlength: 32 },
    schemaVersion: { type: Number, default: 2 },
    scopeMode: { type: String, enum: ['full', 'selective'], default: 'full' },
    sections: { type: [String], default: [] },
    counts: {
      docs: { type: Number, default: 0 },
      templates: { type: Number, default: 0 },
      vnJsonTemplates: { type: Number, default: 0 },
      autoSaveDrafts: { type: Number, default: 0 },
      contractLibrary: { type: Number, default: 0 },
      contractCases: { type: Number, default: 0 },
      biddingProjects: { type: Number, default: 0 },
      capacityProfile: { type: Number, default: 0 },
      dispatchRecords: { type: Number, default: 0 },
      profiles: { type: Number, default: 0 },
      aiPresets: { type: Number, default: 0 },
      aiProviders: { type: Number, default: 0 },
      storageProviders: { type: Number, default: 0 },
      pageOptions: { type: Number, default: 0 },
      notifications: { type: Number, default: 0 },
      jobs: { type: Number, default: 0 },
    },
    sizeBytes: { type: Number, default: 0 },
    checksumSha256: { type: String, default: '', maxlength: 128 },
    payload: { type: Schema.Types.Mixed, required: true },
  },
  {
    collection: 'tm_backups',
    timestamps: true,
  }
);

TmBackupSchema.index({ uid: 1, createdAt: -1 });

// --- Contract Studio Per-User Workspace Schema (tm_contract_workspaces) ---
export interface TmContractWorkspaceDoc {
  uid: string;
  email: string;
  library: Record<string, unknown>;
  cases: unknown[];
  sizeBytes: number;
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TmContractWorkspaceSchema = new Schema<TmContractWorkspaceDoc>(
  {
    uid: { type: String, required: true, unique: true, index: true, maxlength: 128 },
    email: { type: String, default: '', maxlength: 256 },
    library: { type: Schema.Types.Mixed, default: () => ({}) },
    cases: { type: Schema.Types.Mixed, default: () => [] },
    sizeBytes: { type: Number, default: 0 },
    lastSyncedAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'tm_contract_workspaces',
    timestamps: true,
  }
);

// --- Bidding Tracker Per-User Workspace Schema (tm_bidding_workspaces) ---
export interface TmBiddingWorkspaceDoc {
  uid: string;
  email: string;
  projects: unknown[];
  sizeBytes: number;
  lastSyncedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const TmBiddingWorkspaceSchema = new Schema<TmBiddingWorkspaceDoc>(
  {
    uid: { type: String, required: true, unique: true, index: true, maxlength: 128 },
    email: { type: String, default: '', maxlength: 256 },
    projects: { type: Schema.Types.Mixed, default: () => [] },
    sizeBytes: { type: Number, default: 0 },
    lastSyncedAt: { type: Date, default: () => new Date() },
  },
  {
    collection: 'tm_bidding_workspaces',
    timestamps: true,
  }
);

export function getMongoModels(conn: Connection): {
  Account: Model<TmAccountDoc>;
  Backup: Model<TmBackupDoc>;
  ContractWorkspace: Model<TmContractWorkspaceDoc>;
  BiddingWorkspace: Model<TmBiddingWorkspaceDoc>;
} {
  const Account =
    (conn.models.TmAccount as Model<TmAccountDoc> | undefined) ||
    conn.model<TmAccountDoc>('TmAccount', TmAccountSchema);
  const Backup =
    (conn.models.TmBackup as Model<TmBackupDoc> | undefined) ||
    conn.model<TmBackupDoc>('TmBackup', TmBackupSchema);
  const ContractWorkspace =
    (conn.models.TmContractWorkspace as Model<TmContractWorkspaceDoc> | undefined) ||
    conn.model<TmContractWorkspaceDoc>('TmContractWorkspace', TmContractWorkspaceSchema);
  const BiddingWorkspace =
    (conn.models.TmBiddingWorkspace as Model<TmBiddingWorkspaceDoc> | undefined) ||
    conn.model<TmBiddingWorkspaceDoc>('TmBiddingWorkspace', TmBiddingWorkspaceSchema);

  return { Account, Backup, ContractWorkspace, BiddingWorkspace };
}
