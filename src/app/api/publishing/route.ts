import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { publishVideoToYouTube } from '@/lib/youtube/client';

export async function GET() {
  return withAuth(async (user) => {
    const jobs = await query(
      `SELECT pj.*, p.project_name, p.package_code, p.rendered_video_url, p.quality_status,
              c.channel_name, c.oauth_connected,
              u.youtube_video_id, u.youtube_url, u.upload_status, u.published_at
       FROM publishing_jobs pj
       JOIN video_projects p ON p.id = pj.project_id
       JOIN youtube_channels c ON c.id = pj.channel_id
       LEFT JOIN youtube_uploads u ON u.publishing_job_id = pj.id
       WHERE pj.user_id = $1
       ORDER BY pj.created_at DESC`,
      [user.id]
    );
    return NextResponse.json({ jobs: jobs.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      action?: 'queue' | 'publish_now';
      projectId?: string;
      publishingJobId?: string;
      visibility?: 'PRIVATE' | 'UNLISTED' | 'PUBLIC';
      scheduledPublishAt?: string;
      categoryId?: string;
      language?: string;
      uploadSubtitles?: boolean;
    };

    if (body.action === 'publish_now' && body.publishingJobId) {
      try {
        const res = await publishVideoToYouTube({
          userId: user.id,
          publishingJobId: body.publishingJobId,
        });
        return NextResponse.json({ ok: true, ...res });
      } catch (err) {
        return NextResponse.json({ error: (err as Error).message }, { status: 400 });
      }
    }

    if (!body.projectId) return badRequest('projectId is required');
    const proj = await queryOne<{
      id: string;
      channel_id: string;
      quality_status: string;
      rendered_video_url: string | null;
    }>(`SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`, [
      body.projectId,
      user.id,
    ]);
    if (!proj) return badRequest('Project not found');
    if (proj.quality_status === 'FAIL') {
      return badRequest('Quality validation failed. Resolve failing checks before scheduling or publishing.');
    }
    if (!proj.rendered_video_url) {
      return badRequest('A rendered video is required before queuing for YouTube upload.');
    }

    // Check explicit PUBLISHING_APPROVAL
    const explicitApproval = await queryOne<{ id: string }>(
      `SELECT id FROM approval_requests
       WHERE user_id = $1 AND project_id = $2 AND stage = 'PUBLISHING_APPROVAL' AND decision = 'APPROVED'
       ORDER BY decided_at DESC LIMIT 1`,
      [user.id, proj.id]
    );

    if (!explicitApproval) {
      return badRequest(
        'EXPLICIT_PUBLISHING_APPROVAL_REQUIRED: Approve the final video in Approvals (stage PUBLISHING_APPROVAL) before publishing.'
      );
    }

    const idempotencyKey = `PUB-${proj.id}-${Date.now()}`;
    const jobRow = await queryOne<{ id: string }>(
      `INSERT INTO publishing_jobs (user_id, project_id, channel_id, explicit_approval_id, visibility, scheduled_publish_at, category_id, language, upload_subtitles, status, idempotency_key)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'QUEUED',$10) RETURNING id`,
      [
        user.id,
        proj.id,
        proj.channel_id,
        explicitApproval.id,
        body.visibility || 'PRIVATE',
        body.scheduledPublishAt || null,
        body.categoryId || '22',
        body.language || 'en',
        Boolean(body.uploadSubtitles),
        idempotencyKey,
      ]
    );

    if (body.action === 'publish_now') {
      try {
        const res = await publishVideoToYouTube({
          userId: user.id,
          publishingJobId: jobRow!.id,
        });
        return NextResponse.json({ ok: true, jobId: jobRow!.id, ...res });
      } catch (err) {
        return NextResponse.json(
          { error: (err as Error).message, jobId: jobRow!.id },
          { status: 400 }
        );
      }
    }

    if (body.scheduledPublishAt) {
      await execute(
        `UPDATE publishing_jobs SET status = 'SCHEDULED', updated_at = NOW() WHERE id = $1`,
        [jobRow!.id]
      );
      await execute(
        `UPDATE video_projects SET production_status = 'SCHEDULED', updated_at = NOW() WHERE id = $1`,
        [proj.id]
      );
    }

    return NextResponse.json({ ok: true, jobId: jobRow!.id }, { status: 201 });
  });
}
