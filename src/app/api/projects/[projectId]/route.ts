import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, notFound } from '@/lib/api/http';

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  return withAuth(async (user) => {
    const { projectId } = await context.params;
    const project = await queryOne<Record<string, unknown>>(
      `SELECT p.*, c.channel_name, c.channel_code, c.oauth_connected
       FROM video_projects p
       JOIN youtube_channels c ON c.id = p.channel_id
       WHERE p.id = $1 AND p.user_id = $2`,
      [projectId, user.id]
    );
    if (!project) return notFound('Project not found');

    const [
      script,
      storyboard,
      assets,
      voiceover,
      metadata,
      thumbnails,
      shorts,
      subtitles,
      qualityChecks,
      approvals,
      renderJobs,
      sources,
      strategy,
    ] = await Promise.all([
      queryOne(`SELECT * FROM video_scripts WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]),
      query(
        `SELECT * FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC, scene_number ASC`,
        [projectId, user.id]
      ),
      query(
        `SELECT * FROM generated_assets WHERE project_id = $1 AND user_id = $2 ORDER BY scene_number ASC`,
        [projectId, user.id]
      ),
      queryOne(`SELECT * FROM voiceovers WHERE project_id = $1 AND user_id = $2 LIMIT 1`, [
        projectId,
        user.id,
      ]),
      queryOne(`SELECT * FROM video_metadata WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]),
      query(
        `SELECT * FROM thumbnails WHERE project_id = $1 AND user_id = $2 ORDER BY concept_code ASC`,
        [projectId, user.id]
      ),
      query(
        `SELECT * FROM shorts WHERE project_id = $1 AND user_id = $2 ORDER BY short_code ASC`,
        [projectId, user.id]
      ),
      queryOne(`SELECT * FROM subtitles WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]),
      query(
        `SELECT * FROM quality_checks WHERE project_id = $1 AND user_id = $2 ORDER BY created_at ASC`,
        [projectId, user.id]
      ),
      query(
        `SELECT * FROM approval_requests WHERE project_id = $1 AND user_id = $2 ORDER BY created_at DESC`,
        [projectId, user.id]
      ),
      query(
        `SELECT * FROM render_jobs WHERE project_id = $1 AND user_id = $2 ORDER BY created_at DESC`,
        [projectId, user.id]
      ),
      project.request_id
        ? query(
            `SELECT * FROM research_sources WHERE request_id = $1 AND user_id = $2 ORDER BY id ASC`,
            [project.request_id, user.id]
          )
        : Promise.resolve({ rows: [] }),
      project.request_id
        ? queryOne(
            `SELECT * FROM video_strategies WHERE request_id = $1 AND user_id = $2`,
            [project.request_id, user.id]
          )
        : Promise.resolve(null),
    ]);

    return NextResponse.json({
      project,
      script,
      storyboard: storyboard.rows,
      assets: assets.rows,
      voiceover,
      metadata,
      thumbnails: thumbnails.rows,
      shorts: shorts.rows,
      subtitles,
      qualityChecks: qualityChecks.rows,
      approvals: approvals.rows,
      renderJobs: renderJobs.rows,
      sources: sources.rows,
      strategy,
    });
  });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  return withAuth(async (user) => {
    const { projectId } = await context.params;
    const body = (await req.json()) as {
      action?: string;
      project_name?: string;
      archived?: boolean;
      visibility?: string;
    };

    if (body.action === 'duplicate') {
      const orig = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      if (!orig) return notFound('Project not found');
      const pkgCode = `PKG-${Date.now().toString(36).toUpperCase()}`;
      const dup = await queryOne<{ id: string }>(
        `INSERT INTO video_projects (user_id, channel_id, package_code, project_name, topic, content_type, target_duration_minutes, production_status, production_mode)
         VALUES ($1,$2,$3,$4,$5,$6,$7,'DRAFT','PACKAGE_ONLY') RETURNING id`,
        [
          user.id,
          orig.channel_id,
          pkgCode,
          `${orig.project_name} (Copy)`,
          orig.topic,
          orig.content_type,
          orig.target_duration_minutes,
        ]
      );
      return NextResponse.json({ id: dup!.id, package_code: pkgCode });
    }

    await execute(
      `UPDATE video_projects
       SET project_name = COALESCE($3, project_name),
           archived = COALESCE($4, archived),
           visibility = COALESCE($5, visibility),
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [
        projectId,
        user.id,
        body.project_name ?? null,
        typeof body.archived === 'boolean' ? body.archived : null,
        body.visibility ?? null,
      ]
    );
    return NextResponse.json({ ok: true });
  });
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  return withAuth(async (user) => {
    const { projectId } = await context.params;
    const count = await execute(
      `DELETE FROM video_projects WHERE id = $1 AND user_id = $2`,
      [projectId, user.id]
    );
    if (!count) return notFound('Project not found');
    return NextResponse.json({ ok: true });
  });
}
