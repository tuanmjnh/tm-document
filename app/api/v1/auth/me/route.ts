import { NextRequest, NextResponse } from 'next/server';
import {
  getFirebaseServerDatabaseId,
  getFirebaseServerProjectId,
  verifyFirebaseBearerToken,
} from '@/lib/firebase/server-auth';
import {
  getMongoConnection,
  getMongoDbName,
  getMongoModels,
  isMongoConfigured,
} from '@/lib/mongo/connection';

const OWNER_EMAIL = 'tuanmjnhdeveloper@gmail.com';

export async function GET(req: NextRequest) {
  const configured = isMongoConfigured();
  const dbName = getMongoDbName();
  const verifiedUser = await verifyFirebaseBearerToken(req);

  if (!configured) {
    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: false,
        mongoConnected: false,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        firebaseDatabaseId: getFirebaseServerDatabaseId(),
        account: null,
        backupCount: 0,
      },
    });
  }

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: true,
        mongoConnected: false,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        firebaseDatabaseId: getFirebaseServerDatabaseId(),
        account: null,
        backupCount: 0,
      },
    });
  }

  if (!verifiedUser) {
    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: true,
        mongoConnected: true,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        firebaseDatabaseId: getFirebaseServerDatabaseId(),
        account: null,
        backupCount: 0,
      },
    });
  }

  try {
    const { Account, Backup } = getMongoModels(conn);
    const [account, backupCount] = await Promise.all([
      Account.findOne({ uid: verifiedUser.uid }).lean(),
      Backup.countDocuments({ uid: verifiedUser.uid }),
    ]);

    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: true,
        mongoConnected: true,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        firebaseDatabaseId: getFirebaseServerDatabaseId(),
        account: account
          ? {
              uid: account.uid,
              email: account.email,
              displayName: account.displayName,
              photoURL: account.photoURL,
              provider: account.provider,
              role: account.role,
              projectTag: account.projectTag,
              lastLoginAt: account.lastLoginAt,
              createdAt: account.createdAt,
            }
          : null,
        backupCount,
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_QUERY_ERROR',
          message: 'Không thể đọc thông tin tài khoản từ MongoDB.',
        },
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  const verifiedUser = await verifyFirebaseBearerToken(req);
  if (!verifiedUser) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'UNAUTHORIZED',
          message: 'Cần đăng nhập Google hợp lệ để đồng bộ tài khoản.',
        },
      },
      { status: 401 }
    );
  }

  const configured = isMongoConfigured();
  const dbName = getMongoDbName();

  if (!configured) {
    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: false,
        mongoConnected: false,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        account: {
          uid: verifiedUser.uid,
          email: verifiedUser.email,
          displayName: verifiedUser.name,
          photoURL: verifiedUser.picture,
          provider: 'google',
          role: verifiedUser.email === OWNER_EMAIL ? 'owner' : 'member',
          projectTag: 'tm-document',
          lastLoginAt: new Date().toISOString(),
        },
        backupCount: 0,
      },
    });
  }

  const conn = await getMongoConnection();
  if (!conn) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_UNAVAILABLE',
          message: 'Không thể kết nối tới MongoDB. Kiểm tra lại MONGODB_URI trong cấu hình máy chủ.',
        },
      },
      { status: 503 }
    );
  }

  try {
    const { Account, Backup } = getMongoModels(conn);
    const existing = await Account.findOne({ uid: verifiedUser.uid }).lean();
    const assignedRole =
      existing?.role ||
      (verifiedUser.email === OWNER_EMAIL && verifiedUser.emailVerified ? 'owner' : 'member');

    const now = new Date();
    const updated = await Account.findOneAndUpdate(
      { uid: verifiedUser.uid },
      {
        $set: {
          email: verifiedUser.email,
          displayName: verifiedUser.name,
          photoURL: verifiedUser.picture,
          provider: 'google',
          role: assignedRole,
          projectTag: 'tm-document',
          firebaseProjectId: getFirebaseServerProjectId(),
          lastLoginAt: now,
        },
        $setOnInsert: {
          uid: verifiedUser.uid,
        },
      },
      { upsert: true, new: true, lean: true }
    );

    const backupCount = await Backup.countDocuments({ uid: verifiedUser.uid });

    return NextResponse.json({
      ok: true,
      data: {
        mongoConfigured: true,
        mongoConnected: true,
        dbName,
        firebaseProjectId: getFirebaseServerProjectId(),
        account: updated
          ? {
              uid: updated.uid,
              email: updated.email,
              displayName: updated.displayName,
              photoURL: updated.photoURL,
              provider: updated.provider,
              role: updated.role,
              projectTag: updated.projectTag,
              lastLoginAt: updated.lastLoginAt,
              createdAt: updated.createdAt,
            }
          : null,
        backupCount,
      },
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: 'MONGO_WRITE_ERROR',
          message: 'Không thể lưu hồ sơ tài khoản vào MongoDB.',
        },
      },
      { status: 500 }
    );
  }
}
