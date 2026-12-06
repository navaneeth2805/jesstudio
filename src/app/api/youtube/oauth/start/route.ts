import { NextRequest, NextResponse } from 'next/server';
import { withAuth, badRequest } from '@/lib/api/http';
import { buildGoogleOAuthUrl } from '@/lib/youtube/client';
import { encryptSecret } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const channelId = req.nextUrl.searchParams.get('channelId');
    if (!channelId) return badRequest('channelId is required');

    try {
      const state = encryptSecret(
        JSON.stringify({ userId: user.id, channelId, ts: Date.now() })
      );
      const { url } = await buildGoogleOAuthUrl({ userId: user.id, state });
      return NextResponse.json({ url });
    } catch (err) {
      return NextResponse.json(
        { error: (err as Error).message, notConnected: true },
        { status: 400 }
      );
    }
  });
}
