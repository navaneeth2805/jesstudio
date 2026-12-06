import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, execute } from '@/lib/db';
import { hashPassword } from '@/lib/security/crypto';
import { attachSessionCookie, createUserSession } from '@/lib/auth/session';
import { checkRateLimit } from '@/lib/security/rate-limit';

const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  fullName: z.string().min(1).max(120),
});

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for') || 'local';
    const rl = checkRateLimit(`register:${ip}`, 15, 60_000);
    if (!rl.allowed) {
      return NextResponse.json({ error: 'Too many registration attempts' }, { status: 429 });
    }

    const body = await req.json();
    const parsed = RegisterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const email = parsed.data.email.trim().toLowerCase();
    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM users WHERE email = $1`,
      [email]
    );
    if (existing) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 409 }
      );
    }

    const passwordHash = hashPassword(parsed.data.password);
    const user = await queryOne<{ id: string; email: string; role: string }>(
      `INSERT INTO users (email, password_hash, role, last_login_at)
       VALUES ($1, $2, 'CREATOR', NOW())
       RETURNING id, email, role`,
      [email, passwordHash]
    );

    await execute(
      `INSERT INTO user_profiles (user_id, full_name, subscription_plan, subscription_status)
       VALUES ($1, $2, 'FREE', 'INACTIVE')`,
      [user!.id, parsed.data.fullName.trim()]
    );

    const { rawToken, expiresAt } = await createUserSession(
      user!.id,
      req.headers.get('user-agent') || undefined,
      ip
    );

    const res = NextResponse.json({
      user: {
        id: user!.id,
        email: user!.email,
        role: user!.role,
        full_name: parsed.data.fullName.trim(),
        subscription_plan: 'FREE',
      },
    });
    return attachSessionCookie(res, rawToken, expiresAt);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
