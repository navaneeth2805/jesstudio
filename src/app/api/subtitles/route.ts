import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { buildSubtitles } from '@/lib/wf13/stages';
import type { StoryboardScene } from '@/types/wf13';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    if (projectId) {
      const subtitle = await queryOne(
        `SELECT * FROM subtitles WHERE project_id = $1 AND user_id = $2`,
        [projectId, user.id]
      );
      return NextResponse.json({ subtitle });
    }
    const list = await query(
      `SELECT sb.*, p.project_name FROM subtitles sb JOIN video_projects p ON p.id = sb.project_id WHERE sb.user_id = $1 ORDER BY sb.updated_at DESC`,
      [user.id]
    );
    return NextResponse.json({ subtitles: list.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as { projectId?: string; language?: string };
    if (!body.projectId) return badRequest('projectId is required');

    const scenes = await query<StoryboardScene>(
      `SELECT section, start_sec, end_sec, start_time, narration
       FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC, scene_number ASC`,
      [body.projectId, user.id]
    );
    if (!scenes.rows.length) {
      return badRequest('No storyboard scenes available to generate subtitles.');
    }

    const vo = await queryOne<{ audio_status: string }>(
      `SELECT audio_status FROM voiceovers WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
      [body.projectId, user.id]
    );

    const timingSource =
      vo?.audio_status === 'GENERATED' ? 'AUDIO_ALIGNED' : 'ESTIMATED_FROM_SCRIPT';
    const sub = buildSubtitles({
      storyboard: scenes.rows,
      language: body.language || 'English',
      timingSource,
    });

    await execute(
      `INSERT INTO subtitles (user_id, project_id, language, srt_content, vtt_content, transcript_text, chapters_estimated, cue_count, timing_source, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9,$10)
       ON CONFLICT (project_id) DO UPDATE
       SET srt_content = EXCLUDED.srt_content, vtt_content = EXCLUDED.vtt_content,
           transcript_text = EXCLUDED.transcript_text, chapters_estimated = EXCLUDED.chapters_estimated,
           cue_count = EXCLUDED.cue_count, timing_source = EXCLUDED.timing_source, note = EXCLUDED.note, updated_at = NOW()`,
      [
        user.id,
        body.projectId,
        sub.language,
        sub.srt,
        sub.vtt,
        sub.transcript,
        JSON.stringify(sub.chapters_estimated),
        sub.cue_count,
        sub.timing_source,
        sub.note,
      ]
    );

    return NextResponse.json({ ok: true, subtitle: sub });
  });
}

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      projectId?: string;
      srt_content?: string;
      vtt_content?: string;
      transcript_text?: string;
    };
    if (!body.projectId) return badRequest('projectId is required');
    await execute(
      `UPDATE subtitles
       SET srt_content = COALESCE($3, srt_content),
           vtt_content = COALESCE($4, vtt_content),
           transcript_text = COALESCE($5, transcript_text),
           updated_at = NOW()
       WHERE project_id = $1 AND user_id = $2`,
      [
        body.projectId,
        user.id,
        body.srt_content ?? null,
        body.vtt_content ?? null,
        body.transcript_text ?? null,
      ]
    );
    return NextResponse.json({ ok: true });
  });
}
