import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, execute } from '@/lib/db';
import { hashPassword, sha256 } from '@/lib/security/crypto';

const ResetSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(128),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ResetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid reset token or password' }, { status: 400 });
    }

    const tokenHash = sha256(parsed.data.token);
    const user = await queryOne<{ id: string }>(
      `SELECT id FROM users WHERE reset_token_hash = $1 AND reset_token_expires_at > NOW()`,
      [tokenHash]
    );

    if (!user) {
      return NextResponse.json({ error: 'Reset token is invalid or expired' }, { status: 400 });
    }

    const passwordHash = hashPassword(parsed.data.password);
    await execute(
      `UPDATE users SET password_hash = $2, reset_token_hash = NULL, reset_token_expires_at = NULL, updated_at = NOW() WHERE id = $1`,
      [user.id, passwordHash]
    );

    return NextResponse.json({ ok: true, message: 'Password updated successfully.' });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
