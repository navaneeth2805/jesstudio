import { NextRequest, NextResponse } from 'next/server';
import { query, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const shorts = projectId
      ? await query(
          `SELECT * FROM shorts WHERE project_id = $1 AND user_id = $2 ORDER BY short_code ASC`,
          [projectId, user.id]
        )
      : await query(
          `SELECT s.*, p.project_name FROM shorts s JOIN video_projects p ON p.id = s.project_id WHERE s.user_id = $1 ORDER BY s.created_at DESC`,
          [user.id]
        );
    return NextResponse.json({ shorts: shorts.rows });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      shortId?: string;
      title?: string;
      hook?: string;
      script?: string;
      description?: string;
      caption_text?: string;
      cta?: string;
      status?: string;
    };
    if (!body.shortId) return badRequest('shortId is required');

    await execute(
      `UPDATE shorts
       SET title = COALESCE($3, title),
           hook = COALESCE($4, hook),
           script = COALESCE($5, script),
           description = COALESCE($6, description),
           caption_text = COALESCE($7, caption_text),
           cta = COALESCE($8, cta),
           status = COALESCE($9, status),
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [
        body.shortId,
        user.id,
        body.title ?? null,
        body.hook ?? null,
        body.script ?? null,
        body.description ?? null,
        body.caption_text ?? null,
        body.cta ?? null,
        body.status ?? null,
      ]
    );
    return NextResponse.json({ ok: true });
  });
}
