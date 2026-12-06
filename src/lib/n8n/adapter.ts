import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { isValidHttpsExternalUrl } from '@/lib/security/sanitize';

export interface N8nDispatchResult {
  dispatched: boolean;
  status: 'DISPATCHED' | 'NOT_CONNECTED' | 'FAILED';
  executionId?: string;
  message: string;
  responsePayload?: unknown;
}

export async function triggerN8nWorkflow(params: {
  userId: string;
  webhookUrlOverride?: string;
  payload: Record<string, unknown>;
}): Promise<N8nDispatchResult> {
  const n8n = await getResolvedIntegration(params.userId, 'N8N');
  const webhookUrl = params.webhookUrlOverride || n8n.config.webhook_url;

  if (!webhookUrl) {
    return {
      dispatched: false,
      status: 'NOT_CONNECTED',
      message:
        'n8n webhook URL is not configured. Configure n8n in Integrations or run with the built-in WF-13 Native Engine.',
    };
  }

  if (
    !webhookUrl.startsWith('https://') &&
    !webhookUrl.startsWith('http://localhost') &&
    !webhookUrl.startsWith('http://127.0.0.1')
  ) {
    return {
      dispatched: false,
      status: 'FAILED',
      message: 'n8n webhook URL must use HTTPS (or localhost for local n8n development).',
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const authHeader = n8n.config.auth_header || 'X-WF13-Auth';
  if (n8n.secrets.auth_secret) {
    headers[authHeader] = n8n.secrets.auth_secret;
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(params.payload),
    });

    const text = await res.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // plain text response
    }

    if (!res.ok) {
      return {
        dispatched: false,
        status: 'FAILED',
        message: `n8n webhook returned HTTP ${res.status}: ${text.slice(0, 300)}`,
        responsePayload: parsed,
      };
    }

    const execId =
      typeof parsed === 'object' && parsed !== null
        ? String(
            (parsed as Record<string, unknown>).executionId ||
              (parsed as Record<string, unknown>).execution_id ||
              ''
          )
        : '';

    return {
      dispatched: true,
      status: 'DISPATCHED',
      executionId: execId || undefined,
      message: 'Workflow dispatched to n8n webhook.',
      responsePayload: parsed,
    };
  } catch (err) {
    return {
      dispatched: false,
      status: 'FAILED',
      message: `Failed to reach n8n webhook: ${(err as Error).message}`,
    };
  }
}

export async function fetchN8nExecutionStatus(params: {
  userId: string;
  executionId: string;
}): Promise<{ available: boolean; data?: unknown; error?: string }> {
  const n8n = await getResolvedIntegration(params.userId, 'N8N');
  if (!n8n.config.base_url || !n8n.secrets.api_key) {
    return {
      available: false,
      error: 'n8n Base URL and REST API Key are required to poll remote executions.',
    };
  }
  if (!isValidHttpsExternalUrl(n8n.config.base_url) && !n8n.config.base_url.startsWith('http://localhost')) {
    return { available: false, error: 'Invalid n8n Base URL.' };
  }

  try {
    const base = n8n.config.base_url.replace(/\/$/, '');
    const res = await fetch(`${base}/api/v1/executions/${encodeURIComponent(params.executionId)}`, {
      headers: {
        'X-N8N-API-KEY': n8n.secrets.api_key,
      },
    });
    if (!res.ok) {
      return { available: false, error: `n8n API returned HTTP ${res.status}` };
    }
    return { available: true, data: await res.json() };
  } catch (err) {
    return { available: false, error: (err as Error).message };
  }
}
