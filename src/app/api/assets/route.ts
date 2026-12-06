import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import {
  generateImageAsset,
  generateVideoClipAsset,
  uploadToSupabaseOrLocal,
} from '@/lib/media/providers';
import { createNotification } from '@/lib/notifications/email';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const assets = projectId
      ? await query(
          `SELECT * FROM generated_assets WHERE project_id = $1 AND user_id = $2 ORDER BY scene_number ASC`,
          [projectId, user.id]
        )
      : await query(
          `SELECT a.*, p.project_name
           FROM generated_assets a
           JOIN video_projects p ON p.id = a.project_id
           WHERE a.user_id = $1
           ORDER BY a.created_at DESC LIMIT 120`,
          [user.id]
        );
    return NextResponse.json({ assets: assets.rows });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const contentType = req.headers.get('content-type') || '';

    // Multipart upload for custom user images/videos
    if (contentType.includes('multipart/form-data')) {
      const formData = await req.formData();
      const file = formData.get('file') as File | null;
      const projectId = String(formData.get('projectId') || '');
      const assetId = String(formData.get('assetId') || '');
      const sceneNumber = Number(formData.get('sceneNumber') || 0);

      if (!file || !projectId) {
        return badRequest('file and projectId are required');
      }
      if (file.size > 50 * 1024 * 1024) {
        return badRequest('File size exceeds 50MB limit');
      }
      const allowedMime = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'];
      if (!allowedMime.includes(file.type)) {
        return badRequest('Only PNG, JPEG, WEBP, MP4, or WEBM files are supported');
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const saved = await uploadToSupabaseOrLocal({
        userId: user.id,
        folder: projectId,
        fileName: `custom-${Date.now()}-${safeName}`,
        buffer,
        contentType: file.type,
      });

      if (assetId) {
        await execute(
          `UPDATE generated_assets
           SET asset_url = $2, storage_path = $3, provider = 'USER_UPLOAD',
               generation_status = 'GENERATED', license_info = 'User uploaded media', error_message = NULL, updated_at = NOW()
           WHERE id = $1 AND user_id = $4`,
          [assetId, saved.publicUrl, saved.storagePath, user.id]
        );
      } else {
        await execute(
          `INSERT INTO generated_assets (user_id, project_id, asset_code, scene_number, asset_type, prompt, provider, asset_url, storage_path, generation_status, license_info)
           VALUES ($1,$2,$3,$4,$5,'User uploaded media','USER_UPLOAD',$6,$7,'GENERATED','User uploaded media')`,
          [
            user.id,
            projectId,
            `AST-UPL-${Date.now().toString(36).toUpperCase()}`,
            sceneNumber,
            file.type.startsWith('video/') ? 'AI_VIDEO' : 'AI_IMAGE',
            saved.publicUrl,
            saved.storagePath,
          ]
        );
      }

      return NextResponse.json({ ok: true, assetUrl: saved.publicUrl });
    }

    const body = (await req.json()) as {
      assetId?: string;
      prompt?: string;
      mode?: 'image' | 'video';
    };
    if (!body.assetId) return badRequest('assetId is required');

    const asset = await queryOne<{
      id: string;
      project_id: string;
      asset_code: string;
      asset_type: string;
      prompt: string;
    }>(`SELECT * FROM generated_assets WHERE id = $1 AND user_id = $2`, [
      body.assetId,
      user.id,
    ]);
    if (!asset) return badRequest('Asset not found');

    const prompt = body.prompt || asset.prompt;
    await execute(
      `UPDATE generated_assets SET generation_status = 'GENERATION_IN_PROGRESS', prompt = $2, error_message = NULL, updated_at = NOW() WHERE id = $1`,
      [asset.id, prompt]
    );

    try {
      const isVideo = body.mode === 'video' || asset.asset_type === 'AI_VIDEO' || asset.asset_type === 'ANIMATION';
      if (isVideo && body.mode !== 'image') {
        const res = await generateVideoClipAsset({
          userId: user.id,
          projectId: asset.project_id,
          prompt,
        });
        await execute(
          `UPDATE generated_assets SET asset_url = $2, provider = $3, generation_status = $4, updated_at = NOW() WHERE id = $1`,
          [asset.id, res.url, res.provider, res.status]
        );
        return NextResponse.json({ ok: true, assetUrl: res.url, status: res.status });
      } else {
        const res = await generateImageAsset({
          userId: user.id,
          projectId: asset.project_id,
          prompt,
          fileNamePrefix: asset.asset_code,
        });
        await execute(
          `UPDATE generated_assets SET asset_url = $2, storage_path = $3, provider = $4, generation_status = 'GENERATED', updated_at = NOW() WHERE id = $1`,
          [asset.id, res.url, res.storagePath, res.provider]
        );
        await createNotification({
          userId: user.id,
          projectId: asset.project_id,
          eventType: 'ASSET_GENERATED',
          title: `Asset generated: ${asset.asset_code}`,
          message: `Generated using ${res.provider}.`,
          actionUrl: `/assets?projectId=${asset.project_id}`,
        });
        return NextResponse.json({ ok: true, assetUrl: res.url, status: 'GENERATED' });
      }
    } catch (err) {
      const msg = (err as Error).message;
      await execute(
        `UPDATE generated_assets SET generation_status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
        [asset.id, msg]
      );
      return NextResponse.json({ error: msg, status: 'FAILED' }, { status: 400 });
    }
  });
}
