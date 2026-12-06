import { NextRequest, NextResponse } from 'next/server';
import { query, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const requestId = req.nextUrl.searchParams.get('requestId');
    const ideas = requestId
      ? await query(
          `SELECT * FROM video_ideas WHERE user_id = $1 AND request_id = $2 ORDER BY score DESC`,
          [user.id, requestId]
        )
      : await query(
          `SELECT i.*, r.primary_keyword, r.channel_id
           FROM video_ideas i
           JOIN video_requests r ON r.id = i.request_id
           WHERE i.user_id = $1
           ORDER BY i.created_at DESC LIMIT 60`,
          [user.id]
        );

    const sources = requestId
      ? await query(
          `SELECT * FROM research_sources WHERE user_id = $1 AND request_id = $2 ORDER BY id ASC`,
          [user.id, requestId]
        )
      : await query(
          `SELECT * FROM research_sources WHERE user_id = $1 ORDER BY created_at DESC LIMIT 40`,
          [user.id]
        );

    const competitors = requestId
      ? await query(
          `SELECT * FROM competitor_videos WHERE user_id = $1 AND request_id = $2`,
          [user.id, requestId]
        )
      : await query(
          `SELECT * FROM competitor_videos WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`,
          [user.id]
        );

    const strategies = requestId
      ? await query(
          `SELECT * FROM video_strategies WHERE user_id = $1 AND request_id = $2`,
          [user.id, requestId]
        )
      : await query(
          `SELECT * FROM video_strategies WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
          [user.id]
        );

    return NextResponse.json({
      ideas: ideas.rows,
      sources: sources.rows,
      competitors: competitors.rows,
      strategies: strategies.rows,
    });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      ideaId?: string;
      topic?: string;
      is_selected?: boolean;
      is_saved?: boolean;
    };
    if (!body.ideaId) return badRequest('ideaId is required');

    await execute(
      `UPDATE video_ideas
       SET topic = COALESCE($3, topic),
           is_selected = COALESCE($4, is_selected),
           is_saved = COALESCE($5, is_saved),
           updated_at = NOW()
       WHERE id = $1 AND user_id = $2`,
      [
        body.ideaId,
        user.id,
        body.topic ?? null,
        typeof body.is_selected === 'boolean' ? body.is_selected : null,
        typeof body.is_saved === 'boolean' ? body.is_saved : null,
      ]
    );
    return NextResponse.json({ ok: true });
  });
}
