import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { loadUserChannelConfig } from '@/lib/wf13/engine';
import { normalizeAndValidateRequest, runQualityValidation } from '@/lib/wf13/stages';
import type { ScriptScene, ShortDraft, ThumbnailConcept } from '@/types/wf13';

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as { projectId?: string };
    if (!body.projectId) return badRequest('projectId is required');

    const proj = await queryOne<Record<string, unknown>>(
      `SELECT * FROM video_projects WHERE id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );
    if (!proj) return badRequest('Project not found');
    const channel = await loadUserChannelConfig(user.id, String(proj.channel_id));
    if (!channel) return badRequest('Channel not found');

    const scriptRow = await queryOne<Record<string, unknown>>(
      `SELECT * FROM video_scripts WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );
    const metaRow = await queryOne<Record<string, unknown>>(
      `SELECT * FROM video_metadata WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );
    const sbRows = await query<ScriptScene>(
      `SELECT scene_number, section, narration, start_sec, end_sec, start_time, end_time
       FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC`,
      [body.projectId, user.id]
    );
    const thumbRows = await query<ThumbnailConcept>(
      `SELECT concept_code AS concept_id, concept_name, main_subject, background, composition, facial_expression, main_text, typography_style, color_direction, visual_hierarchy, image_prompt, image_url, generation_status
       FROM thumbnails WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );
    const shortRows = await query<ShortDraft>(
      `SELECT short_code AS short_id, unique_angle AS angle, hook, source_scene_numbers, duration_class, script, est_seconds, title, description, caption_text, vertical_storyboard, cta, warnings, status
       FROM shorts WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );
    const assetRows = await query<{ generation_status: string }>(
      `SELECT generation_status FROM generated_assets WHERE project_id = $1 AND user_id = $2`,
      [body.projectId, user.id]
    );

    const normReq = normalizeAndValidateRequest({
      request_id: proj.package_code,
      channel_id: channel.channel_id,
      topic: proj.topic,
      primary_keyword: proj.topic,
      content_type: proj.content_type,
      target_duration_minutes: proj.target_duration_minutes,
      video_style: channel.video_style,
    }).request;

    const allTags = [
      ...((metaRow?.primary_tags as string[]) || []),
      ...((metaRow?.secondary_tags as string[]) || []),
      ...((metaRow?.long_tail_tags as string[]) || []),
    ];

    const quality = runQualityValidation({
      request: normReq,
      channel,
      script: {
        has_required_sections: Boolean(scriptRow?.markdown),
        scenes: sbRows.rows,
        sections: (scriptRow?.sections as string[]) || [],
        est_seconds: Number(scriptRow?.estimated_seconds || 0),
        markdown: String(scriptRow?.markdown || ''),
        fact_check_notes: (scriptRow?.fact_check_notes as string[]) || [],
      },
      storyboardDefaultedCount: 0,
      metadata: {
        titles: (metaRow?.title_alternatives as Array<{ title: string }>) || [],
        description: String(metaRow?.description || ''),
        tags: allTags,
        tags_char_estimate: allTags.join(',').length,
      },
      thumbnails: thumbRows.rows,
      injectionFlags: 0,
      shorts: shortRows.rows,
      hasGeneratedAssets: assetRows.rows.some((a) => a.generation_status === 'GENERATED'),
    });

    await execute(`DELETE FROM quality_checks WHERE project_id = $1 AND user_id = $2`, [
      body.projectId,
      user.id,
    ]);
    for (const qc of quality.checks) {
      await execute(
        `INSERT INTO quality_checks (user_id, project_id, check_name, status, detail, overall_status)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [user.id, body.projectId, qc.check, qc.status, qc.detail, quality.overall]
      );
    }
    await execute(
      `UPDATE video_projects SET quality_status = $2, updated_at = NOW() WHERE id = $1 AND user_id = $3`,
      [body.projectId, quality.overall, user.id]
    );

    return NextResponse.json({ quality });
  });
}
