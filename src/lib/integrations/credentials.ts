import { query, queryOne, execute } from '@/lib/db';
import { decryptSecret, encryptSecret, maskSecret } from '@/lib/security/crypto';

export type ProviderKey =
  | 'ANTHROPIC'
  | 'OPENAI'
  | 'BRAVE_SEARCH'
  | 'GOOGLE_OAUTH'
  | 'YOUTUBE_DATA'
  | 'N8N'
  | 'IMAGE_GEN'
  | 'VIDEO_GEN'
  | 'TTS'
  | 'RENDER_SERVICE'
  | 'FFMPEG'
  | 'SUPABASE_STORAGE'
  | 'SMTP_EMAIL'
  | 'STRIPE'
  | 'RAZORPAY';

export interface IntegrationDefinition {
  provider_key: ProviderKey;
  category: 'AI' | 'RESEARCH' | 'YOUTUBE' | 'AUTOMATION' | 'MEDIA' | 'STORAGE' | 'NOTIFICATIONS' | 'BILLING';
  display_name: string;
  description: string;
  env_vars: string[];
  setup_instructions: string;
  fields: Array<{
    key: string;
    label: string;
    type: 'text' | 'password' | 'select' | 'url';
    placeholder?: string;
    options?: string[];
    secret?: boolean;
  }>;
}

export const INTEGRATION_CATALOG: IntegrationDefinition[] = [
  {
    provider_key: 'ANTHROPIC',
    category: 'AI',
    display_name: 'Anthropic Claude',
    description: 'Primary LLM used by WF-13 for strategy scoring, scripts, storyboards, metadata, and Shorts.',
    env_vars: ['ANTHROPIC_API_KEY'],
    setup_instructions: 'Create an API key at console.anthropic.com and enter it here or set ANTHROPIC_API_KEY.',
    fields: [
      { key: 'api_key', label: 'Anthropic API Key', type: 'password', placeholder: 'sk-ant-...', secret: true },
      { key: 'model', label: 'Model ID', type: 'text', placeholder: 'claude-sonnet-4-5' },
    ],
  },
  {
    provider_key: 'OPENAI',
    category: 'AI',
    display_name: 'OpenAI',
    description: 'Alternative AI provider for GPT text generation, DALL-E images, and OpenAI TTS.',
    env_vars: ['OPENAI_API_KEY'],
    setup_instructions: 'Generate a secret key at platform.openai.com/api-keys or set OPENAI_API_KEY.',
    fields: [
      { key: 'api_key', label: 'OpenAI API Key', type: 'password', placeholder: 'sk-...', secret: true },
      { key: 'model', label: 'Model ID', type: 'text', placeholder: 'gpt-4o' },
    ],
  },
  {
    provider_key: 'BRAVE_SEARCH',
    category: 'RESEARCH',
    display_name: 'Brave Search API',
    description: 'Powers WF-13 multi-query topic research, competitor video discovery, and FAQ extraction.',
    env_vars: ['BRAVE_SEARCH_API_KEY'],
    setup_instructions: 'Obtain a Brave Search API subscription token at api.search.brave.com.',
    fields: [
      { key: 'api_key', label: 'Brave Subscription Token', type: 'password', placeholder: 'BSA...', secret: true },
    ],
  },
  {
    provider_key: 'GOOGLE_OAUTH',
    category: 'YOUTUBE',
    display_name: 'Google OAuth 2.0 & YouTube Data API',
    description: 'Authorizes YouTube channel connection, video uploads, thumbnails, captions, and Analytics.',
    env_vars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'YOUTUBE_API_KEY'],
    setup_instructions: 'Enable YouTube Data API v3 & YouTube Analytics API in Google Cloud Console and add the OAuth callback URL.',
    fields: [
      { key: 'client_id', label: 'Google Client ID', type: 'text', placeholder: 'xxxx.apps.googleusercontent.com' },
      { key: 'client_secret', label: 'Google Client Secret', type: 'password', placeholder: 'GOCSPX-...', secret: true },
      { key: 'youtube_api_key', label: 'YouTube API Key (Public Data)', type: 'password', placeholder: 'AIza...', secret: true },
      { key: 'redirect_uri', label: 'OAuth Redirect URI', type: 'url', placeholder: 'http://localhost:3000/api/youtube/oauth/callback' },
    ],
  },
  {
    provider_key: 'N8N',
    category: 'AUTOMATION',
    display_name: 'n8n Workflow Engine',
    description: 'Connect external n8n instance to trigger WF-13 webhooks and monitor remote executions.',
    env_vars: ['N8N_BASE_URL', 'N8N_WEBHOOK_URL', 'N8N_WEBHOOK_AUTH_SECRET'],
    setup_instructions: 'Import workflows/wf13-ai-youtube-video-automation.json into n8n and configure webhook URL + header auth.',
    fields: [
      { key: 'base_url', label: 'n8n Base URL', type: 'url', placeholder: 'https://your-n8n.example.com' },
      { key: 'webhook_url', label: 'WF-13 Webhook URL', type: 'url', placeholder: 'https://your-n8n.example.com/webhook/wf13-video-request' },
      { key: 'auth_header', label: 'Auth Header Name', type: 'text', placeholder: 'X-WF13-Auth' },
      { key: 'auth_secret', label: 'Auth Header Secret', type: 'password', placeholder: 'shared-secret', secret: true },
      { key: 'api_key', label: 'n8n REST API Key', type: 'password', placeholder: 'n8n_api_...', secret: true },
    ],
  },
  {
    provider_key: 'IMAGE_GEN',
    category: 'MEDIA',
    display_name: 'Image Generation Provider',
    description: 'Generates scene visuals and 1280x720 YouTube thumbnails from storyboard/thumbnail prompts.',
    env_vars: ['IMAGE_PROVIDER', 'IMAGE_PROVIDER_API_KEY'],
    setup_instructions: 'Select OpenAI (gpt-image-1 / dall-e-3) or provide a custom HTTPS image generation endpoint.',
    fields: [
      { key: 'provider', label: 'Provider', type: 'select', options: ['OPENAI', 'CUSTOM_HTTP'] },
      { key: 'endpoint_url', label: 'Custom Endpoint URL (if Custom HTTP)', type: 'url', placeholder: 'https://api.example.com/generate-image' },
      { key: 'api_key', label: 'Provider API Key', type: 'password', placeholder: 'sk-...', secret: true },
    ],
  },
  {
    provider_key: 'VIDEO_GEN',
    category: 'MEDIA',
    display_name: 'AI Video Clip Provider',
    description: 'Generates AI B-roll video clips for storyboard scenes marked AI_VIDEO.',
    env_vars: ['VIDEO_PROVIDER', 'VIDEO_PROVIDER_API_KEY'],
    setup_instructions: 'Configure an HTTPS video generation webhook/API endpoint (e.g. Runway, Luma, or custom worker).',
    fields: [
      { key: 'provider', label: 'Provider', type: 'select', options: ['CUSTOM_HTTP', 'RUNWAY_COMPATIBLE'] },
      { key: 'endpoint_url', label: 'API Endpoint URL', type: 'url', placeholder: 'https://api.example.com/generate-video' },
      { key: 'api_key', label: 'Provider API Key', type: 'password', placeholder: 'key_...', secret: true },
    ],
  },
  {
    provider_key: 'TTS',
    category: 'MEDIA',
    display_name: 'Text-to-Speech (Voiceover)',
    description: 'Generates natural voiceover narration synchronized with storyboard scene timings.',
    env_vars: ['TTS_PROVIDER', 'TTS_PROVIDER_API_KEY'],
    setup_instructions: 'Choose OpenAI TTS, ElevenLabs, or a custom HTTPS TTS endpoint.',
    fields: [
      { key: 'provider', label: 'Provider', type: 'select', options: ['OPENAI', 'ELEVENLABS', 'CUSTOM_HTTP'] },
      { key: 'endpoint_url', label: 'Custom Endpoint (optional)', type: 'url', placeholder: 'https://api.example.com/tts' },
      { key: 'api_key', label: 'TTS API Key', type: 'password', placeholder: 'sk-... / xi-...', secret: true },
    ],
  },
  {
    provider_key: 'RENDER_SERVICE',
    category: 'MEDIA',
    display_name: 'Cloud Video Rendering Service',
    description: 'Remote HTTPS video assembly service matching WF-13 Production Gate contract.',
    env_vars: ['RENDER_SERVICE_URL', 'RENDER_SERVICE_API_KEY'],
    setup_instructions: 'Provide a public HTTPS render service endpoint (localhost/private hosts are blocked by WF-13 security rules).',
    fields: [
      { key: 'endpoint_url', label: 'HTTPS Render Endpoint', type: 'url', placeholder: 'https://render.example.com/jobs' },
      { key: 'api_key', label: 'Render Service API Key', type: 'password', placeholder: 'rnd_...', secret: true },
    ],
  },
  {
    provider_key: 'FFMPEG',
    category: 'MEDIA',
    display_name: 'FFmpeg Local Processing',
    description: 'Local FFmpeg binary for scene merging, audio mixing, subtitle burn-in, and MP4 encoding.',
    env_vars: ['FFMPEG_PATH'],
    setup_instructions: 'Install FFmpeg on the host system or specify the full path to ffmpeg executable in FFMPEG_PATH.',
    fields: [
      { key: 'ffmpeg_path', label: 'FFmpeg Binary Path', type: 'text', placeholder: 'ffmpeg (or C:\\ffmpeg\\bin\\ffmpeg.exe)' },
    ],
  },
  {
    provider_key: 'SUPABASE_STORAGE',
    category: 'STORAGE',
    display_name: 'Supabase Storage',
    description: 'Cloud object storage for rendered MP4 videos, voiceovers, thumbnails, and uploaded assets.',
    env_vars: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    setup_instructions: 'Provide your Supabase project URL, bucket name, and service role key.',
    fields: [
      { key: 'supabase_url', label: 'Supabase URL', type: 'url', placeholder: 'https://xyz.supabase.co' },
      { key: 'bucket', label: 'Storage Bucket', type: 'text', placeholder: 'wf13-media' },
      { key: 'service_role_key', label: 'Service Role Key', type: 'password', placeholder: 'eyJ...', secret: true },
    ],
  },
  {
    provider_key: 'SMTP_EMAIL',
    category: 'NOTIFICATIONS',
    display_name: 'Gmail / SMTP Email',
    description: 'Sends WF-13 idea discovery and approval gate notifications with secure expiring tokens.',
    env_vars: ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'],
    setup_instructions: 'Configure Gmail App Password or SMTP server credentials for approval notification emails.',
    fields: [
      { key: 'host', label: 'SMTP Host', type: 'text', placeholder: 'smtp.gmail.com' },
      { key: 'port', label: 'SMTP Port', type: 'text', placeholder: '587' },
      { key: 'user', label: 'SMTP Username', type: 'text', placeholder: 'you@gmail.com' },
      { key: 'pass', label: 'SMTP Password / App Password', type: 'password', placeholder: 'app-password', secret: true },
      { key: 'from', label: 'From Address', type: 'text', placeholder: 'JesStudio WF-13 <no-reply@example.com>' },
    ],
  },
  {
    provider_key: 'STRIPE',
    category: 'BILLING',
    display_name: 'Stripe Billing',
    description: 'Optional SaaS subscription billing integration (disabled until configured).',
    env_vars: ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'],
    setup_instructions: 'Add Stripe keys to enable Starter, Pro, and Business plan checkout.',
    fields: [
      { key: 'secret_key', label: 'Stripe Secret Key', type: 'password', placeholder: 'sk_live_...', secret: true },
      { key: 'webhook_secret', label: 'Stripe Webhook Secret', type: 'password', placeholder: 'whsec_...', secret: true },
    ],
  },
];

export interface ResolvedIntegration {
  provider_key: ProviderKey;
  category: string;
  display_name: string;
  description: string;
  status: 'CONNECTED' | 'NOT_CONNECTED' | 'ERROR';
  source: 'USER_CONFIG' | 'ENV' | 'NONE';
  config: Record<string, string>;
  secrets: Record<string, string>;
  masked_secrets: Record<string, string>;
  last_tested_at: string | null;
  last_error: string | null;
  setup_instructions: string;
  fields: IntegrationDefinition['fields'];
}

function getEnvFallback(providerKey: ProviderKey): {
  config: Record<string, string>;
  secrets: Record<string, string>;
} {
  switch (providerKey) {
    case 'ANTHROPIC':
      return {
        config: { model: process.env.ANTHROPIC_DEFAULT_MODEL || 'claude-sonnet-4-5' },
        secrets: process.env.ANTHROPIC_API_KEY ? { api_key: process.env.ANTHROPIC_API_KEY } : {},
      };
    case 'OPENAI':
      return {
        config: { model: process.env.OPENAI_DEFAULT_MODEL || 'gpt-4o' },
        secrets: process.env.OPENAI_API_KEY ? { api_key: process.env.OPENAI_API_KEY } : {},
      };
    case 'BRAVE_SEARCH':
      return {
        config: {},
        secrets: process.env.BRAVE_SEARCH_API_KEY ? { api_key: process.env.BRAVE_SEARCH_API_KEY } : {},
      };
    case 'GOOGLE_OAUTH':
      return {
        config: {
          client_id: process.env.GOOGLE_CLIENT_ID || '',
          redirect_uri: process.env.GOOGLE_REDIRECT_URI || '',
        },
        secrets: {
          ...(process.env.GOOGLE_CLIENT_SECRET ? { client_secret: process.env.GOOGLE_CLIENT_SECRET } : {}),
          ...(process.env.YOUTUBE_API_KEY ? { youtube_api_key: process.env.YOUTUBE_API_KEY } : {}),
        },
      };
    case 'N8N':
      return {
        config: {
          base_url: process.env.N8N_BASE_URL || '',
          webhook_url: process.env.N8N_WEBHOOK_URL || '',
          auth_header: process.env.N8N_WEBHOOK_AUTH_HEADER || 'X-WF13-Auth',
        },
        secrets: {
          ...(process.env.N8N_WEBHOOK_AUTH_SECRET ? { auth_secret: process.env.N8N_WEBHOOK_AUTH_SECRET } : {}),
          ...(process.env.N8N_API_KEY ? { api_key: process.env.N8N_API_KEY } : {}),
        },
      };
    case 'IMAGE_GEN':
      return {
        config: { provider: process.env.IMAGE_PROVIDER || 'OPENAI' },
        secrets: process.env.IMAGE_PROVIDER_API_KEY
          ? { api_key: process.env.IMAGE_PROVIDER_API_KEY }
          : process.env.OPENAI_API_KEY
          ? { api_key: process.env.OPENAI_API_KEY }
          : {},
      };
    case 'VIDEO_GEN':
      return {
        config: { provider: process.env.VIDEO_PROVIDER || 'CUSTOM_HTTP' },
        secrets: process.env.VIDEO_PROVIDER_API_KEY ? { api_key: process.env.VIDEO_PROVIDER_API_KEY } : {},
      };
    case 'TTS':
      return {
        config: { provider: process.env.TTS_PROVIDER || 'OPENAI' },
        secrets: process.env.TTS_PROVIDER_API_KEY
          ? { api_key: process.env.TTS_PROVIDER_API_KEY }
          : process.env.OPENAI_API_KEY
          ? { api_key: process.env.OPENAI_API_KEY }
          : {},
      };
    case 'RENDER_SERVICE':
      return {
        config: { endpoint_url: process.env.RENDER_SERVICE_URL || '' },
        secrets: process.env.RENDER_SERVICE_API_KEY ? { api_key: process.env.RENDER_SERVICE_API_KEY } : {},
      };
    case 'FFMPEG':
      return {
        config: { ffmpeg_path: process.env.FFMPEG_PATH || '' },
        secrets: {},
      };
    case 'SUPABASE_STORAGE':
      return {
        config: {
          supabase_url: process.env.NEXT_PUBLIC_SUPABASE_URL || '',
          bucket: process.env.SUPABASE_STORAGE_BUCKET || 'wf13-media',
        },
        secrets: process.env.SUPABASE_SERVICE_ROLE_KEY
          ? { service_role_key: process.env.SUPABASE_SERVICE_ROLE_KEY }
          : {},
      };
    case 'SMTP_EMAIL':
      return {
        config: {
          host: process.env.SMTP_HOST || '',
          port: process.env.SMTP_PORT || '587',
          user: process.env.SMTP_USER || '',
          from: process.env.SMTP_FROM || '',
        },
        secrets: process.env.SMTP_PASS ? { pass: process.env.SMTP_PASS } : {},
      };
    case 'STRIPE':
      return {
        config: {},
        secrets: {
          ...(process.env.STRIPE_SECRET_KEY ? { secret_key: process.env.STRIPE_SECRET_KEY } : {}),
          ...(process.env.STRIPE_WEBHOOK_SECRET ? { webhook_secret: process.env.STRIPE_WEBHOOK_SECRET } : {}),
        },
      };
    default:
      return { config: {}, secrets: {} };
  }
}

function hasRequiredCredentials(
  providerKey: ProviderKey,
  config: Record<string, string>,
  secrets: Record<string, string>
): boolean {
  switch (providerKey) {
    case 'ANTHROPIC':
    case 'OPENAI':
    case 'BRAVE_SEARCH':
      return Boolean(secrets.api_key);
    case 'GOOGLE_OAUTH':
      return Boolean((config.client_id && secrets.client_secret) || secrets.youtube_api_key);
    case 'N8N':
      return Boolean(config.webhook_url || config.base_url);
    case 'IMAGE_GEN':
    case 'TTS':
      return Boolean(secrets.api_key);
    case 'VIDEO_GEN':
    case 'RENDER_SERVICE':
      return Boolean(config.endpoint_url);
    case 'FFMPEG':
      return Boolean(config.ffmpeg_path);
    case 'SUPABASE_STORAGE':
      return Boolean(config.supabase_url && secrets.service_role_key);
    case 'SMTP_EMAIL':
      return Boolean(config.host && config.user && secrets.pass);
    case 'STRIPE':
      return Boolean(secrets.secret_key);
    default:
      return false;
  }
}

export async function getResolvedIntegration(
  userId: string,
  providerKey: ProviderKey
): Promise<ResolvedIntegration> {
  const def = INTEGRATION_CATALOG.find((d) => d.provider_key === providerKey)!;
  const row = await queryOne<{
    status: string;
    config_json: Record<string, string>;
    secret_enc: string | null;
    last_tested_at: string | null;
    last_error: string | null;
  }>(
    `SELECT status, config_json, secret_enc, last_tested_at, last_error
     FROM api_connections WHERE user_id = $1 AND provider_key = $2`,
    [userId, providerKey]
  );

  const envFallback = getEnvFallback(providerKey);
  let userSecrets: Record<string, string> = {};
  if (row?.secret_enc) {
    try {
      userSecrets = JSON.parse(decryptSecret(row.secret_enc) || '{}');
    } catch {
      userSecrets = {};
    }
  }

  const userConfig = (row?.config_json || {}) as Record<string, string>;
  const hasUserCreds = hasRequiredCredentials(providerKey, userConfig, userSecrets);
  const hasEnvCreds = hasRequiredCredentials(providerKey, envFallback.config, envFallback.secrets);

  const mergedConfig = { ...envFallback.config, ...userConfig };
  const mergedSecrets = { ...envFallback.secrets, ...userSecrets };

  const masked: Record<string, string> = {};
  for (const [k, v] of Object.entries(mergedSecrets)) {
    if (v) masked[k] = maskSecret(v);
  }

  const connected = hasUserCreds || hasEnvCreds;
  const status: ResolvedIntegration['status'] =
    row?.status === 'ERROR'
      ? 'ERROR'
      : connected
      ? 'CONNECTED'
      : 'NOT_CONNECTED';

  return {
    provider_key: def.provider_key,
    category: def.category,
    display_name: def.display_name,
    description: def.description,
    status,
    source: hasUserCreds ? 'USER_CONFIG' : hasEnvCreds ? 'ENV' : 'NONE',
    config: mergedConfig,
    secrets: mergedSecrets,
    masked_secrets: masked,
    last_tested_at: row?.last_tested_at || null,
    last_error: row?.last_error || null,
    setup_instructions: def.setup_instructions,
    fields: def.fields,
  };
}

export async function listUserIntegrations(userId: string): Promise<ResolvedIntegration[]> {
  const results = await Promise.all(
    INTEGRATION_CATALOG.map((item) => getResolvedIntegration(userId, item.provider_key))
  );
  return results;
}

export async function saveUserIntegration(
  userId: string,
  providerKey: ProviderKey,
  config: Record<string, string>,
  secrets: Record<string, string>
): Promise<ResolvedIntegration> {
  const def = INTEGRATION_CATALOG.find((d) => d.provider_key === providerKey);
  if (!def) throw new Error(`Unknown provider: ${providerKey}`);

  const existing = await queryOne<{ secret_enc: string | null; config_json: Record<string, string> }>(
    `SELECT secret_enc, config_json FROM api_connections WHERE user_id = $1 AND provider_key = $2`,
    [userId, providerKey]
  );

  let mergedSecrets: Record<string, string> = {};
  if (existing?.secret_enc) {
    try {
      mergedSecrets = JSON.parse(decryptSecret(existing.secret_enc) || '{}');
    } catch {
      mergedSecrets = {};
    }
  }
  for (const [k, v] of Object.entries(secrets)) {
    if (v && !v.includes('••••')) {
      mergedSecrets[k] = v.trim();
    }
  }

  const mergedConfig = { ...(existing?.config_json || {}), ...config };
  const connected = hasRequiredCredentials(providerKey, mergedConfig, mergedSecrets);
  const encrypted = Object.keys(mergedSecrets).length
    ? encryptSecret(JSON.stringify(mergedSecrets))
    : null;

  await query(
    `INSERT INTO api_connections (user_id, provider_key, category, display_name, status, config_json, secret_enc, last_error, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NULL, NOW())
     ON CONFLICT (user_id, provider_key)
     DO UPDATE SET status = EXCLUDED.status,
                   config_json = EXCLUDED.config_json,
                   secret_enc = EXCLUDED.secret_enc,
                   last_error = NULL,
                   updated_at = NOW()`,
    [
      userId,
      providerKey,
      def.category,
      def.display_name,
      connected ? 'CONNECTED' : 'NOT_CONNECTED',
      JSON.stringify(mergedConfig),
      encrypted,
    ]
  );

  return getResolvedIntegration(userId, providerKey);
}

export async function disconnectUserIntegration(
  userId: string,
  providerKey: ProviderKey
): Promise<void> {
  await execute(
    `DELETE FROM api_connections WHERE user_id = $1 AND provider_key = $2`,
    [userId, providerKey]
  );
}
