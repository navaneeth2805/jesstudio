import { NextRequest, NextResponse } from 'next/server';
import { queryOne } from '@/lib/db';
import { withAuth, notFound } from '@/lib/api/http';
import { testYoutubeChannelConnection } from '@/lib/youtube/client';

export async function POST(
  _req: NextRequest,
  context: { params: Promise<{ channelId: string }> }
) {
  return withAuth(async (user) => {
    const { channelId } = await context.params;
    const ch = await queryOne<{ id: string }>(
      `SELECT id FROM youtube_channels WHERE id = $1 AND user_id = $2`,
      [channelId, user.id]
    );
    if (!ch) return notFound('Channel not found');

    const result = await testYoutubeChannelConnection(user.id, channelId);
    return NextResponse.json(result);
  });
}
