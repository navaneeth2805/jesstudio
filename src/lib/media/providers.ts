import fs from 'fs';
import path from 'path';
import { execute, queryOne } from '@/lib/db';
import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { isValidHttpsExternalUrl } from '@/lib/security/sanitize';
import { createNotification } from '@/lib/notifications/email';

function getStorageDir(sub: string): string {
  const dir = path.join(process.cwd(), 'public', 'uploads', sub);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export async function uploadToSupabaseOrLocal(params: {
  userId: string;
  folder: string;
  fileName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ publicUrl: string; storagePath: string }> {
  const supa = await getResolvedIntegration(params.userId, 'SUPABASE_STORAGE');
  if (
    supa.status === 'CONNECTED' &&
    supa.config.supabase_url &&
    supa.secrets.service_role_key
  ) {
    const bucket = supa.config.bucket || 'wf13-media';
    const objectPath = `${params.userId}/${params.folder}/${params.fileName}`;
    const baseUrl = supa.config.supabase_url.replace(/\/$/, '');
    const res = await fetch(`${baseUrl}/storage/v1/object/${bucket}/${objectPath}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${supa.secrets.service_role_key}`,
        'Content-Type': params.contentType,
        'x-upsert': 'true',
      },
      body: new Uint8Array(params.buffer),
    });
    if (res.ok) {
      return {
        publicUrl: `${baseUrl}/storage/v1/object/public/${bucket}/${objectPath}`,
        storagePath: objectPath,
      };
    }
  }

  const dir = getStorageDir(path.join(params.userId, params.folder));
  const fullPath = path.join(dir, params.fileName);
  fs.writeFileSync(fullPath, params.buffer);
  return {
    publicUrl: `/uploads/${params.userId}/${params.folder}/${params.fileName}`,
    storagePath: fullPath,
  };
}

export async function generateImageAsset(params: {
  userId: string;
  projectId: string;
  prompt: string;
  size?: '1792x1024' | '1024x1792' | '1024x1024';
  fileNamePrefix: string;
}): Promise<{ url: string; provider: string; storagePath: string }> {
  const imgConn = await getResolvedIntegration(params.userId, 'IMAGE_GEN');
  const openaiConn = await getResolvedIntegration(params.userId, 'OPENAI');

  const apiKey = imgConn.secrets.api_key || openaiConn.secrets.api_key;
  const provider = imgConn.config.provider || 'OPENAI';
  const endpointUrl = imgConn.config.endpoint_url;

  if (!apiKey && (!endpointUrl || !isValidHttpsExternalUrl(endpointUrl))) {
    throw new Error(
      'IMAGE_PROVIDER_NOT_CONNECTED: Configure Image Generation or OpenAI API key in Integrations.'
    );
  }

  if (provider === 'CUSTOM_HTTP' && endpointUrl) {
    if (!isValidHttpsExternalUrl(endpointUrl)) {
      throw new Error('INVALID_ENDPOINT: Custom image endpoint must be a public HTTPS URL.');
    }
    const res = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({ prompt: params.prompt, size: params.size || '1792x1024' }),
    });
    if (!res.ok) {
      throw new Error(`Custom image provider HTTP ${res.status}: ${await res.text()}`);
    }
    const data = (await res.json()) as { url?: string; b64_json?: string };
    if (data.b64_json) {
      const saved = await uploadToSupabaseOrLocal({
        userId: params.userId,
        folder: params.projectId,
        fileName: `${params.fileNamePrefix}-${Date.now()}.png`,
        buffer: Buffer.from(data.b64_json, 'base64'),
        contentType: 'image/png',
      });
      return { url: saved.publicUrl, provider: 'CUSTOM_HTTP', storagePath: saved.storagePath };
    }
    if (data.url) {
      return { url: data.url, provider: 'CUSTOM_HTTP', storagePath: data.url };
    }
    throw new Error('Custom image provider returned neither url nor b64_json.');
  }

  const res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: 'dall-e-3',
      prompt: params.prompt.slice(0, 3800),
      n: 1,
      size: params.size || '1792x1024',
      response_format: 'b64_json',
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenAI Image HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { data?: Array<{ b64_json?: string }> };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error('OpenAI Image response did not contain image bytes.');
  }

  const saved = await uploadToSupabaseOrLocal({
    userId: params.userId,
    folder: params.projectId,
    fileName: `${params.fileNamePrefix}-${Date.now()}.png`,
    buffer: Buffer.from(b64, 'base64'),
    contentType: 'image/png',
  });

  await execute(
    `INSERT INTO usage_records (user_id, project_id, provider, operation, units, unit_type, estimated_cost_usd)
     VALUES ($1, $2, 'OPENAI_IMAGE', 'IMAGE_GENERATION', 1, 'images', 0.04)`,
    [params.userId, params.projectId]
  );

  return { url: saved.publicUrl, provider: 'OPENAI', storagePath: saved.storagePath };
}

export async function generateVideoClipAsset(params: {
  userId: string;
  projectId: string;
  prompt: string;
  durationSec?: number;
}): Promise<{ url: string; provider: string; status: 'GENERATED' | 'GENERATION_IN_PROGRESS' }> {
  const vidConn = await getResolvedIntegration(params.userId, 'VIDEO_GEN');
  if (vidConn.status !== 'CONNECTED' || !vidConn.config.endpoint_url) {
    throw new Error(
      'VIDEO_PROVIDER_NOT_CONNECTED: Configure an AI Video Clip Provider endpoint in Integrations.'
    );
  }
  if (!isValidHttpsExternalUrl(vidConn.config.endpoint_url)) {
    throw new Error('INVALID_ENDPOINT: Video provider endpoint must be a public HTTPS URL.');
  }

  const res = await fetch(vidConn.config.endpoint_url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(vidConn.secrets.api_key
        ? { Authorization: `Bearer ${vidConn.secrets.api_key}` }
        : {}),
    },
    body: JSON.stringify({
      prompt: params.prompt,
      duration_seconds: params.durationSec || 5,
    }),
  });

  if (!res.ok) {
    throw new Error(`Video provider HTTP ${res.status}: ${await res.text()}`);
  }
  const data = (await res.json()) as { url?: string; status?: string };
  if (data.url) {
    return {
      url: data.url,
      provider: vidConn.config.provider || 'CUSTOM_HTTP',
      status: 'GENERATED',
    };
  }
  return {
    url: '',
    provider: vidConn.config.provider || 'CUSTOM_HTTP',
    status: 'GENERATION_IN_PROGRESS',
  };
}

export async function generateVoiceoverAudio(params: {
  userId: string;
  projectId: string;
  voiceoverId: string;
  text: string;
  voice?: string;
  speed?: number;
  providerOverride?: string;
}): Promise<{ audioUrl: string; provider: string; estimatedBytes: number }> {
  const ttsConn = await getResolvedIntegration(params.userId, 'TTS');
  const openaiConn = await getResolvedIntegration(params.userId, 'OPENAI');

  const provider = (
    params.providerOverride ||
    ttsConn.config.provider ||
    'OPENAI'
  ).toUpperCase();

  await execute(
    `UPDATE voiceovers SET audio_status = 'GENERATION_IN_PROGRESS', error_message = NULL, updated_at = NOW() WHERE id = $1`,
    [params.voiceoverId]
  );

  try {
    let audioBuffer: Buffer;
    let ext = 'mp3';
    let mime = 'audio/mpeg';

    if (provider === 'ELEVENLABS') {
      const apiKey = ttsConn.secrets.api_key;
      if (!apiKey) {
        throw new Error('TTS_NOT_CONNECTED: ElevenLabs API key is not configured.');
      }
      const voiceId = params.voice || '21m00Tcm4TlvDq8ikWAM';
      const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'xi-api-key': apiKey,
        },
        body: JSON.stringify({
          text: params.text.slice(0, 5000),
          model_id: 'eleven_multilingual_v2',
        }),
      });
      if (!res.ok) {
        throw new Error(`ElevenLabs HTTP ${res.status}: ${await res.text()}`);
      }
      audioBuffer = Buffer.from(await res.arrayBuffer());
    } else if (provider === 'CUSTOM_HTTP') {
      if (!ttsConn.config.endpoint_url || !isValidHttpsExternalUrl(ttsConn.config.endpoint_url)) {
        throw new Error('TTS_NOT_CONNECTED: Custom HTTPS TTS endpoint is not configured.');
      }
      const res = await fetch(ttsConn.config.endpoint_url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(ttsConn.secrets.api_key ? { Authorization: `Bearer ${ttsConn.secrets.api_key}` } : {}),
        },
        body: JSON.stringify({
          text: params.text,
          voice: params.voice || 'alloy',
          speed: params.speed || 1.0,
        }),
      });
      if (!res.ok) {
        throw new Error(`Custom TTS HTTP ${res.status}: ${await res.text()}`);
      }
      audioBuffer = Buffer.from(await res.arrayBuffer());
    } else {
      const apiKey = ttsConn.secrets.api_key || openaiConn.secrets.api_key;
      if (!apiKey) {
        throw new Error(
          'TTS_NOT_CONNECTED: Configure OpenAI or TTS provider API key in Integrations.'
        );
      }
      const res = await fetch('https://api.openai.com/v1/audio/speech', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'tts-1',
          voice: params.voice || 'alloy',
          input: params.text.slice(0, 4096),
          speed: Math.max(0.25, Math.min(4.0, params.speed || 1.0)),
          response_format: 'mp3',
        }),
      });
      if (!res.ok) {
        throw new Error(`OpenAI TTS HTTP ${res.status}: ${await res.text()}`);
      }
      audioBuffer = Buffer.from(await res.arrayBuffer());
    }

    const saved = await uploadToSupabaseOrLocal({
      userId: params.userId,
      folder: params.projectId,
      fileName: `voiceover-${Date.now()}.${ext}`,
      buffer: audioBuffer,
      contentType: mime,
    });

    // Estimate audio duration safely (~16kbps-128kbps fallback only if ffprobe unavailable)
    const proj = await queryOne<{ actual_duration_seconds: number | null }>(
      `SELECT actual_duration_seconds FROM video_projects WHERE id = $1`,
      [params.projectId]
    );
    const estDuration = proj?.actual_duration_seconds || Math.round((params.text.split(/\s+/).length / 150) * 60);

    await execute(
      `UPDATE voiceovers
       SET audio_url = $2,
           tts_provider = $3,
           voice_id = $4,
           speech_speed = $5,
           actual_duration_seconds = $6,
           audio_status = 'GENERATED',
           error_message = NULL,
           updated_at = NOW()
       WHERE id = $1`,
      [
        params.voiceoverId,
        saved.publicUrl,
        provider,
        params.voice || 'alloy',
        params.speed || 1.0,
        estDuration,
      ]
    );

    await execute(
      `INSERT INTO usage_records (user_id, project_id, provider, operation, units, unit_type, estimated_cost_usd)
       VALUES ($1, $2, $3, 'TTS_VOICEOVER', $4, 'characters', $5)`,
      [
        params.userId,
        params.projectId,
        provider,
        params.text.length,
        (params.text.length / 1000) * 0.015,
      ]
    );

    await createNotification({
      userId: params.userId,
      projectId: params.projectId,
      eventType: 'VOICEOVER_GENERATED',
      title: 'AI Voiceover generated',
      message: `Narration audio generated using ${provider}.`,
      actionUrl: `/voiceover?projectId=${params.projectId}`,
    });

    return {
      audioUrl: saved.publicUrl,
      provider,
      estimatedBytes: audioBuffer.length,
    };
  } catch (err) {
    const msg = (err as Error).message;
    await execute(
      `UPDATE voiceovers SET audio_status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
      [params.voiceoverId, msg]
    );
    throw err;
  }
}
