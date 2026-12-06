import { execute } from '@/lib/db';
import { getResolvedIntegration } from '@/lib/integrations/credentials';

export type AIProviderType = 'ANTHROPIC' | 'OPENAI';

export interface AICompletionRequest {
  userId: string;
  projectId?: string;
  operation: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens?: number;
  temperature?: number;
  preferredProvider?: AIProviderType;
}

export interface AICompletionResponse {
  text: string;
  provider: AIProviderType;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callAnthropic(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
}): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  let lastError = 'Anthropic request failed';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: params.maxTokens,
        temperature: params.temperature,
        system: params.systemPrompt,
        messages: [{ role: 'user', content: params.userPrompt }],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = Array.isArray(data.content)
        ? data.content.map((c: { text?: string }) => c.text || '').join('')
        : '';
      return {
        text,
        inputTokens: Number(data.usage?.input_tokens || 0),
        outputTokens: Number(data.usage?.output_tokens || 0),
      };
    }

    lastError = `Anthropic HTTP ${res.status}: ${await res.text()}`;
    if (res.status >= 400 && res.status < 500 && res.status !== 429) {
      break;
    }
    if (attempt < 3) await sleep(attempt * 1500);
  }
  throw new Error(lastError);
}

async function callOpenAI(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  temperature: number;
}): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  let lastError = 'OpenAI request failed';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${params.apiKey}`,
      },
      body: JSON.stringify({
        model: params.model,
        max_tokens: params.maxTokens,
        temperature: params.temperature,
        messages: [
          { role: 'system', content: params.systemPrompt },
          { role: 'user', content: params.userPrompt },
        ],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content || '';
      return {
        text,
        inputTokens: Number(data.usage?.prompt_tokens || 0),
        outputTokens: Number(data.usage?.completion_tokens || 0),
      };
    }

    lastError = `OpenAI HTTP ${res.status}: ${await res.text()}`;
    if (res.status >= 400 && res.status < 500 && res.status !== 429) {
      break;
    }
    if (attempt < 3) await sleep(attempt * 1500);
  }
  throw new Error(lastError);
}

export async function generateAICompletion(
  req: AICompletionRequest
): Promise<AICompletionResponse> {
  const anthropic = await getResolvedIntegration(req.userId, 'ANTHROPIC');
  const openai = await getResolvedIntegration(req.userId, 'OPENAI');

  const prefer = req.preferredProvider || 'ANTHROPIC';
  const order: AIProviderType[] =
    prefer === 'OPENAI' ? ['OPENAI', 'ANTHROPIC'] : ['ANTHROPIC', 'OPENAI'];

  let chosen: AIProviderType | null = null;
  for (const p of order) {
    if (p === 'ANTHROPIC' && anthropic.status === 'CONNECTED' && anthropic.secrets.api_key) {
      chosen = 'ANTHROPIC';
      break;
    }
    if (p === 'OPENAI' && openai.status === 'CONNECTED' && openai.secrets.api_key) {
      chosen = 'OPENAI';
      break;
    }
  }

  if (!chosen) {
    throw new Error(
      'AI_PROVIDER_NOT_CONNECTED: Neither Anthropic Claude nor OpenAI is connected. Configure an AI provider key in Integrations before running AI generation.'
    );
  }

  const maxTokens = req.maxTokens ?? 6000;
  const temperature = req.temperature ?? 0.4;

  let result: { text: string; inputTokens: number; outputTokens: number };
  let model: string;

  if (chosen === 'ANTHROPIC') {
    model = anthropic.config.model || 'claude-sonnet-4-5';
    try {
      result = await callAnthropic({
        apiKey: anthropic.secrets.api_key,
        model,
        systemPrompt: req.systemPrompt,
        userPrompt: req.userPrompt,
        maxTokens,
        temperature,
      });
    } catch (err) {
      if (openai.status === 'CONNECTED' && openai.secrets.api_key) {
        chosen = 'OPENAI';
        model = openai.config.model || 'gpt-4o';
        result = await callOpenAI({
          apiKey: openai.secrets.api_key,
          model,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          maxTokens,
          temperature,
        });
      } else {
        throw err;
      }
    }
  } else {
    model = openai.config.model || 'gpt-4o';
    try {
      result = await callOpenAI({
        apiKey: openai.secrets.api_key,
        model,
        systemPrompt: req.systemPrompt,
        userPrompt: req.userPrompt,
        maxTokens,
        temperature,
      });
    } catch (err) {
      if (anthropic.status === 'CONNECTED' && anthropic.secrets.api_key) {
        chosen = 'ANTHROPIC';
        model = anthropic.config.model || 'claude-sonnet-4-5';
        result = await callAnthropic({
          apiKey: anthropic.secrets.api_key,
          model,
          systemPrompt: req.systemPrompt,
          userPrompt: req.userPrompt,
          maxTokens,
          temperature,
        });
      } else {
        throw err;
      }
    }
  }

  // Track real AI token usage
  const estCost = (result.inputTokens * 0.000003) + (result.outputTokens * 0.000015);
  await execute(
    `INSERT INTO usage_records (user_id, project_id, provider, operation, tokens_input, tokens_output, units, unit_type, estimated_cost_usd, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'tokens', $8, $9::jsonb)`,
    [
      req.userId,
      req.projectId || null,
      chosen,
      req.operation,
      result.inputTokens,
      result.outputTokens,
      result.inputTokens + result.outputTokens,
      estCost,
      JSON.stringify({ model }),
    ]
  );

  return {
    text: result.text,
    provider: chosen,
    model,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
  };
}
