import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { detectFfmpegBinary, startProjectRender } from '@/lib/rendering/ffmpeg-service';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const ffmpeg = await detectFfmpegBinary(user.id);
    const jobs = projectId
      ? await query(
          `SELECT * FROM render_jobs WHERE project_id = $1 AND user_id = $2 ORDER BY created_at DESC`,
          [projectId, user.id]
        )
      : await query(
          `SELECT r.*, p.project_name FROM render_jobs r JOIN video_projects p ON p.id = r.project_id WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT 30`,
          [user.id]
        );
    return NextResponse.json({ ffmpeg, jobs: jobs.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      projectId?: string;
      aspectRatio?: '16:9' | '9:16' | '1:1';
      resolution?: '720p' | '1080p' | '4K';
      includeSubtitles?: boolean;
    };
    if (!body.projectId) return badRequest('projectId is required');

    try {
      const result = await startProjectRender({
        userId: user.id,
        projectId: body.projectId,
        aspectRatio: body.aspectRatio || '16:9',
        resolution: body.resolution || '1080p',
        includeSubtitles: body.includeSubtitles ?? true,
      });
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }
  });
}
