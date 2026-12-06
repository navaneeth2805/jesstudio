import { NextRequest, NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db';
import { sha256 } from '@/lib/security/crypto';

export async function GET(req: NextRequest) {
  const packageCode = req.nextUrl.searchParams.get('package');
  const token = req.nextUrl.searchParams.get('token');
  const action = req.nextUrl.searchParams.get('action');

  if (!packageCode || !token || !action) {
    return NextResponse.json({ error: 'Missing package, token, or action' }, { status: 400 });
  }

  const tokenHash = sha256(token);
  const project = await queryOne<{ id: string; user_id: string }>(
    `SELECT id, user_id FROM video_projects
     WHERE package_code = $1 AND approval_token_hash = $2 AND approval_token_expires_at > NOW()`,
    [packageCode, tokenHash]
  );

  if (!project) {
    return NextResponse.json({ error: 'Approval link is invalid or expired' }, { status: 400 });
  }

  const decision = action === 'approve_script' ? 'APPROVED' : 'REJECTED';
  const approval = await queryOne<{ id: string; stage: string }>(
    `SELECT id, stage FROM approval_requests WHERE project_id = $1 AND token_hash = $2 LIMIT 1`,
    [project.id, tokenHash]
  );

  if (approval) {
    await execute(
      `UPDATE approval_requests SET decision = $2, decided_by = 'email_token', decided_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [approval.id, decision]
    );
    await execute(
      `INSERT INTO approval_history (user_id, approval_request_id, project_id, stage, action, actor, comment)
       VALUES ($1,$2,$3,$4,$5,'email_token','Actioned via expiring email approval link')`,
      [project.user_id, approval.id, project.id, approval.stage, decision]
    );
  }

  if (decision === 'APPROVED') {
    await execute(
      `UPDATE video_projects SET production_status = 'SCRIPT_APPROVED', updated_at = NOW() WHERE id = $1`,
      [project.id]
    );
  }

  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  return NextResponse.redirect(`${appUrl}/projects/${project.id}?approval=${decision}`);
}
