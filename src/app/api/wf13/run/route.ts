import { NextRequest, NextResponse } from 'next/server';
import { withAuth, badRequest } from '@/lib/api/http';
import { runWF13Pipeline } from '@/lib/wf13/engine';
import { triggerN8nWorkflow } from '@/lib/n8n/adapter';
import { checkRateLimit } from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const rl = checkRateLimit(`wf13-run:${user.id}`, 10, 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Rate limit exceeded for workflow execution. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = (await req.json()) as Record<string, unknown>;
    if (!body.channel_id) {
      return badRequest('channel_id is required');
    }

    if (body.engine === 'N8N') {
      const dispatch = await triggerN8nWorkflow({
        userId: user.id,
        payload: { ...body, source_trigger: 'web_ui' },
      });
      if (!dispatch.dispatched) {
        return NextResponse.json(
          { error: dispatch.message, status: dispatch.status },
          { status: dispatch.status === 'NOT_CONNECTED' ? 400 : 502 }
        );
      }
      return NextResponse.json(dispatch);
    }

    const result = await runWF13Pipeline({
      userId: user.id,
      rawRequest: { ...body, source_trigger: 'web_ui' },
      preferredAiProvider:
        user.preferred_ai_provider === 'OPENAI' ? 'OPENAI' : 'ANTHROPIC',
    });

    return NextResponse.json(result, { status: result.success ? 200 : 422 });
  });
}
