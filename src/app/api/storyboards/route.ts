import { NextRequest, NextResponse } from 'next/server';
import { query, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const scenes = projectId
      ? await query(
          `SELECT * FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC, scene_number ASC`,
          [projectId, user.id]
        )
      : await query(
          `SELECT sb.*, p.project_name
           FROM storyboard_scenes sb
           JOIN video_projects p ON p.id = sb.project_id
           WHERE sb.user_id = $1
           ORDER BY sb.created_at DESC LIMIT 100`,
          [user.id]
        );
    return NextResponse.json({ scenes: scenes.rows });
  });
}

export async function PUT(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      projectId?: string;
      scenes?: Array<{
        scene_number: number;
        section: string;
        start_sec: number;
        end_sec: number;
        start_time: string;
        end_time: string;
        narration: string;
        visual_description: string;
        camera_direction: string;
        on_screen_text: string;
        asset_type: string;
        asset_prompt: string;
        transition: string;
        license_note: string;
      }>;
    };

    if (!body.projectId || !Array.isArray(body.scenes)) {
      return badRequest('projectId and scenes array are required');
    }

    await execute(
      `DELETE FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );

    for (let i = 0; i < body.scenes.length; i++) {
      const s = body.scenes[i];
      await execute(
        `INSERT INTO storyboard_scenes (
           user_id, project_id, scene_number, section, start_sec, end_sec,
           start_time, end_time, narration, visual_description, camera_direction,
           on_screen_text, asset_type, asset_prompt, transition, license_note,
           visual_source, sort_order
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'USER_EDITED',$17)`,
        [
          user.id,
          body.projectId,
          i + 1,
          s.section || 'MAIN',
          Number(s.start_sec || 0),
          Number(s.end_sec || 5),
          s.start_time || '00:00',
          s.end_time || '00:05',
          s.narration || '',
          s.visual_description || '',
          s.camera_direction || 'static',
          String(s.on_screen_text || '').slice(0, 60),
          s.asset_type || 'STOCK_FOOTAGE',
          s.asset_prompt || '',
          s.transition || 'CUT',
          s.license_note || 'Verify licence before use',
          i,
        ]
      );
    }

    return NextResponse.json({ ok: true, count: body.scenes.length });
  });
}
