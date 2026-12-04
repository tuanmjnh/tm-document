import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyFirebaseBearerToken } from '@/lib/firebase/server-auth';
import {
  getMongoConnection,
  getMongoModels,
  isMongoConfigured,
} from '@/lib/mongo/connection';
import {
  CatalogItemSchema,
  ClauseBlockSchema,
  ContractCaseSchema,
  ContractPackSchema,
  LegalCitationSchema,
  PartyProfileSchema,
} from '@/shared/contracts/schema';

const MAX_SYNC_PAYLOAD_BYTES = 8 * 1024 * 1024; // 8 MB safety limit

const SyncBodySchema = z.object({
  library: z.object({
    parties: z.array(PartyProfileSchema).max(500).default([]),
    catalog: z.array(CatalogItemSchema).max(2000).default([]),
    citations: z.array(LegalCitationSchema).max(500).default([]),
    clauses: z.array(ClauseBlockSchema).max(500).default([]),
    customPacks: z.array(ContractPackSchema).max(100).default([]),
  }),
  cases: z.array(ContractCaseSchema).max(500).default([]),
  clientUpdatedAt: z.string().max(64).optional(),
});

function mergeRecordsLww<T extends { id: string; updatedAt?: string }>(
  existing: T[],
  incoming: T[]
): T[] {
  const map = new Map<string, T>();
  for (const item of existing) {
    if (item && typeof item.id === 'string') map.set(item.id, item);
  }
  for (const item of incoming) {
    if (!item || typeof item.id !== 'string') continue;
    const prev = map.get(item.id);
    if (!prev || (item.updatedAt || '') >= (prev.updatedAt || '')) {
      map.set(item.id, item);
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
          message: 'Vui lòng đăng nhập Google để đồng bộ dữ liệu Hợp đồng.',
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
    const { ContractWorkspace } = getMongoModels(conn);
    const doc = await ContractWorkspace.findOne({ uid: user.uid }).lean();
    if (!doc) {
      return NextResponse.json({
        ok: true,
        data: {
          library: { parties: [], catalog: [], citations: [], clauses: [], customPacks: [] },
          cases: [],
          updatedAt: null,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      data: {
        library: doc.library || {},
        cases: Array.isArray(doc.cases) ? doc.cases : [],
        updatedAt: doc.lastSyncedAt?.toISOString?.() || doc.updatedAt?.toISOString?.() || null,
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'MONGO_QUERY_ERROR', message: 'Không thể tải dữ liệu Hợp đồng từ máy chủ.' },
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
          message: 'Vui lòng đăng nhập Google để đồng bộ dữ liệu Hợp đồng.',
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
      { ok: false, error: { code: 'INVALID_BODY', message: 'Không đọc được nội dung yêu cầu.' } },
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
          message: 'Cấu trúc dữ liệu hợp đồng gửi lên không hợp lệ.',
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
    const { ContractWorkspace } = getMongoModels(conn);
    const existing = await ContractWorkspace.findOne({ uid: user.uid }).lean();

    const prevLib = (existing?.library || {}) as Partial<z.infer<typeof SyncBodySchema>['library']>;
    const prevCases = Array.isArray(existing?.cases)
      ? (existing.cases as z.infer<typeof SyncBodySchema>['cases'])
      : [];

    const mergedLibrary = {
      parties: mergeRecordsLww(prevLib.parties || [], parsed.data.library.parties),
      catalog: mergeRecordsLww(prevLib.catalog || [], parsed.data.library.catalog),
      citations:
        parsed.data.library.citations.length > 0
          ? parsed.data.library.citations
          : prevLib.citations || [],
      clauses:
        parsed.data.library.clauses.length > 0
          ? parsed.data.library.clauses
          : prevLib.clauses || [],
      customPacks: mergeRecordsLww(prevLib.customPacks || [], parsed.data.library.customPacks),
    };

    const mergedCases = mergeRecordsLww(prevCases, parsed.data.cases);
    const now = new Date();
    const mergedBytes = Buffer.byteLength(
      JSON.stringify({ library: mergedLibrary, cases: mergedCases }),
      'utf8'
    );

    await ContractWorkspace.findOneAndUpdate(
      { uid: user.uid },
      {
        $set: {
          uid: user.uid,
          email: user.email || '',
          library: mergedLibrary,
          cases: mergedCases,
          sizeBytes: mergedBytes,
          lastSyncedAt: now,
        },
      },
      { upsert: true, new: true }
    );

    return NextResponse.json({
      ok: true,
      data: {
        library: mergedLibrary,
        cases: mergedCases,
        updatedAt: now.toISOString(),
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: { code: 'MONGO_WRITE_ERROR', message: 'Không thể lưu dữ liệu đồng bộ Hợp đồng.' },
      },
      { status: 500 }
    );
  }
}
