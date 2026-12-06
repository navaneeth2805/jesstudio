import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { runWF13Pipeline } from '@/lib/wf13/engine';
import { triggerN8nWorkflow } from '@/lib/n8n/adapter';

export async function GET() {
  return withAuth(async (user) => {
    const [workflows, executions, queued, errorLogs] = await Promise.all([
      query(
        `SELECT w.*, c.channel_name
         FROM automation_workflows w
         LEFT JOIN youtube_channels c ON c.id = w.channel_id
         WHERE w.user_id = $1 ORDER BY w.created_at DESC`,
        [user.id]
      ),
      query(
        `SELECT e.*, p.project_name, p.package_code
         FROM automation_executions e
         LEFT JOIN video_projects p ON p.id = e.project_id
         WHERE e.user_id = $1 ORDER BY e.started_at DESC LIMIT 40`,
        [user.id]
      ),
      query(
        `SELECT q.*, r.topic, r.primary_keyword, r.request_code, r.content_type
         FROM queued_requests q
         JOIN video_requests r ON r.id = q.request_id
         WHERE q.user_id = $1 ORDER BY q.created_at DESC LIMIT 30`,
        [user.id]
      ),
      query(
        `SELECT * FROM error_logs WHERE user_id = $1 ORDER BY occurred_at DESC LIMIT 30`,
        [user.id]
      ),
    ]);

    return NextResponse.json({
      workflows: workflows.rows,
      executions: executions.rows,
      queued: queued.rows,
      errorLogs: errorLogs.rows,
    });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      action?: 'create' | 'toggle' | 'pause' | 'run_now' | 'retry' | 'enqueue' | 'delete';
      workflowId?: string;
      executionId?: string;
      channelId?: string;
      name?: string;
      description?: string;
      engine?: 'WF13_NATIVE' | 'N8N';
      n8nWebhookUrl?: string;
      scheduleFrequency?: 'MANUAL' | 'DAILY' | 'WEEKLY';
      defaultPayload?: Record<string, unknown>;
      enabled?: boolean;
      paused?: boolean;
    };

    if (body.action === 'create') {
      if (!body.name) return badRequest('Automation name is required');
      const row = await queryOne<{ id: string }>(
        `INSERT INTO automation_workflows (user_id, channel_id, name, description, engine, n8n_webhook_url, schedule_frequency, default_payload, enabled, paused)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,TRUE,FALSE) RETURNING id`,
        [
          user.id,
          body.channelId || null,
          body.name,
          body.description || '',
          body.engine || 'WF13_NATIVE',
          body.n8nWebhookUrl || null,
          body.scheduleFrequency || 'MANUAL',
          JSON.stringify(body.defaultPayload || {}),
        ]
      );
      return NextResponse.json({ id: row!.id }, { status: 201 });
    }

    if (body.action === 'toggle' && body.workflowId) {
      await execute(
        `UPDATE automation_workflows SET enabled = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [body.workflowId, user.id, Boolean(body.enabled)]
      );
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'pause' && body.workflowId) {
      await execute(
        `UPDATE automation_workflows SET paused = $3, updated_at = NOW() WHERE id = $1 AND user_id = $2`,
        [body.workflowId, user.id, Boolean(body.paused)]
      );
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'delete' && body.workflowId) {
      await execute(`DELETE FROM automation_workflows WHERE id = $1 AND user_id = $2`, [
        body.workflowId,
        user.id,
      ]);
      return NextResponse.json({ ok: true });
    }

    if (body.action === 'run_now' && body.workflowId) {
      const wf = await queryOne<{
        id: string;
        channel_id: string | null;
        engine: string;
        n8n_webhook_url: string | null;
        default_payload: Record<string, unknown>;
      }>(`SELECT * FROM automation_workflows WHERE id = $1 AND user_id = $2`, [
        body.workflowId,
        user.id,
      ]);
      if (!wf) return badRequest('Automation workflow not found');

      await execute(`UPDATE automation_workflows SET last_run_at = NOW() WHERE id = $1`, [wf.id]);
      const payload = {
        ...(wf.default_payload || {}),
        channel_id: wf.channel_id || wf.default_payload?.channel_id,
        source_trigger: 'automation_run_now',
      };

      if (wf.engine === 'N8N') {
        const dispatch = await triggerN8nWorkflow({
          userId: user.id,
          webhookUrlOverride: wf.n8n_webhook_url || undefined,
          payload,
        });
        return NextResponse.json(dispatch, { status: dispatch.dispatched ? 200 : 400 });
      }

      const result = await runWF13Pipeline({
        userId: user.id,
        rawRequest: payload,
        workflowId: wf.id,
      });
      return NextResponse.json(result, { status: result.success ? 200 : 422 });
    }

    if (body.action === 'retry' && body.executionId) {
      const execRow = await queryOne<{
        id: string;
        request_id: string | null;
        workflow_id: string | null;
        retry_count: number;
      }>(`SELECT * FROM automation_executions WHERE id = $1 AND user_id = $2`, [
        body.executionId,
        user.id,
      ]);
      if (!execRow || !execRow.request_id) {
        return badRequest('Execution or original request not found');
      }
      const reqRow = await queryOne<Record<string, unknown>>(
        `SELECT * FROM video_requests WHERE id = $1 AND user_id = $2`,
        [execRow.request_id, user.id]
      );
      if (!reqRow) return badRequest('Original request not found');

      await execute(
        `UPDATE automation_executions SET retry_count = retry_count + 1, updated_at = NOW() WHERE id = $1`,
        [execRow.id]
      );

      const result = await runWF13Pipeline({
        userId: user.id,
        rawRequest: {
          ...reqRow,
          request_id: `${reqRow.request_code}-R${execRow.retry_count + 1}`,
          source_trigger: 'retry',
        },
        workflowId: execRow.workflow_id || undefined,
      });
      return NextResponse.json(result, { status: result.success ? 200 : 422 });
    }

    return badRequest('Unsupported automation action');
  });
}
