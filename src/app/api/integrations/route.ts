import { NextRequest, NextResponse } from 'next/server';
import { withAuth, badRequest } from '@/lib/api/http';
import {
  disconnectUserIntegration,
  listUserIntegrations,
  saveUserIntegration,
  type ProviderKey,
} from '@/lib/integrations/credentials';
import { detectFfmpegBinary } from '@/lib/rendering/ffmpeg-service';

export async function GET() {
  return withAuth(async (user) => {
    const integrations = await listUserIntegrations(user.id);
    const ffmpeg = await detectFfmpegBinary(user.id);

    // Strip actual decrypted secrets before returning to client!
    const safeIntegrations = integrations.map((i) => ({
      provider_key: i.provider_key,
      category: i.category,
      display_name: i.display_name,
      description: i.description,
      status:
        i.provider_key === 'FFMPEG' && ffmpeg.available ? 'CONNECTED' : i.status,
      source: i.source,
      config: i.config,
      masked_secrets: i.masked_secrets,
      last_tested_at: i.last_tested_at,
      last_error: i.last_error,
      setup_instructions: i.setup_instructions,
      fields: i.fields,
    }));

    return NextResponse.json({ integrations: safeIntegrations, ffmpeg });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      provider_key?: ProviderKey;
      config?: Record<string, string>;
      secrets?: Record<string, string>;
    };
    if (!body.provider_key) return badRequest('provider_key is required');

    const updated = await saveUserIntegration(
      user.id,
      body.provider_key,
      body.config || {},
      body.secrets || {}
    );

    return NextResponse.json({
      ok: true,
      integration: {
        provider_key: updated.provider_key,
        status: updated.status,
        masked_secrets: updated.masked_secrets,
        config: updated.config,
      },
    });
  });
}

export async function DELETE(req: NextRequest) {
  return withAuth(async (user) => {
    const providerKey = req.nextUrl.searchParams.get('providerKey') as ProviderKey | null;
    if (!providerKey) return badRequest('providerKey is required');
    await disconnectUserIntegration(user.id, providerKey);
    return NextResponse.json({ ok: true });
  });
}
