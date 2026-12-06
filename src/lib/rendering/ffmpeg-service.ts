import { execFile } from 'child_process';
import fs from 'fs';
import path from 'path';
import { promisify } from 'util';
import { execute, query, queryOne } from '@/lib/db';
import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { isValidHttpsExternalUrl } from '@/lib/security/sanitize';
import { createNotification } from '@/lib/notifications/email';
import { uploadToSupabaseOrLocal } from '@/lib/media/providers';

const execFileAsync = promisify(execFile);

export async function detectFfmpegBinary(userId?: string): Promise<{
  available: boolean;
  path: string | null;
  version: string | null;
  error?: string;
}> {
  let candidate = process.env.FFMPEG_PATH || 'ffmpeg';
  if (userId) {
    const conn = await getResolvedIntegration(userId, 'FFMPEG');
    if (conn.config.ffmpeg_path) candidate = conn.config.ffmpeg_path;
  }

  try {
    const { stdout } = await execFileAsync(candidate, ['-version'], { timeout: 5000 });
    const firstLine = stdout.split(/\r?\n/)[0] || 'ffmpeg detected';
    return { available: true, path: candidate, version: firstLine };
  } catch {
    return {
      available: false,
      path: null,
      version: null,
      error:
        'FFmpeg binary not found on host PATH and FFMPEG_PATH is not configured. Install FFmpeg or configure a remote Cloud Rendering Service in Integrations.',
    };
  }
}

export interface RenderProjectInput {
  userId: string;
  projectId: string;
  aspectRatio: '16:9' | '9:16' | '1:1';
  resolution: '720p' | '1080p' | '4K';
  includeSubtitles?: boolean;
  musicVolume?: number;
  voiceoverVolume?: number;
}

function getDimensions(
  aspectRatio: '16:9' | '9:16' | '1:1',
  resolution: '720p' | '1080p' | '4K'
): { width: number; height: number } {
  const scale = resolution === '4K' ? 2 : resolution === '720p' ? 0.6667 : 1;
  if (aspectRatio === '9:16') {
    return { width: Math.round(1080 * scale), height: Math.round(1920 * scale) };
  }
  if (aspectRatio === '1:1') {
    return { width: Math.round(1080 * scale), height: Math.round(1080 * scale) };
  }
  return { width: Math.round(1920 * scale), height: Math.round(1080 * scale) };
}

export async function startProjectRender(input: RenderProjectInput): Promise<{
  jobId: string;
  status: string;
  provider: string;
  outputUrl?: string;
  message: string;
}> {
  const project = await queryOne<{
    id: string;
    project_name: string;
    package_code: string;
    channel_id: string;
  }>(
    `SELECT id, project_name, package_code, channel_id FROM video_projects WHERE id = $1 AND user_id = $2`,
    [input.projectId, input.userId]
  );
  if (!project) {
    throw new Error('PROJECT_NOT_FOUND');
  }

  const scenes = await query<{
    scene_number: number;
    start_sec: number;
    end_sec: number;
    narration: string;
    asset_type: string;
    asset_prompt: string;
    on_screen_text: string;
    transition: string;
  }>(
    `SELECT scene_number, start_sec, end_sec, narration, asset_type, asset_prompt, on_screen_text, transition
     FROM storyboard_scenes WHERE project_id = $1 AND user_id = $2 ORDER BY sort_order ASC, scene_number ASC`,
    [input.projectId, input.userId]
  );

  const assets = await query<{
    scene_number: number;
    asset_url: string;
    generation_status: string;
    asset_type: string;
  }>(
    `SELECT scene_number, asset_url, generation_status, asset_type
     FROM generated_assets WHERE project_id = $1 AND user_id = $2`,
    [input.projectId, input.userId]
  );

  const voiceover = await queryOne<{ audio_url: string | null; audio_status: string }>(
    `SELECT audio_url, audio_status FROM voiceovers WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
    [input.projectId, input.userId]
  );

  const subtitle = await queryOne<{ srt_content: string }>(
    `SELECT srt_content FROM subtitles WHERE project_id = $1 AND user_id = $2 LIMIT 1`,
    [input.projectId, input.userId]
  );

  const remoteRender = await getResolvedIntegration(input.userId, 'RENDER_SERVICE');
  const ffmpeg = await detectFfmpegBinary(input.userId);

  // Check remote render service first if configured
  if (
    remoteRender.status === 'CONNECTED' &&
    remoteRender.config.endpoint_url &&
    isValidHttpsExternalUrl(remoteRender.config.endpoint_url)
  ) {
    const jobRow = await queryOne<{ id: string }>(
      `INSERT INTO render_jobs (user_id, project_id, provider, aspect_ratio, resolution, status, progress_pct, timeline_config, started_at)
       VALUES ($1, $2, $3, $4, $5, 'SUBMITTED', 10, $6::jsonb, NOW())
       RETURNING id`,
      [
        input.userId,
        input.projectId,
        remoteRender.config.endpoint_url,
        input.aspectRatio,
        input.resolution,
        JSON.stringify({ scenes: scenes.rows.length, includeSubtitles: input.includeSubtitles }),
      ]
    );

    const payload = {
      job_ref: jobRow!.id,
      package_ref: project.package_code,
      title: project.project_name,
      aspect_ratio: input.aspectRatio,
      resolution: input.resolution,
      scenes: scenes.rows,
      assets: assets.rows.filter((a) => a.generation_status === 'GENERATED' && a.asset_url),
      voiceover_url: voiceover?.audio_url || null,
      captions_srt: input.includeSubtitles ? subtitle?.srt_content || '' : '',
    };

    const res = await fetch(remoteRender.config.endpoint_url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(remoteRender.secrets.api_key
          ? { Authorization: `Bearer ${remoteRender.secrets.api_key}` }
          : {}),
      },
      body: JSON.stringify(payload),
    });

    if (!res.ok) {
      const errMsg = `Remote render service returned HTTP ${res.status}: ${await res.text()}`;
      await execute(
        `UPDATE render_jobs SET status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
        [jobRow!.id, errMsg]
      );
      throw new Error(errMsg);
    }

    const rJson = (await res.json()) as { job_id?: string; output_url?: string };
    const extJobId = rJson.job_id || '';
    const isDone = Boolean(rJson.output_url);

    await execute(
      `UPDATE render_jobs SET external_job_id = $2, status = $3, progress_pct = $4, output_url = $5, completed_at = CASE WHEN $3 = 'COMPLETED' THEN NOW() ELSE NULL END, updated_at = NOW() WHERE id = $1`,
      [jobRow!.id, extJobId, isDone ? 'COMPLETED' : 'RENDERING', isDone ? 100 : 25, rJson.output_url || null]
    );

    if (isDone && rJson.output_url) {
      await execute(
        `UPDATE video_projects SET rendered_video_url = $2, production_status = 'VIDEO_READY', production_mode = 'RENDERED', updated_at = NOW() WHERE id = $1`,
        [input.projectId, rJson.output_url]
      );
    } else {
      await execute(
        `UPDATE video_projects SET production_status = 'RENDERING', updated_at = NOW() WHERE id = $1`,
        [input.projectId]
      );
    }

    return {
      jobId: jobRow!.id,
      status: isDone ? 'COMPLETED' : 'RENDERING',
      provider: remoteRender.config.endpoint_url,
      outputUrl: rJson.output_url,
      message: isDone
        ? 'Remote render service completed video rendering.'
        : 'Render job submitted to remote rendering service.',
    };
  }

  // Fallback to local FFmpeg if installed
  if (!ffmpeg.available || !ffmpeg.path) {
    throw new Error(
      'RENDER_SERVICE_NOT_CONNECTED: Neither local FFmpeg nor a remote HTTPS Render Service is connected. Configure FFmpeg or a Render Service in Integrations.'
    );
  }

  const generatedAssets = assets.rows.filter(
    (a) => a.generation_status === 'GENERATED' && a.asset_url
  );
  if (generatedAssets.length === 0 && !voiceover?.audio_url) {
    throw new Error(
      'NO_MEDIA_ASSETS_READY: Generate or upload at least one visual asset or voiceover audio before rendering with FFmpeg.'
    );
  }

  const jobRow = await queryOne<{ id: string }>(
    `INSERT INTO render_jobs (user_id, project_id, provider, aspect_ratio, resolution, status, progress_pct, started_at)
     VALUES ($1, $2, 'FFMPEG', $3, $4, 'RENDERING', 15, NOW())
     RETURNING id`,
    [input.userId, input.projectId, input.aspectRatio, input.resolution]
  );

  await execute(
    `UPDATE video_projects SET production_status = 'RENDERING', updated_at = NOW() WHERE id = $1`,
    [input.projectId]
  );

  await createNotification({
    userId: input.userId,
    projectId: input.projectId,
    eventType: 'RENDERING_STARTED',
    title: `Rendering started: ${project.project_name}`,
    message: `FFmpeg rendering (${input.aspectRatio}, ${input.resolution}) is underway.`,
    actionUrl: `/editor?projectId=${input.projectId}`,
  });

  const tmpDir = path.join(process.cwd(), '.tmp-renders', jobRow!.id);
  fs.mkdirSync(tmpDir, { recursive: true });

  try {
    const { width, height } = getDimensions(input.aspectRatio, input.resolution);
    const outFile = path.join(tmpDir, `final-${input.projectId}.mp4`);

    // Build FFmpeg inputs from generated local image/video assets or solid slate fallback when only audio exists
    const resolveLocalPath = (url: string): string | null => {
      if (url.startsWith('/uploads/')) {
        const p = path.join(process.cwd(), 'public', url);
        return fs.existsSync(p) ? p : null;
      }
      return null;
    };

    const firstVisual = generatedAssets
      .map((a) => resolveLocalPath(a.asset_url))
      .find((p): p is string => Boolean(p));
    const audioPath = voiceover?.audio_url ? resolveLocalPath(voiceover.audio_url) : null;

    const totalDur = Math.max(
      5,
      scenes.rows.reduce((acc, s) => acc + Math.max(2, Number(s.end_sec) - Number(s.start_sec)), 0)
    );

    const args: string[] = ['-y'];
    if (firstVisual && /\.(mp4|mov|webm)$/i.test(firstVisual)) {
      args.push('-stream_loop', '-1', '-i', firstVisual);
    } else if (firstVisual) {
      args.push('-loop', '1', '-i', firstVisual);
    } else {
      args.push('-f', 'lavfi', '-i', `color=c=#080B14:s=${width}x${height}:d=${totalDur}`);
    }

    if (audioPath) {
      args.push('-i', audioPath);
    }

    args.push(
      '-vf',
      `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2,format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-t',
      String(totalDur)
    );

    if (audioPath) {
      args.push('-c:a', 'aac', '-shortest');
    } else {
      args.push('-an');
    }
    args.push(outFile);

    await execFileAsync(ffmpeg.path, args, { timeout: 180000 });
    const renderedBuffer = fs.readFileSync(outFile);
    const saved = await uploadToSupabaseOrLocal({
      userId: input.userId,
      folder: input.projectId,
      fileName: `rendered-${input.aspectRatio.replace(':', 'x')}-${Date.now()}.mp4`,
      buffer: renderedBuffer,
      contentType: 'video/mp4',
    });

    await execute(
      `UPDATE render_jobs SET status = 'COMPLETED', progress_pct = 100, output_url = $2, completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [jobRow!.id, saved.publicUrl]
    );
    await execute(
      `UPDATE video_projects SET rendered_video_url = $2, production_status = 'VIDEO_READY', production_mode = 'RENDERED', updated_at = NOW() WHERE id = $1`,
      [input.projectId, saved.publicUrl]
    );

    await createNotification({
      userId: input.userId,
      projectId: input.projectId,
      eventType: 'VIDEO_READY',
      title: `Video ready: ${project.project_name}`,
      message: `FFmpeg completed rendering (${input.aspectRatio}, ${input.resolution}).`,
      actionUrl: `/projects/${input.projectId}`,
    });

    return {
      jobId: jobRow!.id,
      status: 'COMPLETED',
      provider: 'FFMPEG',
      outputUrl: saved.publicUrl,
      message: 'FFmpeg video rendering completed.',
    };
  } catch (err) {
    const errMsg = (err as Error).message;
    await execute(
      `UPDATE render_jobs SET status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
      [jobRow!.id, errMsg]
    );
    await execute(
      `UPDATE video_projects SET production_status = 'FAILED', updated_at = NOW() WHERE id = $1`,
      [input.projectId]
    );
    throw err;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
