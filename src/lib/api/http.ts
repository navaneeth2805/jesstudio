import { NextResponse } from 'next/server';
import { getCurrentUser, type AuthenticatedUser } from '@/lib/auth/session';

export async function withAuth(
  handler: (user: AuthenticatedUser) => Promise<NextResponse>
): Promise<NextResponse> {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    return await handler(user);
  } catch (err) {
    const message = (err as Error).message || 'Internal server error';
    if (message === 'UNAUTHORIZED') {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export function badRequest(message: string, details?: unknown) {
  return NextResponse.json({ error: message, details }, { status: 400 });
}

export function notFound(message = 'Resource not found') {
  return NextResponse.json({ error: message }, { status: 404 });
}
