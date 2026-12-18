import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyFirebaseBearerToken } from '@/lib/firebase/server-auth';
import {
  getMongoConnection,
  getMongoModels,
  isMongoConfigured,
} from '@/lib/mongo/connection';
import {
  BiddingProjectSchema,
  type BiddingAuditEntry,
  type BiddingProject,
} from '@/shared/bidding/schema';

const MAX_SYNC_PAYLOAD_BYTES = 8 * 1024 * 1024; // 8 MB limit

const SyncBodySchema = z.object({
  projects: z.array(BiddingProjectSchema).max(300).default([]),
  clientUpdatedAt: z.string().max(64).optional(),
});

function mergeAuditLogs(
  prevLogs: BiddingAuditEntry[] | undefined,
  nextLogs: BiddingAuditEntry[] | undefined
): BiddingAuditEntry[] {
  const byId = new Map<string, BiddingAuditEntry>();
  for (const item of prevLogs || []) {
    if (item && typeof item.id === 'string') byId.set(item.id, item);
  }
  for (const item of nextLogs || []) {
    if (item && typeof item.id === 'string') byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.at || '').localeCompare(a.at || ''))
    .slice(0, 200);
}

function mergeBiddingProjectsLww(
  existing: BiddingProject[],
  incoming: BiddingProject[]
): BiddingProject[] {
  const map = new Map<string, BiddingProject>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') map.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = map.get(item.id);
    if (!prev) {
      map.set(item.id, item);
    } else {
      const winner = (item.updatedAt || '') >= (prev.updatedAt || '') ? item : prev;
      map.set(item.id, {
        ...winner,
        auditLog: mergeAuditLogs(prev.auditLog, item.auditLog),
      });
    }
  }
  return Array.from(map.values());
}

export async function GET(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Vui lòng đăng nhập Google để đồng bộ hồ sơ Đấu thầu.',
        },
      },
      { status: 401 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_NOT_CONFIGURED',
          message: 'Chưa cấu hình MONGODB_URI trên máy chủ.',
        },
      },
      { status: 503 }
    );
  }

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'MONGO_UNAVAILABLE', message: 'Không thể kết nối tới MongoDB.' },
      },
      { status: 503 }
    );
  }

  try {
    const { BiddingWorkspace } = getMongoModels(conn);
    const doc = await BiddingWorkspace.findOne({ uid: user.uid }).lean();
    if (!doc) {
      return NextResponse.json({
        ok: true,
        data: { projects: [], updatedAt: null },
      });
    }

    return NextResponse.json({
      ok: true,
      data: {
        projects: Array.isArray(doc.projects) ? doc.projects : [],
        updatedAt:
          doc.lastSyncedAt?.toISOString?.() || doc.updatedAt?.toISOString?.() || null,
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_QUERY_ERROR',
          message: 'Không thể tải dữ liệu Đấu thầu từ máy chủ.',
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Vui lòng đăng nhập Google để đồng bộ hồ sơ Đấu thầu.',
        },
      },
      { status: 401 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_NOT_CONFIGURED',
          message: 'Chưa cấu hình MONGODB_URI trên máy chủ.',
        },
      },
      { status: 503 }
    );
  }

  let rawBody: string;
  try {
    rawBody = await req.text();
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_BODY', message: 'Không đọc được dữ liệu gửi lên.' } },
      { status: 400 }
    );
  }

  const byteSize = Buffer.byteLength(rawBody, 'utf8');
  if (byteSize > MAX_SYNC_PAYLOAD_BYTES) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'PAYLOAD_TOO_LARGE',
          message: 'Dữ liệu đồng bộ vượt quá giới hạn 8 MB.',
        },
      },
      { status: 413 }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawBody);
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_JSON', message: 'Dữ liệu JSON không hợp lệ.' } },
      { status: 400 }
    );
  }

  const parsed = SyncBodySchema.safeParse(jsonBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Cấu trúc dữ liệu gói thầu gửi lên không hợp lệ.',
        },
      },
      { status: 400 }
    );
  }

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'MONGO_UNAVAILABLE', message: 'Không thể kết nối tới MongoDB.' },
      },
      { status: 503 }
    );
  }

  try {
    const { BiddingWorkspace } = getMongoModels(conn);
    const existing = await BiddingWorkspace.findOne({ uid: user.uid }).lean();
    const prevProjects = Array.isArray(existing?.projects)
      ? (existing.projects as BiddingProject[])
      : [];

    const mergedProjects = mergeBiddingProjectsLww(prevProjects, parsed.data.projects);
    const now = new Date();
    const mergedBytes = Buffer.byteLength(JSON.stringify({ projects: mergedProjects }), 'utf8');

    await BiddingWorkspace.findOneAndUpdate(
      { uid: user.uid },
      {
        $set: {
          uid: user.uid,
          email: user.email || '',
          projects: mergedProjects,
          sizeBytes: mergedBytes,
          lastSyncedAt: now,
        },
      },
      { upsert: true, new: true }
    );

    return NextResponse.json({
      ok: true,
      data: {
        projects: mergedProjects,
        updatedAt: now.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_WRITE_ERROR',
          message: 'Không thể lưu dữ liệu đồng bộ Đấu thầu.',
        },
      },
      { status: 500 }
    );
  }
}
