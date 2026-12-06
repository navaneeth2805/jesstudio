import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { generateImageAsset, uploadToSupabaseOrLocal } from '@/lib/media/providers';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const thumbs = projectId
      ? await query(
          `SELECT * FROM thumbnails WHERE project_id = $1 AND user_id = $2 ORDER BY concept_code ASC`,
          [projectId, user.id]
        )
      : await query(
          `SELECT t.*, p.project_name FROM thumbnails t JOIN video_projects p ON p.id = t.project_id WHERE t.user_id = $1 ORDER BY t.created_at DESC LIMIT 60`,
          [user.id]
        );
    return NextResponse.json({ thumbnails: thumbs.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const contentType = req.headers.get('content-type') || '';

    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const projectId = String(formData.get('projectId') || '');
      if (!file || !projectId) return badRequest('file and projectId are required');
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        return badRequest('Thumbnails must be PNG, JPEG, or WEBP');
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const saved = await uploadToSupabaseOrLocal({
        userId: user.id,
        folder: projectId,
        fileName: `thumb-upload-${Date.now()}.png`,
        buffer,
        contentType: file.type,
      });

      await execute(`UPDATE thumbnails SET is_selected = FALSE WHERE project_id = $1 AND user_id = $2`, [
        projectId,
        user.id,
      ]);
      await execute(
        `INSERT INTO thumbnails (user_id, project_id, concept_code, concept_name, image_url, provider, generation_status, is_selected)
         VALUES ($1,$2,$3,'Custom Uploaded Thumbnail',$4,'USER_UPLOAD','GENERATED',TRUE)`,
        [user.id, projectId, `THUMB-UPL-${Date.now().toString(36).toUpperCase()}`, saved.publicUrl]
      );
      await execute(
        `UPDATE video_projects SET selected_thumbnail_url = $2, updated_at = NOW() WHERE id = $1 AND user_id = $3`,
        [projectId, saved.publicUrl, user.id]
      );
      return NextResponse.json({ ok: true, imageUrl: saved.publicUrl });
    }

    const body = (await req.json()) as {
      action?: 'generate' | 'select' | 'edit';
      thumbnailId?: string;
      main_text?: string;
      image_prompt?: string;
    };
    if (!body.thumbnailId) return badRequest('thumbnailId is required');

    const thumb = await queryOne<{
      id: string;
      project_id: string;
      concept_code: string;
      image_prompt: string;
      image_url: string;
    }>(`SELECT * FROM thumbnails WHERE id = $1 AND user_id = $2`, [body.thumbnailId, user.id]);
    if (!thumb) return badRequest('Thumbnail not found');

    if (body.action === 'select') {
      await execute(`UPDATE thumbnails SET is_selected = FALSE WHERE project_id = $1 AND user_id = $2`, [
        thumb.project_id,
        user.id,
      ]);
      await execute(`UPDATE thumbnails SET is_selected = TRUE, updated_at = NOW() WHERE id = $1`, [
        thumb.id,
      ]);
      if (thumb.image_url) {
        await execute(
          `UPDATE video_projects SET selected_thumbnail_url = $2, updated_at = NOW() WHERE id = $1 AND user_id = $3`,
          [thumb.project_id, thumb.image_url, user.id]
        );
      }
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'edit') {
      await execute(
        `UPDATE thumbnails SET main_text = COALESCE($2, main_text), image_prompt = COALESCE($3, image_prompt), updated_at = NOW() WHERE id = $1`,
        [thumb.id, body.main_text ?? null, body.image_prompt ?? null]
      );
      return NextResponse.json({ ok: true });
    }

    // Generate image via provider (1792x1024 YouTube 16:9 compatible)
    const prompt = body.image_prompt || thumb.image_prompt;
    await execute(
      `UPDATE thumbnails SET generation_status = 'GENERATION_IN_PROGRESS', image_prompt = $2, updated_at = NOW() WHERE id = $1`,
      [thumb.id, prompt]
    );

    try {
      const res = await generateImageAsset({
        userId: user.id,
        projectId: thumb.project_id,
        prompt,
        size: '1792x1024',
        fileNamePrefix: thumb.concept_code,
      });
      await execute(
        `UPDATE thumbnails SET image_url = $2, provider = $3, generation_status = 'GENERATED', updated_at = NOW() WHERE id = $1`,
        [thumb.id, res.url, res.provider]
      );
      return NextResponse.json({ ok: true, imageUrl: res.url, status: 'GENERATED' });
    } catch (err) {
      await execute(
        `UPDATE thumbnails SET generation_status = 'FAILED', updated_at = NOW() WHERE id = $1`,
        [thumb.id]
      );
      return NextResponse.json({ error: (err as Error).message }, { status: 400 });
    }
  });
}
