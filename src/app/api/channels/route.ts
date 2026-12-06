import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

const ChannelSchema = z.object({
  channel_name: z.string().min(1).max(120),
  channel_url: z.string().max(300).optional().default(''),
  youtube_channel_id: z.string().max(100).optional().default(''),
  niche: z.string().max(200).optional().default(''),
  target_audience: z.string().max(300).optional().default(''),
  target_country: z.string().max(80).optional().default('United States'),
  preferred_language: z.string().max(60).optional().default('English'),
  content_categories: z.array(z.string()).optional().default([]),
  brand_voice: z.string().max(300).optional().default('Clear, informative, and engaging'),
  default_video_style: z.enum(['FACELESS', 'PRESENTER_LED']).optional().default('FACELESS'),
  avg_video_duration_minutes: z.number().min(0.25).max(30).optional().default(8),
  publishing_frequency: z.string().max(60).optional().default('WEEKLY'),
  cta_preferences: z.string().max(250).optional().default('Subscribe for more insights'),
  default_video_visibility: z.enum(['PRIVATE', 'UNLISTED', 'PUBLIC']).optional().default('PRIVATE'),
  thumbnail_style: z.string().max(300).optional().default('Clean, high contrast, single focal point'),
  restricted_topics: z.array(z.string()).optional().default([]),
  channel_keywords: z.array(z.string()).optional().default([]),
  tts_provider: z.string().max(60).optional().default('NONE'),
  video_rendering_provider: z.string().max(300).optional().default('NONE'),
  image_generation_provider: z.string().max(60).optional().default('NONE'),
  notification_email: z.string().email().or(z.literal('')).optional().default(''),
  active: z.boolean().optional().default(true),
  is_default: z.boolean().optional().default(false),
});

export async function GET() {
  return withAuth(async (user) => {
    const res = await query(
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
       WHERE c.user_id = $1
       ORDER BY c.is_default DESC, c.created_at DESC`,
      [user.id]
    );
    return NextResponse.json({ channels: res.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = await req.json();
    const parsed = ChannelSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest('Invalid channel configuration', parsed.error.flatten());
    }
    const d = parsed.data;
    const channelCode = `CH-${Date.now().toString(36).toUpperCase()}`;

    if (d.is_default) {
      await execute(`UPDATE youtube_channels SET is_default = FALSE WHERE user_id = $1`, [user.id]);
    } else {
      const countRow = await queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM youtube_channels WHERE user_id = $1`,
        [user.id]
      );
      if (Number(countRow?.c || 0) === 0) {
        d.is_default = true;
      }
    }

    const ch = await queryOne<{ id: string }>(
      `INSERT INTO youtube_channels (user_id, channel_code, channel_name, channel_url, youtube_channel_id, is_default, active)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       RETURNING id`,
      [
        user.id,
        channelCode,
        d.channel_name,
        d.channel_url,
        d.youtube_channel_id,
        d.is_default,
        d.active,
      ]
    );

    await execute(
      `INSERT INTO channel_settings (
         user_id, channel_id, niche, target_audience, target_country, preferred_language,
         content_categories, brand_voice, default_video_style, avg_video_duration_minutes,
         publishing_frequency, cta_preferences, default_video_visibility, thumbnail_style,
         restricted_topics, channel_keywords, tts_provider, video_rendering_provider,
         image_generation_provider, notification_email
       ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17,$18,$19,$20)`,
      [
        user.id,
        ch!.id,
        d.niche,
        d.target_audience,
        d.target_country,
        d.preferred_language,
        JSON.stringify(d.content_categories),
        d.brand_voice,
        d.default_video_style,
        d.avg_video_duration_minutes,
        d.publishing_frequency,
        d.cta_preferences,
        d.default_video_visibility,
        d.thumbnail_style,
        JSON.stringify(d.restricted_topics),
        JSON.stringify(d.channel_keywords),
        d.tts_provider,
        d.video_rendering_provider,
        d.image_generation_provider,
        d.notification_email || user.email,
      ]
    );

    return NextResponse.json({ id: ch!.id, channel_code: channelCode }, { status: 201 });
  });
}
