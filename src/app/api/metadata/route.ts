import { NextRequest, NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    if (!projectId) return badRequest('projectId is required');
    const metadata = await queryOne(
      `SELECT * FROM video_metadata WHERE project_id = $1 AND user_id = $2`,
      [projectId, user.id]
    );
    return NextResponse.json({ metadata });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      projectId?: string;
      recommended_title?: string;
      description?: string;
      primary_tags?: string[];
      secondary_tags?: string[];
      long_tail_tags?: string[];
      hashtags?: string[];
    };
    if (!body.projectId) return badRequest('projectId is required');

    await execute(
      `UPDATE video_metadata
       SET recommended_title = COALESCE($3, recommended_title),
           description = COALESCE($4, description),
           primary_tags = COALESCE($5::jsonb, primary_tags),
           secondary_tags = COALESCE($6::jsonb, secondary_tags),
           long_tail_tags = COALESCE($7::jsonb, long_tail_tags),
           hashtags = COALESCE($8::jsonb, hashtags),
           updated_at = NOW()
       WHERE project_id = $1 AND user_id = $2`,
      [
        body.projectId,
        user.id,
        body.recommended_title?.slice(0, 100) ?? null,
        body.description?.slice(0, 5000) ?? null,
        Array.isArray(body.primary_tags) ? JSON.stringify(body.primary_tags) : null,
        Array.isArray(body.secondary_tags) ? JSON.stringify(body.secondary_tags) : null,
        Array.isArray(body.long_tail_tags) ? JSON.stringify(body.long_tail_tags) : null,
        Array.isArray(body.hashtags) ? JSON.stringify(body.hashtags) : null,
      ]
    );

    if (body.recommended_title) {
      await execute(
        `UPDATE video_projects SET project_name = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [body.projectId, user.id, body.recommended_title.slice(0, 100)]
      );
    }

    return NextResponse.json({ ok: true });
  });
}
