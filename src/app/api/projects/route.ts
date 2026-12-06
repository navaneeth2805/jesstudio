import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const search = req.nextUrl.searchParams.get('q')?.trim() || '';
    const status = req.nextUrl.searchParams.get('status') || '';
    const channelId = req.nextUrl.searchParams.get('channelId') || '';
    const includeArchived = req.nextUrl.searchParams.get('archived') === 'true';

    const params: unknown[] = [user.id];
    let where = `p.user_id = $1 AND p.archived = ${includeArchived ? 'TRUE' : 'FALSE'}`;

    if (search) {
      params.push(`%${search.toLowerCase()}%`);
      where += ` AND (LOWER(p.project_name) LIKE $${params.length} OR LOWER(p.topic) LIKE $${params.length} OR LOWER(p.package_code) LIKE $${params.length})`;
    }
    if (status) {
      params.push(status);
      where += ` AND p.production_status = $${params.length}`;
    }
    if (channelId) {
      params.push(channelId);
      where += ` AND p.channel_id = $${params.length}`;
    }

    const res = await query(
      `SELECT p.*, c.channel_name
       FROM video_projects p
       JOIN youtube_channels c ON c.id = p.channel_id
       WHERE ${where}
       ORDER BY p.created_at DESC`,
      params
    );

    return NextResponse.json({ projects: res.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      channel_id?: string;
      project_name?: string;
      topic?: string;
      content_type?: string;
      target_duration_minutes?: number;
    };

    if (!body.channel_id || !body.topic) {
      return badRequest('channel_id and topic are required');
    }

    const ch = await queryOne<{ id: string }>(
      `SELECT id FROM youtube_channels WHERE id = $1 AND user_id = $2`,
      [body.channel_id, user.id]
    );
    if (!ch) return badRequest('Channel not found');

    const pkgCode = `PKG-${Date.now().toString(36).toUpperCase()}`;
    const row = await queryOne<{ id: string }>(
      `INSERT INTO video_projects (user_id, channel_id, package_code, project_name, topic, content_type, target_duration_minutes, production_status, production_mode)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'DRAFT','PACKAGE_ONLY') RETURNING id`,
      [
        user.id,
        ch.id,
        pkgCode,
        body.project_name || body.topic,
        body.topic,
        body.content_type || 'LONG_FORM',
        Number(body.target_duration_minutes || 8),
      ]
    );

    return NextResponse.json({ id: row!.id, package_code: pkgCode }, { status: 201 });
  });
}
