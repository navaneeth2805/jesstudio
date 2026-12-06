import fs from 'fs';
import path from 'path';
import { execute, queryOne } from '@/lib/db';
import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { decryptSecret, encryptSecret } from '@/lib/security/crypto';
import { createNotification } from '@/lib/notifications/email';

const YOUTUBE_SCOPES = [
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/youtube.force-ssl',
  'https://www.googleapis.com/auth/yt-analytics.readonly',
].join(' ');

export async function buildGoogleOAuthUrl(params: {
  userId: string;
  state: string;
}): Promise<{ url: string }> {
  const google = await getResolvedIntegration(params.userId, 'GOOGLE_OAUTH');
  if (!google.config.client_id || !google.secrets.client_secret) {
    throw new Error(
      'GOOGLE_OAUTH_NOT_CONNECTED: Configure Google Client ID and Client Secret in Integrations first.'
    );
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const redirectUri =
    google.config.redirect_uri || `${appUrl}/api/youtube/oauth/callback`;

  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', google.config.client_id);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', YOUTUBE_SCOPES);
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', params.state);

  return { url: url.toString() };
}

export async function exchangeOAuthCode(params: {
  userId: string;
  code: string;
}): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  scope?: string;
}> {
  const google = await getResolvedIntegration(params.userId, 'GOOGLE_OAUTH');
  if (!google.config.client_id || !google.secrets.client_secret) {
    throw new Error('GOOGLE_OAUTH_NOT_CONNECTED');
  }
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  const redirectUri =
    google.config.redirect_uri || `${appUrl}/api/youtube/oauth/callback`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: params.code,
      client_id: google.config.client_id,
      client_secret: google.secrets.client_secret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!res.ok) {
    throw new Error(`Google OAuth token exchange failed: ${await res.text()}`);
  }
  return res.json();
}

export async function getValidChannelAccessToken(
  userId: string,
  channelId: string
): Promise<string> {
  const row = await queryOne<{
    oauth_connected: boolean;
    oauth_access_token_enc: string | null;
    oauth_refresh_token_enc: string | null;
    oauth_token_expires_at: string | null;
  }>(
    `SELECT oauth_connected, oauth_access_token_enc, oauth_refresh_token_enc, oauth_token_expires_at
     FROM youtube_channels WHERE id = $1 AND user_id = $2`,
    [channelId, userId]
  );

  if (!row || !row.oauth_connected) {
    throw new Error('YOUTUBE_NOT_CONNECTED: Channel is not connected via Google OAuth 2.0.');
  }

  const accessToken = decryptSecret(row.oauth_access_token_enc);
  const expiresAt = row.oauth_token_expires_at ? new Date(row.oauth_token_expires_at).getTime() : 0;

  if (accessToken && expiresAt > Date.now() + 60_000) {
    return accessToken;
  }

  const refreshToken = decryptSecret(row.oauth_refresh_token_enc);
  if (!refreshToken) {
    if (accessToken) return accessToken;
    throw new Error('YOUTUBE_REFRESH_TOKEN_MISSING: Reconnect the channel via Google OAuth.');
  }

  const google = await getResolvedIntegration(userId, 'GOOGLE_OAUTH');
  if (!google.config.client_id || !google.secrets.client_secret) {
    throw new Error('GOOGLE_OAUTH_NOT_CONNECTED');
  }

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: google.config.client_id,
      client_secret: google.secrets.client_secret,
      grant_type: 'refresh_token',
    }),
  });

  if (!res.ok) {
    throw new Error(`Failed to refresh YouTube OAuth token: ${await res.text()}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  const newExpires = new Date(Date.now() + Number(data.expires_in || 3600) * 1000);

  await execute(
    `UPDATE youtube_channels
     SET oauth_access_token_enc = $2, oauth_token_expires_at = $3, updated_at = NOW()
     WHERE id = $1`,
    [channelId, encryptSecret(data.access_token), newExpires.toISOString()]
  );

  return data.access_token;
}

export async function fetchMyYoutubeChannelInfo(accessToken: string): Promise<{
  id: string;
  title: string;
  customUrl?: string;
} | null> {
  const res = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true',
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as {
    items?: Array<{ id: string; snippet?: { title?: string; customUrl?: string } }>;
  };
  const ch = data.items?.[0];
  if (!ch) return null;
  return {
    id: ch.id,
    title: ch.snippet?.title || '',
    customUrl: ch.snippet?.customUrl,
  };
}

export async function testYoutubeChannelConnection(
  userId: string,
  channelId: string
): Promise<{ ok: boolean; status: string; message: string }> {
  try {
    const token = await getValidChannelAccessToken(userId, channelId);
    const info = await fetchMyYoutubeChannelInfo(token);
    if (!info) {
      await execute(
        `UPDATE youtube_channels SET last_tested_at = NOW(), last_test_status = 'ERROR', last_test_message = 'No YouTube channel returned for OAuth token' WHERE id = $1`,
        [channelId]
      );
      return {
        ok: false,
        status: 'ERROR',
        message: 'OAuth token valid, but no YouTube channel was returned.',
      };
    }

    await execute(
      `UPDATE youtube_channels SET last_tested_at = NOW(), last_test_status = 'CONNECTED', last_test_message = $2, youtube_channel_id = COALESCE(NULLIF(youtube_channel_id, ''), $3) WHERE id = $1`,
      [channelId, `Verified channel: ${info.title} (${info.id})`, info.id]
    );
    return {
      ok: true,
      status: 'CONNECTED',
      message: `Connected and verified: ${info.title} (${info.id})`,
    };
  } catch (err) {
    const msg = (err as Error).message;
    await execute(
      `UPDATE youtube_channels SET last_tested_at = NOW(), last_test_status = 'NOT_CONNECTED', last_test_message = $2 WHERE id = $1`,
      [channelId, msg]
    );
    return { ok: false, status: 'NOT_CONNECTED', message: msg };
  }
}

export async function publishVideoToYouTube(params: {
  userId: string;
  publishingJobId: string;
}): Promise<{ youtubeVideoId: string; youtubeUrl: string; status: string }> {
  const job = await queryOne<{
    id: string;
    project_id: string;
    channel_id: string;
    explicit_approval_id: string | null;
    visibility: string;
    scheduled_publish_at: string | null;
    category_id: string;
    language: string;
    upload_subtitles: boolean;
  }>(
    `SELECT * FROM publishing_jobs WHERE id = $1 AND user_id = $2`,
    [params.publishingJobId, params.userId]
  );

  if (!job) throw new Error('PUBLISHING_JOB_NOT_FOUND');

  // Strict safeguard: verify explicit publishing approval exists and is APPROVED
  const approval = await queryOne<{ decision: string }>(
    `SELECT decision FROM approval_requests
     WHERE user_id = $1 AND project_id = $2 AND stage = 'PUBLISHING_APPROVAL' AND decision = 'APPROVED'
     ORDER BY decided_at DESC LIMIT 1`,
    [params.userId, job.project_id]
  );

  if (!approval) {
    throw new Error(
      'EXPLICIT_PUBLISHING_APPROVAL_REQUIRED: Final public or scheduled publishing requires explicit PUBLISHING_APPROVAL.'
    );
  }

  const project = await queryOne<{
    project_name: string;
    rendered_video_url: string | null;
    selected_thumbnail_url: string | null;
  }>(
    `SELECT project_name, rendered_video_url, selected_thumbnail_url FROM video_projects WHERE id = $1 AND user_id = $2`,
    [job.project_id, params.userId]
  );

  if (!project?.rendered_video_url) {
    throw new Error('NO_RENDERED_VIDEO: Attach or render a video file before uploading to YouTube.');
  }

  const meta = await queryOne<{
    recommended_title: string;
    description: string;
    primary_tags: string[];
    secondary_tags: string[];
    long_tail_tags: string[];
  }>(
    `SELECT recommended_title, description, primary_tags, secondary_tags, long_tail_tags
     FROM video_metadata WHERE project_id = $1 AND user_id = $2`,
    [job.project_id, params.userId]
  );

  const accessToken = await getValidChannelAccessToken(params.userId, job.channel_id);

  await execute(
    `UPDATE publishing_jobs SET status = 'UPLOADING', error_message = NULL, updated_at = NOW() WHERE id = $1`,
    [job.id]
  );
  await execute(
    `UPDATE video_projects SET production_status = 'PUBLISHING', updated_at = NOW() WHERE id = $1`,
    [job.project_id]
  );

  // Read video bytes (supports local /uploads/... or HTTPS URL)
  let videoBuffer: Buffer;
  if (project.rendered_video_url.startsWith('/uploads/')) {
    const p = path.join(process.cwd(), 'public', project.rendered_video_url);
    if (!fs.existsSync(p)) throw new Error('RENDERED_VIDEO_FILE_MISSING');
    videoBuffer = fs.readFileSync(p);
  } else {
    const vRes = await fetch(project.rendered_video_url);
    if (!vRes.ok) throw new Error(`Failed to fetch rendered video: HTTP ${vRes.status}`);
    videoBuffer = Buffer.from(await vRes.arrayBuffer());
  }

  const allTags = [
    ...(meta?.primary_tags || []),
    ...(meta?.secondary_tags || []),
    ...(meta?.long_tail_tags || []),
  ].slice(0, 30);

  const privacyStatus = job.scheduled_publish_at
    ? 'private'
    : job.visibility.toLowerCase();

  const snippetAndStatus = {
    snippet: {
      title: (meta?.recommended_title || project.project_name).slice(0, 100),
      description: (meta?.description || '').slice(0, 5000),
      tags: allTags,
      categoryId: job.category_id || '22',
      defaultLanguage: job.language || 'en',
    },
    status: {
      privacyStatus,
      ...(job.scheduled_publish_at ? { publishAt: new Date(job.scheduled_publish_at).toISOString() } : {}),
    },
  };

  // Step 1: Initiate YouTube Data API v3 resumable upload session
  const initRes = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(videoBuffer.length),
        'X-Upload-Content-Type': 'video/mp4',
      },
      body: JSON.stringify(snippetAndStatus),
    }
  );

  if (!initRes.ok) {
    const errText = await initRes.text();
    await execute(
      `UPDATE publishing_jobs SET status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
      [job.id, errText.slice(0, 900)]
    );
    throw new Error(`YouTube resumable upload initiation failed: ${errText}`);
  }

  const uploadUrl = initRes.headers.get('location');
  if (!uploadUrl) {
    throw new Error('YouTube API did not return a resumable upload Location header.');
  }

  const uploadRow = await queryOne<{ id: string }>(
    `INSERT INTO youtube_uploads (user_id, publishing_job_id, project_id, channel_id, upload_status, resumable_session_uri, total_bytes)
     VALUES ($1,$2,$3,$4,'UPLOADING',$5,$6) RETURNING id`,
    [params.userId, job.id, job.project_id, job.channel_id, uploadUrl, videoBuffer.length]
  );

  // Step 2: Upload video binary
  const putRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': 'video/mp4',
      'Content-Length': String(videoBuffer.length),
    },
    body: new Uint8Array(videoBuffer),
  });

  if (!putRes.ok) {
    const errText = await putRes.text();
    await execute(
      `UPDATE youtube_uploads SET upload_status = 'FAILED', response_payload = $2::jsonb, updated_at = NOW() WHERE id = $1`,
      [uploadRow!.id, JSON.stringify({ error: errText })]
    );
    await execute(
      `UPDATE publishing_jobs SET status = 'FAILED', error_message = $2, updated_at = NOW() WHERE id = $1`,
      [job.id, errText.slice(0, 900)]
    );
    throw new Error(`YouTube video binary upload failed: ${errText}`);
  }

  const ytVideo = (await putRes.json()) as { id: string };
  const youtubeVideoId = ytVideo.id;
  const youtubeUrl = `https://www.youtube.com/watch?v=${youtubeVideoId}`;

  // Step 3: Optional thumbnail upload
  let thumbnailUploaded = false;
  if (project.selected_thumbnail_url) {
    try {
      let thumbBuf: Buffer | null = null;
      if (project.selected_thumbnail_url.startsWith('/uploads/')) {
        const tp = path.join(process.cwd(), 'public', project.selected_thumbnail_url);
        if (fs.existsSync(tp)) thumbBuf = fs.readFileSync(tp);
      } else {
        const tRes = await fetch(project.selected_thumbnail_url);
        if (tRes.ok) thumbBuf = Buffer.from(await tRes.arrayBuffer());
      }
      if (thumbBuf) {
        const thUploadRes = await fetch(
          `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(
            youtubeVideoId
          )}`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'image/png',
            },
            body: new Uint8Array(thumbBuf),
          }
        );
        thumbnailUploaded = thUploadRes.ok;
      }
    } catch {
      thumbnailUploaded = false;
    }
  }

  const finalStatus = job.scheduled_publish_at ? 'SCHEDULED' : 'PUBLISHED';
  await execute(
    `UPDATE youtube_uploads
     SET youtube_video_id = $2, youtube_url = $3, upload_status = $4,
         bytes_uploaded = $5, thumbnail_uploaded = $6, published_at = NOW(),
         response_payload = $7::jsonb, updated_at = NOW()
     WHERE id = $1`,
    [
      uploadRow!.id,
      youtubeVideoId,
      youtubeUrl,
      finalStatus,
      videoBuffer.length,
      thumbnailUploaded,
      JSON.stringify(ytVideo),
    ]
  );

  await execute(
    `UPDATE publishing_jobs SET status = $2, updated_at = NOW() WHERE id = $1`,
    [job.id, finalStatus]
  );

  await execute(
    `UPDATE video_projects
     SET youtube_video_id = $2, youtube_url = $3, upload_status = $4,
         production_status = $4, updated_at = NOW()
     WHERE id = $1`,
    [job.project_id, youtubeVideoId, youtubeUrl, finalStatus]
  );

  await createNotification({
    userId: params.userId,
    projectId: job.project_id,
    eventType: finalStatus === 'PUBLISHED' ? 'PUBLISHING_SUCCEEDED' : 'PUBLISHING_SCHEDULED',
    title: `YouTube ${finalStatus.toLowerCase()}: ${meta?.recommended_title || project.project_name}`,
    message: `Video uploaded to YouTube (${youtubeUrl}).`,
    actionUrl: `/publishing`,
  });

  return { youtubeVideoId, youtubeUrl, status: finalStatus };
}

export async function fetchYouTubeChannelAnalytics(
  userId: string,
  channelId: string
): Promise<{
  connected: boolean;
  metrics?: {
    views: number;
    estimatedMinutesWatched: number;
    subscribersGained: number;
    averageViewDuration: number;
    rows: Array<{ date: string; views: number; watchMinutes: number; subscribersGained: number }>;
  };
  error?: string;
}> {
  try {
    const token = await getValidChannelAccessToken(userId, channelId);
    const endDate = new Date().toISOString().slice(0, 10);
    const startDate = new Date(Date.now() - 28 * 86400 * 1000).toISOString().slice(0, 10);

    const url = new URL('https://youtubeanalytics.googleapis.com/v2/reports');
    url.searchParams.set('ids', 'channel==MINE');
    url.searchParams.set('startDate', startDate);
    url.searchParams.set('endDate', endDate);
    url.searchParams.set(
      'metrics',
      'views,estimatedMinutesWatched,subscribersGained,averageViewDuration'
    );
    url.searchParams.set('dimensions', 'day');
    url.searchParams.set('sort', 'day');

    const res = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!res.ok) {
      return {
        connected: false,
        error: `YouTube Analytics API returned HTTP ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      rows?: Array<[string, number, number, number, number]>;
    };
    const rows = (data.rows || []).map((r) => ({
      date: r[0],
      views: Number(r[1] || 0),
      watchMinutes: Number(r[2] || 0),
      subscribersGained: Number(r[3] || 0),
      avgDuration: Number(r[4] || 0),
    }));

    const totals = rows.reduce(
      (acc, r) => ({
        views: acc.views + r.views,
        estimatedMinutesWatched: acc.estimatedMinutesWatched + r.watchMinutes,
        subscribersGained: acc.subscribersGained + r.subscribersGained,
        avgSum: acc.avgSum + r.avgDuration,
      }),
      { views: 0, estimatedMinutesWatched: 0, subscribersGained: 0, avgSum: 0 }
    );

    return {
      connected: true,
      metrics: {
        views: totals.views,
        estimatedMinutesWatched: totals.estimatedMinutesWatched,
        subscribersGained: totals.subscribersGained,
        averageViewDuration: rows.length ? Math.round(totals.avgSum / rows.length) : 0,
        rows: rows.map(({ date, views, watchMinutes, subscribersGained }) => ({
          date,
          views,
          watchMinutes,
          subscribersGained,
        })),
      },
    };
  } catch (err) {
    return {
      connected: false,
      error: (err as Error).message,
    };
  }
}
