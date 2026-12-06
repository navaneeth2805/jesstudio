import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { queryOne } from '@/lib/db';
import { runWF13Pipeline } from '@/lib/wf13/engine';

export async function POST(req: NextRequest) {
  const headerName = process.env.N8N_WEBHOOK_AUTH_HEADER || 'X-WF13-Auth';
  const expectedSecret = process.env.N8N_WEBHOOK_AUTH_SECRET;

  if (!expectedSecret) {
    return NextResponse.json(
      { error: 'Webhook authentication is not configured (N8N_WEBHOOK_AUTH_SECRET missing).' },
      { status: 503 }
    );
  }

  const provided = req.headers.get(headerName) || '';
  const a = Buffer.from(provided);
  const b = Buffer.from(expectedSecret);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return NextResponse.json({ error: 'Unauthorized webhook caller' }, { status: 401 });
  }

  const body = (await req.json()) as Record<string, unknown>;
  const channelCode = String(body.channel_id || '');
  if (!channelCode) {
    return NextResponse.json({ error: 'channel_id is required' }, { status: 400 });
  }

  // Resolve owner from channel
  const channel = await queryOne<{ user_id: string }>(
    `SELECT user_id FROM youtube_channels WHERE id::text = $1 OR channel_code = $1 LIMIT 1`,
    [channelCode]
  );
  if (!channel) {
    return NextResponse.json(
      { error: `MISSING_CHANNEL_CONFIGURATION: ${channelCode}` },
      { status: 404 }
    );
  }

  const result = await runWF13Pipeline({
    userId: channel.user_id,
    rawRequest: { ...body, source_trigger: 'webhook' },
  });

  return NextResponse.json(result, { status: result.success ? 200 : 422 });
}
