import { NextRequest, NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db';
import { withAuth, notFound } from '@/lib/api/http';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ channelId: string }> }
) {
  return withAuth(async (user) => {
    const { channelId } = await context.params;
    const ch = await queryOne(
      `SELECT c.id, c.channel_code, c.channel_name, c.channel_url, c.youtube_channel_id,
              c.oauth_connected, c.is_default, c.active, c.last_tested_at,
              c.last_test_status, c.last_test_message, c.created_at, c.updated_at,
              s.niche, s.target_audience, s.target_country, s.preferred_language,
              s.content_categories, s.brand_voice, s.default_video_style,
              s.avg_video_duration_minutes, s.publishing_frequency, s.cta_preferences,
              s.default_video_visibility, s.thumbnail_style, s.restricted_topics,
              s.channel_keywords, s.tts_provider, s.video_rendering_provider,
              s.image_generation_provider, s.notification_email
       FROM youtube_channels c
       LEFT JOIN channel_settings s ON s.channel_id = c.id
       WHERE c.id = $1 AND c.user_id = $2`,
      [channelId, user.id]
    );
    if (!ch) return notFound('Channel not found');
    return NextResponse.json({ channel: ch });
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ channelId: string }> }
) {
  return withAuth(async (user) => {
    const { channelId } = await context.params;
    const existing = await queryOne<{ id: string }>(
      `SELECT id FROM youtube_channels WHERE id = $1 AND user_id = $2`,
      [channelId, user.id]
    );
    if (!existing) return notFound('Channel not found');

    const body = (await req.json()) as Record<string, unknown>;

    if (body.action === 'disconnect_oauth') {
      await execute(
        `UPDATE youtube_channels
         SET oauth_connected = FALSE, oauth_access_token_enc = NULL, oauth_refresh_token_enc = NULL,
             oauth_token_expires_at = NULL, last_test_status = 'NOT_CONNECTED', last_test_message = 'Disconnected by user', updated_at = NOW()
         WHERE id = $1 AND user_id = $2`,
        [channelId, user.id]
      );
      return NextResponse.json({ ok: true });
    }

    if (body.is_default === true) {
      await execute(`UPDATE youtube_channels SET is_default = FALSE WHERE user_id = $1`, [user.id]);
    }

    await execute(
      `UPDATE youtube_channels
       SET channel_name = COALESCE($3, channel_name),
           channel_url = COALESCE($4, channel_url),
           youtube_channel_id = COALESCE($5, youtube_channel_id),
           active = COALESCE($6, active),
           is_default = COALESCE($7, is_default),
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [
        channelId,
        user.id,
        body.channel_name ?? null,
        body.channel_url ?? null,
        body.youtube_channel_id ?? null,
        typeof body.active === 'boolean' ? body.active : null,
        typeof body.is_default === 'boolean' ? body.is_default : null,
      ]
    );

    await execute(
      `UPDATE channel_settings
       SET niche = COALESCE($3, niche),
           target_audience = COALESCE($4, target_audience),
           target_country = COALESCE($5, target_country),
           preferred_language = COALESCE($6, preferred_language),
           content_categories = COALESCE($7::jsonb, content_categories),
           brand_voice = COALESCE($8, brand_voice),
           default_video_style = COALESCE($9, default_video_style),
           avg_video_duration_minutes = COALESCE($10, avg_video_duration_minutes),
           publishing_frequency = COALESCE($11, publishing_frequency),
           cta_preferences = COALESCE($12, cta_preferences),
           default_video_visibility = COALESCE($13, default_video_visibility),
           thumbnail_style = COALESCE($14, thumbnail_style),
           restricted_topics = COALESCE($15::jsonb, restricted_topics),
           channel_keywords = COALESCE($16::jsonb, channel_keywords),
           tts_provider = COALESCE($17, tts_provider),
           video_rendering_provider = COALESCE($18, video_rendering_provider),
           image_generation_provider = COALESCE($19, image_generation_provider),
           notification_email = COALESCE($20, notification_email),
           updated_at = NOW()
       WHERE channel_id = $1 AND user_id = $2`,
      [
        channelId,
        user.id,
        body.niche ?? null,
        body.target_audience ?? null,
        body.target_country ?? null,
        body.preferred_language ?? null,
        Array.isArray(body.content_categories) ? JSON.stringify(body.content_categories) : null,
        body.brand_voice ?? null,
        body.default_video_style ?? null,
        body.avg_video_duration_minutes !== undefined ? Number(body.avg_video_duration_minutes) : null,
        body.publishing_frequency ?? null,
        body.cta_preferences ?? null,
        body.default_video_visibility ?? null,
        body.thumbnail_style ?? null,
        Array.isArray(body.restricted_topics) ? JSON.stringify(body.restricted_topics) : null,
        Array.isArray(body.channel_keywords) ? JSON.stringify(body.channel_keywords) : null,
        body.tts_provider ?? null,
        body.video_rendering_provider ?? null,
        body.image_generation_provider ?? null,
        body.notification_email ?? null,
      ]
    );

    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ channelId: string }> }
) {
  return withAuth(async (user) => {
    const { channelId } = await context.params;
    const count = await execute(
      `DELETE FROM youtube_channels WHERE id = $1 AND user_id = $2`,
      [channelId, user.id]
    );
    if (!count) return notFound('Channel not found');
    return NextResponse.json({ ok: true });
  });
}
