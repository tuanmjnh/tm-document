import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyFirebaseBearerToken } from '@/lib/firebase/server-auth';
import {
  getMongoConnection,
  getMongoModels,
  isMongoConfigured,
} from '@/lib/mongo/connection';

const VALID_SECTIONS = [
  'docs',
  'templates',
  'vnJsonTemplates',
  'autoSaveDrafts',
  'contractLibrary',
  'contractCases',
  'biddingProjects',
  'capacityProfile',
  'dispatchRecords',
  'profiles',
  'aiPresets',
  'aiProviders',
  'storageProviders',
  'pageOptions',
  'notifications',
  'jobs',
] as const;

const CreateBackupSchema = z.object({
  label: z.string().trim().min(1).max(120),
  note: z.string().trim().max(300).optional().default(''),
  appVersion: z.string().trim().max(32).optional().default('1.0.0'),
  schemaVersion: z.number().int().min(1).max(10).optional().default(2),
  scopeMode: z.enum(['full', 'selective']).default('full'),
  sections: z.array(z.enum(VALID_SECTIONS)).min(1).max(VALID_SECTIONS.length),
  counts: z.object({
    docs: z.number().int().min(0).default(0),
    templates: z.number().int().min(0).optional().default(0),
    vnJsonTemplates: z.number().int().min(0).optional().default(0),
    autoSaveDrafts: z.number().int().min(0).optional().default(0),
    contractLibrary: z.number().int().min(0).optional().default(0),
    contractCases: z.number().int().min(0).optional().default(0),
    biddingProjects: z.number().int().min(0).optional().default(0),
    capacityProfile: z.number().int().min(0).optional().default(0),
    dispatchRecords: z.number().int().min(0).optional().default(0),
    profiles: z.number().int().min(0).default(0),
    aiPresets: z.number().int().min(0).default(0),
    aiProviders: z.number().int().min(0).default(0),
    storageProviders: z.number().int().min(0).default(0),
    pageOptions: z.number().int().min(0).default(0),
    notifications: z.number().int().min(0).default(0),
    jobs: z.number().int().min(0).default(0),
  }),
  payload: z.record(z.string().max(40), z.unknown()),
});

const MAX_CLOUD_BACKUP_BYTES = 8 * 1024 * 1024; // 8 MB safety cap (well under MongoDB 16 MB BSON limit)
const MAX_SNAPSHOTS_PER_USER = 50;

export async function GET(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập Google để xem bản sao lưu.' } },
      { status: 401 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_NOT_CONFIGURED', message: 'Chưa cấu hình MONGODB_URI trên máy chủ.' } },
      { status: 503 }
    );
  }

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_UNAVAILABLE', message: 'Không thể kết nối tới MongoDB.' } },
      { status: 503 }
    );
  }

  try {
    const { Backup } = getMongoModels(conn);
    const items = await Backup.find({ uid: user.uid })
      .select('-payload')
      .sort({ createdAt: -1 })
      .limit(MAX_SNAPSHOTS_PER_USER)
      .lean();

    return NextResponse.json({
      ok: true,
      data: items.map((item) => ({
        id: String(item._id),
        label: item.label,
        note: item.note,
        appVersion: item.appVersion,
        schemaVersion: item.schemaVersion,
        scopeMode: item.scopeMode,
        sections: item.sections,
        counts: item.counts,
        sizeBytes: item.sizeBytes,
        checksumSha256: item.checksumSha256,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      })),
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_QUERY_ERROR', message: 'Không thể tải danh sách bản sao lưu.' } },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Vui lòng đăng nhập Google để sao lưu lên MongoDB.' } },
      { status: 401 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_NOT_CONFIGURED', message: 'Chưa cấu hình MONGODB_URI trên máy chủ.' } },
      { status: 503 }
    );
  }

  let parsed: z.infer<typeof CreateBackupSchema>;
  try {
    const raw = await req.json();
    parsed = CreateBackupSchema.parse(raw);
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu sao lưu không hợp lệ.',
          details: err instanceof Error ? err.message : undefined,
        },
      },
      { status: 400 }
    );
  }

  // Strip any secret key fields if accidentally sent (cloud backups never store raw local secrets)
  const sanitizedPayload: Record<string, unknown> = {};
  for (const key of parsed.sections) {
    if (key in parsed.payload) {
      sanitizedPayload[key] = parsed.payload[key];
    }
  }

  const serialized = JSON.stringify(sanitizedPayload);
  const sizeBytes = Buffer.byteLength(serialized, 'utf8');
  if (sizeBytes > MAX_CLOUD_BACKUP_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Bản sao lưu vượt quá giới hạn 8 MB cho mỗi snapshot MongoDB. Hãy chọn lọc bớt các mục không cần thiết.',
        },
      },
      { status: 413 }
    );
  }

  const checksumSha256 = crypto.createHash('sha256').update(serialized).digest('hex');

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_UNAVAILABLE', message: 'Không thể kết nối tới MongoDB.' } },
      { status: 503 }
    );
  }

  try {
    const { Backup } = getMongoModels(conn);
    const created = await Backup.create({
      uid: user.uid,
      email: user.email,
      label: parsed.label,
      note: parsed.note,
      appVersion: parsed.appVersion,
      schemaVersion: parsed.schemaVersion,
      scopeMode: parsed.scopeMode,
      sections: parsed.sections,
      counts: parsed.counts,
      sizeBytes,
      checksumSha256,
      payload: sanitizedPayload,
    });

    return NextResponse.json(
      {
        ok: true,
        data: {
          id: String(created._id),
          label: created.label,
          note: created.note,
          appVersion: created.appVersion,
          schemaVersion: created.schemaVersion,
          scopeMode: created.scopeMode,
          sections: created.sections,
          counts: created.counts,
          sizeBytes: created.sizeBytes,
          checksumSha256: created.checksumSha256,
          createdAt: created.createdAt,
        },
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_WRITE_ERROR', message: 'Không thể lưu bản sao lưu lên MongoDB.' } },
      { status: 500 }
    );
  }
}
