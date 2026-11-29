import mongoose from 'mongoose';
import { NextRequest, NextResponse } from 'next/server';
import { verifyFirebaseBearerToken } from '@/lib/firebase/server-auth';
import {
  getMongoConnection,
  getMongoModels,
  isMongoConfigured,
} from '@/lib/mongo/connection';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Cần đăng nhập Google để tải bản sao lưu.' } },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_ID', message: 'Mã bản sao lưu không hợp lệ.' } },
      { status: 400 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_NOT_CONFIGURED', message: 'Chưa cấu hình MONGODB_URI.' } },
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
    const doc = await Backup.findOne({ _id: id, uid: user.uid }).lean();
    if (!doc) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy bản sao lưu thuộc tài khoản này.' } },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      data: {
        id: String(doc._id),
        label: doc.label,
        note: doc.note,
        appVersion: doc.appVersion,
        schemaVersion: doc.schemaVersion,
        scopeMode: doc.scopeMode,
        sections: doc.sections,
        counts: doc.counts,
        sizeBytes: doc.sizeBytes,
        checksumSha256: doc.checksumSha256,
        payload: doc.payload,
        createdAt: doc.createdAt,
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_QUERY_ERROR', message: 'Không thể tải dữ liệu bản sao lưu.' } },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const user = await verifyFirebaseBearerToken(req);
  if (!user) {
    return NextResponse.json(
      { ok: false, error: { code: 'UNAUTHORIZED', message: 'Cần đăng nhập Google để xóa bản sao lưu.' } },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json(
      { ok: false, error: { code: 'INVALID_ID', message: 'Mã bản sao lưu không hợp lệ.' } },
      { status: 400 }
    );
  }

  if (!isMongoConfigured()) {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_NOT_CONFIGURED', message: 'Chưa cấu hình MONGODB_URI.' } },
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
    const deleted = await Backup.findOneAndDelete({ _id: id, uid: user.uid }).lean();
    if (!deleted) {
      return NextResponse.json(
        { ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy bản sao lưu để xóa.' } },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      data: { id, deleted: true },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: { code: 'MONGO_DELETE_ERROR', message: 'Không thể xóa bản sao lưu.' } },
      { status: 500 }
    );
  }
}
