import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { generateVoiceoverAudio, uploadToSupabaseOrLocal } from '@/lib/media/providers';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    if (projectId) {
      const voiceover = await queryOne(
        `SELECT * FROM voiceovers WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
        [projectId, user.id]
      );
      return NextResponse.json({ voiceover });
    }
    const list = await query(
      `SELECT v.*, p.project_name
       FROM voiceovers v
       JOIN video_projects p ON p.id = v.project_id
       WHERE v.user_id = $1 ORDER BY v.updated_at DESC`,
      [user.id]
    );
    return NextResponse.json({ voiceovers: list.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const projectId = String(formData.get('projectId') || '');
      const voiceoverId = String(formData.get('voiceoverId') || '');
      if (!file || !projectId) return badRequest('file and projectId are required');
      const allowed = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a'];
      if (!allowed.includes(file.type)) {
        return badRequest('Only MP3, WAV, OGG, or M4A audio files are supported');
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await uploadToSupabaseOrLocal({
        userId: user.id,
        folder: projectId,
        fileName: `custom-vo-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`,
        buffer,
        contentType: file.type,
      });

      if (voiceoverId) {
        await execute(
          `UPDATE voiceovers SET audio_url = $2, tts_provider = 'USER_UPLOAD', audio_status = 'GENERATED', error_message = NULL, updated_at = NOW() WHERE id = $1 AND user_id = $3`,
          [voiceoverId, saved.publicUrl, user.id]
        );
      } else {
        await execute(
          `INSERT INTO voiceovers (user_id, project_id, tts_provider, audio_url, audio_status) VALUES ($1,$2,'USER_UPLOAD',$3,'GENERATED')`,
          [user.id, projectId, saved.publicUrl]
        );
      }
      return NextResponse.json({ ok: true, audioUrl: saved.publicUrl });
    }

    const body = (await req.json()) as {
      projectId?: string;
      voiceoverId?: string;
      text?: string;
      voice?: string;
      speed?: number;
      provider?: string;
    };
    if (!body.projectId) return badRequest('projectId is required');

    let vo = body.voiceoverId
      ? await queryOne<{ id: string }>(`SELECT id FROM voiceovers WHERE id = $1 AND user_id = $2`, [
          body.voiceoverId,
          user.id,
        ])
      : await queryOne<{ id: string }>(
          `SELECT id FROM voiceovers WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
          [body.projectId, user.id]
        );

    if (!vo) {
      vo = await queryOne<{ id: string }>(
        `INSERT INTO voiceovers (user_id, project_id, audio_status) VALUES ($1,$2,'NOT_GENERATED') RETURNING id`,
        [user.id, body.projectId]
      );
    }

    let narrationText = body.text || '';
    if (!narrationText) {
      const scenes = await query<{ narration: string }>(
        `SELECT narration FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC`,
        [body.projectId, user.id]
      );
      narrationText = scenes.rows.map((r) => r.narration).join(' ');
    }
    if (!narrationText.trim()) {
      return badRequest('No narration text found. Generate or write a script first.');
    }

    try {
      const result = await generateVoiceoverAudio({
        userId: user.id,
        projectId: body.projectId,
        voiceoverId: vo!.id,
        text: narrationText,
        voice: body.voice,
        speed: body.speed,
        providerOverride: body.provider,
      });
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }
  });
}
