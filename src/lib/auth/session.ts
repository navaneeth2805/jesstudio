import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db';
import { generateRandomToken, sha256 } from '@/lib/security/crypto';

export const SESSION_COOKIE_NAME = 'wf13_session';
const SESSION_TTL_DAYS = 14;

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  full_name: string;
  avatar_url: string | null;
  subscription_plan: string;
  subscription_status: string;
  preferred_ai_provider: string;
}

export async function createUserSession(
  userId: string,
  userAgent?: string,
  ipAddress?: string
): Promise<{ rawToken: string; expiresAt: Date }> {
  const { token, tokenHash } = generateRandomToken(32);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);

  await execute(
    `INSERT INTO user_sessions (user_id, token_hash, user_agent, ip_address, expires_at)
     VALUES ($1, $2, $3, $4, $5)`,
    [userId, tokenHash, userAgent || null, ipAddress || null, expiresAt.toISOString()]
  );

  return { rawToken: token, expiresAt };
}

export function attachSessionCookie(
  res: NextResponse,
  rawToken: string,
  expiresAt: Date
): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires: expiresAt,
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
  return res;
}

export async function getUserFromSessionToken(
  rawToken: string | undefined | null
): Promise<AuthenticatedUser | null> {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const row = await queryOne<AuthenticatedUser>(
    `SELECT u.id, u.email, u.role,
            COALESCE(p.full_name, '') AS full_name,
            p.avatar_url,
            COALESCE(p.subscription_plan, 'FREE') AS subscription_plan,
            COALESCE(p.subscription_status, 'INACTIVE') AS subscription_status,
            COALESCE(p.preferred_ai_provider, 'ANTHROPIC') AS preferred_ai_provider
     FROM user_sessions s
     JOIN users u ON u.id = s.user_id
     LEFT JOIN user_profiles p ON p.user_id = u.id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [tokenHash]
  );
  return row;
}

export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  return getUserFromSessionToken(raw);
}

export async function requireUser(): Promise<AuthenticatedUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new Error('UNAUTHORIZED');
  }
  return user;
}

export async function revokeCurrentSession(): Promise<void> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (raw) {
    await execute(`DELETE FROM user_sessions WHERE token_hash = $1`, [sha256(raw)]);
  }
}
