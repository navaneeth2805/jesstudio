import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne } from '@/lib/db';
import { withAuth } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const channelFilter = req.nextUrl.searchParams.get('channelId');
    const days = Math.min(90, Math.max(7, Number(req.nextUrl.searchParams.get('days') || 30)));
    const since = new Date(Date.now() - days * 86400 * 1000).toISOString();

    const channelClause = channelFilter ? ' AND channel_id = $2' : '';
    const baseParams = channelFilter ? [user.id, channelFilter] : [user.id];

    const [
      channelsCount,
      projectsCount,
      generatedCount,
      awaitingApprovalCount,
      publishedCount,
      scheduledCount,
      shortsCount,
      failedCount,
      recentProjects,
      recentExecutions,
      upcomingScheduled,
      usageStats,
      projectsByStatus,
      channelPerformance,
    ] = await Promise.all([
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM youtube_channels WHERE user_id = $1`,
        [user.id]
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM video_projects WHERE user_id = $1 AND archived = FALSE${channelClause}`,
        baseParams
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM video_projects WHERE user_id = $1 AND production_status IN ('VIDEO_READY','APPROVED','SCHEDULED','PUBLISHED')${channelClause}`,
        baseParams
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM approval_requests WHERE user_id = $1 AND decision = 'PENDING'`,
        [user.id]
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM video_projects WHERE user_id = $1 AND production_status = 'PUBLISHED'${channelClause}`,
        baseParams
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM publishing_jobs WHERE user_id = $1 AND status = 'SCHEDULED'`,
        [user.id]
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM shorts WHERE user_id = $1`,
        [user.id]
      ),
      queryOne<{ c: string }>(
        `SELECT COUNT(*)::text AS c FROM automation_executions WHERE user_id = $1 AND status = 'FAILED'`,
        [user.id]
      ),
      query(
        `SELECT p.id, p.package_code, p.project_name, p.topic, p.content_type, p.production_status,
                p.quality_status, p.actual_duration_seconds, p.selected_thumbnail_url, p.created_at,
                c.channel_name
         FROM video_projects p
         JOIN youtube_channels c ON c.id = p.channel_id
         WHERE p.user_id = $1 AND p.archived = FALSE ${channelFilter ? 'AND p.channel_id = $2' : ''}
         ORDER BY p.created_at DESC LIMIT 6`,
        baseParams
      ),
      query(
        `SELECT id, trigger_source, status, current_stage, completed_stages, error_message, started_at, completed_at
         FROM automation_executions WHERE user_id = $1
         ORDER BY started_at DESC LIMIT 8`,
        [user.id]
      ),
      query(
        `SELECT pj.id, pj.visibility, pj.scheduled_publish_at, pj.status,
                vp.project_name, c.channel_name
         FROM publishing_jobs pj
         JOIN video_projects vp ON vp.id = pj.project_id
         JOIN youtube_channels c ON c.id = pj.channel_id
         WHERE pj.user_id = $1 AND pj.scheduled_publish_at IS NOT NULL AND pj.status IN ('SCHEDULED','PENDING_APPROVAL','QUEUED')
         ORDER BY pj.scheduled_publish_at ASC LIMIT 5`,
        [user.id]
      ),
      query(
        `SELECT provider,
                SUM(tokens_input)::int AS tokens_input,
                SUM(tokens_output)::int AS tokens_output,
                SUM(units)::numeric AS units,
                SUM(estimated_cost_usd)::numeric AS estimated_cost_usd
         FROM usage_records
         WHERE user_id = $1 AND created_at >= $2
         GROUP BY provider`,
        [user.id, since]
      ),
      query(
        `SELECT production_status AS status, COUNT(*)::int AS count
         FROM video_projects WHERE user_id = $1 AND archived = FALSE
         GROUP BY production_status`,
        [user.id]
      ),
      query(
        `SELECT c.id, c.channel_name, c.oauth_connected,
                COUNT(vp.id)::int AS project_count,
                COUNT(vp.id) FILTER (WHERE vp.production_status = 'PUBLISHED')::int AS published_count
         FROM youtube_channels c
         LEFT JOIN video_projects vp ON vp.channel_id = c.id
         WHERE c.user_id = $1
         GROUP BY c.id, c.channel_name, c.oauth_connected
         ORDER BY project_count DESC`,
        [user.id]
      ),
    ]);

    return NextResponse.json({
      stats: {
        connected_channels: Number(channelsCount?.c || 0),
        total_projects: Number(projectsCount?.c || 0),
        videos_generated: Number(generatedCount?.c || 0),
        awaiting_approval: Number(awaitingApprovalCount?.c || 0),
        published_videos: Number(publishedCount?.c || 0),
        scheduled_videos: Number(scheduledCount?.c || 0),
        shorts_generated: Number(shortsCount?.c || 0),
        failed_automations: Number(failedCount?.c || 0),
      },
      recent_projects: recentProjects.rows,
      automation_activity: recentExecutions.rows,
      upcoming_scheduled: upcomingScheduled.rows,
      ai_usage: usageStats.rows,
      projects_by_status: projectsByStatus.rows,
      channel_performance: channelPerformance.rows,
    });
  });
}
