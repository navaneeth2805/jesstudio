import nodemailer from 'nodemailer';
import { execute } from '@/lib/db';
import { getResolvedIntegration } from '@/lib/integrations/credentials';
import { escapeHtml } from '@/lib/security/sanitize';

export async function createNotification(params: {
  userId: string;
  projectId?: string | null;
  eventType: string;
  title: string;
  message: string;
  actionUrl?: string;
  recipientEmail?: string;
  emailSubject?: string;
  emailHtml?: string;
}): Promise<void> {
  let emailSent = false;

  if (params.recipientEmail && params.emailHtml && params.emailSubject) {
    const smtp = await getResolvedIntegration(params.userId, 'SMTP_EMAIL');
    if (smtp.status === 'CONNECTED' && smtp.config.host && smtp.config.user && smtp.secrets.pass) {
      try {
        const transporter = nodemailer.createTransport({
          host: smtp.config.host,
          port: Number(smtp.config.port || 587),
          secure: Number(smtp.config.port || 587) === 465,
          auth: {
            user: smtp.config.user,
            pass: smtp.secrets.pass,
          },
        });
        await transporter.sendMail({
          from: smtp.config.from || smtp.config.user,
          to: params.recipientEmail,
          subject: params.emailSubject,
          html: params.emailHtml,
        });
        emailSent = true;
      } catch {
        emailSent = false;
      }
    }
  }

  await execute(
    `INSERT INTO notifications (user_id, project_id, event_type, title, message, action_url, email_sent)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      params.userId,
      params.projectId || null,
      params.eventType,
      params.title,
      params.message,
      params.actionUrl || null,
      emailSent,
    ]
  );
}

export function buildApprovalEmailHtml(params: {
  title: string;
  packageCode: string;
  requestCode: string;
  channelName: string;
  productionMode: string;
  productionNote: string;
  scriptPreview: string;
  thumbnails: Array<{ concept_name: string; main_text: string; main_subject: string }>;
  sources: Array<{ id: string; title: string; url: string }>;
  qualityOverall: string;
  warnings: Array<{ status: string; check: string; detail: string }>;
  approveUrl: string;
  rejectUrl: string;
}): string {
  const thumbs = params.thumbnails
    .map((t) => `<li>${escapeHtml(t.concept_name)}: ${escapeHtml(t.main_text)} - ${escapeHtml(t.main_subject)}</li>`)
    .join('');
  const srcs = params.sources
    .slice(0, 6)
    .map((s) => `<li>${escapeHtml(s.id)} ${escapeHtml(s.title)} (${escapeHtml(s.url)})</li>`)
    .join('');
  const warns = params.warnings
    .map((w) => `<li>[${escapeHtml(w.status)}] ${escapeHtml(w.check)}: ${escapeHtml(w.detail)}</li>`)
    .join('');

  return `
    <h2>${escapeHtml(params.title)}</h2>
    <p><b>Package:</b> ${escapeHtml(params.packageCode)} &nbsp; <b>Request:</b> ${escapeHtml(params.requestCode)} &nbsp; <b>Channel:</b> ${escapeHtml(params.channelName)}</p>
    <p><b>Production status:</b> ${escapeHtml(params.productionMode)}. ${escapeHtml(params.productionNote)}</p>
    <p><b>Script preview</b><br>${escapeHtml(params.scriptPreview)}...</p>
    <p><b>Thumbnail concepts (prompts only)</b></p><ul>${thumbs}</ul>
    <p><b>Research sources</b></p><ul>${srcs}</ul>
    <p><b>Quality overall: ${escapeHtml(params.qualityOverall)}</b></p><ul>${warns}</ul>
    <p><a href="${escapeHtml(params.approveUrl)}">Approve script and package</a> | <a href="${escapeHtml(params.rejectUrl)}">Reject</a></p>
    <p>Nothing is published automatically. Public publishing requires a separate explicit approval after a rendered video is attached.</p>
  `;
}
