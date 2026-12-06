import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { getResolvedIntegration, type ProviderKey } from '@/lib/integrations/credentials';
import { detectFfmpegBinary } from '@/lib/rendering/ffmpeg-service';

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as { provider_key?: ProviderKey };
    if (!body.provider_key) return badRequest('provider_key is required');

    const conn = await getResolvedIntegration(user.id, body.provider_key);
    let ok = false;
    let message = 'Not connected';

    try {
      switch (body.provider_key) {
        case 'ANTHROPIC': {
          if (!conn.secrets.api_key) throw new Error('Anthropic API key missing');
          const res = await fetch('https://api.anthropic.com/v1/models', {
            headers: {
              'x-api-key': conn.secrets.api_key,
              'anthropic-version': '2023-06-01',
            },
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
          ok = true;
          message = 'Anthropic Claude API verified.';
          break;
        }
        case 'OPENAI': {
          if (!conn.secrets.api_key) throw new Error('OpenAI API key missing');
          const res = await fetch('https://api.openai.com/v1/models', {
            headers: { Authorization: `Bearer ${conn.secrets.api_key}` },
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          ok = true;
          message = 'OpenAI API verified.';
          break;
        }
        case 'BRAVE_SEARCH': {
          if (!conn.secrets.api_key) throw new Error('Brave Search API key missing');
          const res = await fetch(
            'https://api.search.brave.com/res/v1/web/search?q=youtube+creator&count=1',
            { headers: { 'X-Subscription-Token': conn.secrets.api_key } }
          );
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          ok = true;
          message = 'Brave Search API verified.';
          break;
        }
        case 'FFMPEG': {
          const ff = await detectFfmpegBinary(user.id);
          if (!ff.available) throw new Error(ff.error || 'FFmpeg not found');
          ok = true;
          message = ff.version || 'FFmpeg available';
          break;
        }
        case 'SMTP_EMAIL': {
          if (!conn.config.host || !conn.config.user || !conn.secrets.pass) {
            throw new Error('SMTP host, user, and password are required');
          }
          const t = nodemailer.createTransport({
            host: conn.config.host,
            port: Number(conn.config.port || 587),
            secure: Number(conn.config.port || 587) === 465,
            auth: { user: conn.config.user, pass: conn.secrets.pass },
          });
          await t.verify();
          ok = true;
          message = 'SMTP connection verified.';
          break;
        }
        case 'N8N': {
          if (!conn.config.webhook_url && !conn.config.base_url) {
            throw new Error('n8n URL is missing');
          }
          const target = conn.config.base_url
            ? `${conn.config.base_url.replace(/\/$/, '')}/healthz`
            : conn.config.webhook_url;
          const res = await fetch(target);
          ok = res.status < 500;
          message = `n8n reachable (HTTP ${res.status}).`;
          break;
        }
        default: {
          if (conn.status === 'CONNECTED') {
            ok = true;
            message = `${conn.display_name} credentials present.`;
          } else {
            throw new Error(`${conn.display_name} is not configured.`);
          }
        }
      }

      await execute(
        `UPDATE api_connections SET status = 'CONNECTED', last_tested_at = NOW(), last_error = NULL WHERE user_id = $1 AND provider_key = $2`,
        [user.id, body.provider_key]
      );
      return NextResponse.json({ ok, status: 'CONNECTED', message });
    } catch (err) {
      const errMsg = (err as Error).message;
      await execute(
        `UPDATE api_connections SET status = 'ERROR', last_tested_at = NOW(), last_error = $3 WHERE user_id = $1 AND provider_key = $2`,
        [user.id, body.provider_key, errMsg]
      );
      return NextResponse.json({ ok: false, status: 'ERROR', message: errMsg }, { status: 400 });
    }
  });
}
