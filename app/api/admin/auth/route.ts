import { requireAdmin, ensureProfileAvatarColumn } from '@/lib/auth/server';
import { getSQL } from '@/lib/db';
import { json, route, HttpError } from '@/lib/api';
import { getAppEnv, isIsolatedPreviewEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

export const GET = route(async () => {
  const admin = await requireAdmin();
  await ensureProfileAvatarColumn();
  const sql = getSQL();
  const baseUrl = process.env.NEON_AUTH_BASE_URL || '';
  const cookieSecret = isIsolatedPreviewEnv()
    ? process.env.LOWF_PREVIEW_AUTH_COOKIE_SECRET
    : process.env.NEON_AUTH_COOKIE_SECRET;
  const [countRows, recentRows] = await Promise.all([
    sql`SELECT COUNT(*)::int AS total FROM lowf_profiles`,
    sql`SELECT user_id, display_name, avatar_url, updated_at FROM lowf_profiles ORDER BY updated_at DESC LIMIT 200`,
  ]);
  let authHost = '';
  try { authHost = baseUrl ? new URL(baseUrl).host : ''; } catch {}
  return json({
    status: {
      neonAuthConfigured: Boolean(baseUrl && cookieSecret && cookieSecret.length >= 32),
      authHost,
      ownerEmail: admin.email,
      ownerId: admin.id,
      sessionTtlSeconds: 300,
      environment: getAppEnv(),
      methods: ['Google OAuth 1 chạm', 'Mã Email 6 số (OTP)', 'Email + Mật khẩu'],
    },
    stats: {
      totalProfiles: Number(countRows[0]?.total || 0),
    },
    recentUsers: recentRows.map((r) => ({
      id: String(r.user_id),
      name: String(r.display_name || 'Bạn đọc'),
      avatarUrl: String(r.avatar_url || ''),
      updatedAt: r.updated_at ? new Date(String(r.updated_at)).toISOString() : '',
      isOwner: String(r.user_id) === admin.id,
    })),
  });
});

export const DELETE = route(async (request) => {
  const admin = await requireAdmin();
  const body = (await request.json().catch(() => ({}))) as { userId?: string };
  const userId = String(body.userId || '').trim();
  if (!userId || userId.length > 200) {
    throw new HttpError(400, 'Thiếu mã người dùng cần xóa.');
  }
  if (userId === admin.id) {
    throw new HttpError(400, 'Không thể tự xóa tài khoản chủ website đang đăng nhập.');
  }

  const sql = getSQL();
  const safeExec = async (fn: () => Promise<unknown>) => {
    try { await fn(); } catch {}
  };

  await safeExec(() => sql`DELETE FROM lowf_reader_annotations WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_reader_vocabulary WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_messages WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_reading_days WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_reading_clock WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_user_data WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_memberships WHERE user_id = ${userId}`);
  await safeExec(() => sql`DELETE FROM lowf_book_entitlements WHERE user_id = ${userId}`);
  const deletedProfiles = await sql`DELETE FROM lowf_profiles WHERE user_id = ${userId} RETURNING user_id`;

  // Also revoke Neon Auth sessions & remove auth record if hosted in the same Neon DB
  await safeExec(() => sql`DELETE FROM neon_auth.session WHERE "userId" = ${userId}`);
  await safeExec(() => sql`DELETE FROM neon_auth.account WHERE "userId" = ${userId}`);
  await safeExec(() => sql`DELETE FROM neon_auth."user" WHERE id = ${userId}`);

  return json({
    deleted: true,
    userId,
    removedProfile: deletedProfiles.length > 0,
  });
});
