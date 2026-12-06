import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, execute } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { generateRandomToken } from '@/lib/security/crypto';
import { createNotification } from '@/lib/notifications/email';

export async function GET(req: NextRequest) {
  return withAuth(async (user) => {
    const projectId = req.nextUrl.searchParams.get('projectId');
    const approvals = projectId
      ? await query(
          `SELECT a.*, p.project_name, p.package_code, p.quality_status, p.production_status
           FROM approval_requests a
           JOIN video_projects p ON p.id = a.project_id
           WHERE a.user_id = $1 AND a.project_id = $2
           ORDER BY a.created_at DESC`,
          [user.id, projectId]
        )
      : await query(
          `SELECT a.*, p.project_name, p.package_code, p.quality_status, p.production_status, p.rendered_video_url, c.channel_name
           FROM approval_requests a
           JOIN video_projects p ON p.id = a.project_id
           JOIN youtube_channels c ON c.id = p.channel_id
           WHERE a.user_id = $1
           ORDER BY a.created_at DESC`,
          [user.id]
        );

    const history = await query(
      `SELECT h.*, p.project_name
       FROM approval_history h
       JOIN video_projects p ON p.id = h.project_id
       WHERE h.user_id = $1
       ORDER BY h.created_at DESC LIMIT 50`,
      [user.id]
    );

    return NextResponse.json({
      approvals: approvals.rows,
      history: history.rows,
    });
  });
}

export async function POST(req: NextRequest) {
  return withAuth(async (user) => {
    const body = (await req.json()) as {
      action?: 'create_stage' | 'decide';
      projectId?: string;
      approvalId?: string;
      stage?: string;
      decision?: 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED';
      notes?: string;
    };

    if (body.action === 'create_stage') {
      if (!body.projectId || !body.stage) {
        return badRequest('projectId and stage are required');
      }
      const { tokenHash } = generateRandomToken(24);
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const row = await queryOne<{ id: string }>(
        `INSERT INTO approval_requests (user_id, project_id, stage, decision, token_hash, token_expires_at, notes)
         VALUES ($1,$2,$3,'PENDING',$4,$5,$6) RETURNING id`,
        [
          user.id,
          body.projectId,
          body.stage,
          tokenHash,
          expiresAt.toISOString(),
          body.notes || '',
        ]
      );
      return NextResponse.json({ id: row!.id }, { status: 201 });
    }

    if (!body.approvalId || !body.decision) {
      return badRequest('approvalId and decision are required');
    }

    const existing = await queryOne<{
      id: string;
      project_id: string;
      stage: string;
      request_id: string | null;
    }>(`SELECT * FROM approval_requests WHERE id = $1 AND user_id = $2`, [
      body.approvalId,
      user.id,
    ]);
    if (!existing) return badRequest('Approval request not found');

    // Do not allow FAILED quality check to silently pass into publishing approval
    if (body.decision === 'APPROVED' && existing.stage === 'PUBLISHING_APPROVAL') {
      const proj = await queryOne<{ quality_status: string; rendered_video_url: string | null }>(
        `SELECT quality_status, rendered_video_url FROM video_projects WHERE id = $1`,
        [existing.project_id]
      );
      if (proj?.quality_status === 'FAIL') {
        return badRequest(
          'Cannot approve for publishing while Quality Control status is FAIL. Fix failing quality checks first.'
        );
      }
      if (!proj?.rendered_video_url) {
        return badRequest(
          'Cannot grant final publishing approval until a rendered video is attached.'
        );
      }
    }

    await execute(
      `UPDATE approval_requests
       SET decision = $2, decided_by = $3, notes = COALESCE($4, notes), decided_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [existing.id, body.decision, user.email, body.notes ?? null]
    );

    await execute(
      `INSERT INTO approval_history (user_id, approval_request_id, project_id, stage, action, actor, comment)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        user.id,
        existing.id,
        existing.project_id,
        existing.stage,
        body.decision,
        user.email,
        body.notes || '',
      ]
    );

    if (body.decision === 'APPROVED') {
      const nextStatus =
        existing.stage === 'SCRIPT_REVIEW'
          ? 'SCRIPT_APPROVED'
          : existing.stage === 'PUBLISHING_APPROVAL'
          ? 'APPROVED'
          : 'PRODUCTION_PENDING';
      await execute(
        `UPDATE video_projects SET production_status = $2, approved_by = $3, updated_at = NOW() WHERE id = $1`,
        [existing.project_id, nextStatus, user.email]
      );
      if (existing.request_id) {
        await execute(`UPDATE video_requests SET status = $2, updated_at = NOW() WHERE id = $1`, [
          existing.request_id,
          nextStatus,
        ]);
      }
    } else if (body.decision === 'CHANGES_REQUESTED') {
      await execute(
        `UPDATE video_projects SET production_status = 'REVIEW_REQUIRED', updated_at = NOW() WHERE id = $1`,
        [existing.project_id]
      );
    }

    await createNotification({
      userId: user.id,
      projectId: existing.project_id,
      eventType: `APPROVAL_${body.decision}`,
      title: `${existing.stage}: ${body.decision}`,
      message: body.notes || `Marked ${body.decision} by ${user.email}.`,
      actionUrl: `/approvals`,
    });

    return NextResponse.json({ ok: true });
  });
}
