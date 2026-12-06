import { NextRequest, NextResponse } from 'next/server';
import { query, execute } from '@/lib/db';
import { withAuth } from '@/lib/api/http';

export async function GET() {
  return withAuth(async (user) => {
    const res = await query(
      `SELECT * FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`,
      [user.id]
    );
    const unreadCount = res.rows.filter((r) => !r.is_read).length;
    return NextResponse.json({ notifications: res.rows, unreadCount });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as { notificationId?: string; markAll?: boolean };
    if (body.markAll) {
      await execute(
        `UPDATE notifications SET is_read = TRUE, updated_at = NOW() WHERE user_id = $1`,
        [user.id]
      );
    } else if (body.notificationId) {
      await execute(
        `UPDATE notifications SET is_read = TRUE, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [body.notificationId, user.id]
      );
    }
    return NextResponse.json({ ok: true });
  });
}
