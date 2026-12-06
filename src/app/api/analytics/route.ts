import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne } from '@/lib/db';
import { withAuth } from '@/lib/api/http';
import { fetchYouTubeChannelAnalytics } from '@/lib/youtube/client';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const channelId = req.nextUrl.searchParams.get('channelId');

    const [projectTotals, renderTotals, publishTotals, usageTotals, channels] = await Promise.all([
      queryOne<{
        total: string;
        completed: string;
        failed: string;
      }>(
        `SELECT COUNT(*)::text AS total,
                COUNT(*) FILTER (WHERE production_status IN ('VIDEO_READY','APPROVED','SCHEDULED','PUBLISHED'))::text AS completed,
                COUNT(*) FILTER (WHERE production_status = 'FAILED')::text AS failed
         FROM video_projects WHERE user_id = $1`,
        [user.id]
      ),
      queryOne<{ total_renders: string; completed_renders: string }>(
        `SELECT COUNT(*)::text AS total_renders,
                COUNT(*) FILTER (WHERE status = 'COMPLETED')::text AS completed_renders
         FROM render_jobs WHERE user_id = $1`,
        [user.id]
      ),
      queryOne<{ total_uploads: string; succeeded_uploads: string }>(
        `SELECT COUNT(*)::text AS total_uploads,
                COUNT(*) FILTER (WHERE upload_status IN ('PUBLISHED','SCHEDULED'))::text AS succeeded_uploads
         FROM youtube_uploads WHERE user_id = $1`,
        [user.id]
      ),
      query(
        `SELECT provider, SUM(units)::numeric AS units, SUM(estimated_cost_usd)::numeric AS cost_usd
         FROM usage_records WHERE user_id = $1 GROUP BY provider`,
        [user.id]
      ),
      query<{ id: string; channel_name: string; oauth_connected: boolean }>(
        `SELECT id, channel_name, oauth_connected FROM youtube_channels WHERE user_id = $1`,
        [user.id]
      ),
    ]);

    const avgProdRow = await queryOne<{ avg_sec: string | null }>(
      `SELECT AVG(EXTRACT(EPOCH FROM (completed_at - started_at)))::text AS avg_sec
       FROM automation_executions WHERE user_id = $1 AND completed_at IS NOT NULL`,
      [user.id]
    );

    const targetChannel =
      channels.rows.find((c) => c.id === channelId && c.oauth_connected) ||
      channels.rows.find((c) => c.oauth_connected);

    const youtubeAnalytics = targetChannel
      ? await fetchYouTubeChannelAnalytics(user.id, targetChannel.id)
      : {
          connected: false,
          error:
            'No OAuth-connected YouTube channel found. Connect a channel via Google OAuth 2.0 to load real YouTube Analytics.',
        };

    const totalUploads = Number(publishTotals?.total_uploads || 0);
    const succeededUploads = Number(publishTotals?.succeeded_uploads || 0);

    return NextResponse.json({
      automation_analytics: {
        total_projects: Number(projectTotals?.total || 0),
        completed_projects: Number(projectTotals?.completed || 0),
        failed_projects: Number(projectTotals?.failed || 0),
        average_production_seconds: avgProdRow?.avg_sec
          ? Math.round(Number(avgProdRow.avg_sec))
          : null,
        total_renders: Number(renderTotals?.total_renders || 0),
        completed_renders: Number(renderTotals?.completed_renders || 0),
        publishing_success_rate:
          totalUploads > 0 ? Math.round((succeededUploads / totalUploads) * 100) : null,
        usage_by_provider: usageTotals.rows,
      },
      youtube_analytics: youtubeAnalytics,
      connected_channels: channels.rows,
    });
  });
}
