import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, execute } from '@/lib/db';
import { verifyPassword } from '@/lib/security/crypto';
import { attachSessionCookie, createUserSession } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/security/rate-limit';

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for') || 'local';
    const rl = checkRateLimit(`login:${ip}`, 20, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many login attempts' }, { status: 429 });
    }

    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid credentials format' }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await queryOne<{
      id: string;
      email: string;
      role: string;
      password_hash: string | null;
    }>(`SELECT id, email, role, password_hash FROM users WHERE email = $1`, [email]);

    if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
      return NextResponse.json({ error: 'Invalid email or password' }, { status: 401 });
    }

    await execute(`UPDATE users SET last_login_at = NOW() WHERE id = $1`, [user.id]);
    const profile = await queryOne<{ full_name: string; subscription_plan: string }>(
      `SELECT full_name, subscription_plan FROM user_profiles WHERE user_id = $1`,
      [user.id]
    );

    const { rawToken, expiresAt } = await createUserSession(
      user.id,
      req.headers.get('user-agent') || undefined,
      ip
    );

    const res = NextResponse.json({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        full_name: profile?.full_name || '',
        subscription_plan: profile?.subscription_plan || 'FREE',
      },
    });
    return attachSessionCookie(res, rawToken, expiresAt);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
