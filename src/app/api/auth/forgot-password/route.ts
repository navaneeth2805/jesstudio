import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, execute } from '@/lib/db';
import { generateRandomToken } from '@/lib/security/crypto';
import nodemailer from 'nodemailer';

const ForgotSchema = z.object({ email: z.string().email() });

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = ForgotSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid email is required' }, { status: 400 });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await queryOne<{ id: string }>(`SELECT id FROM users WHERE email = $1`, [email]);

    let emailDispatched = false;
    if (user) {
      const { token, tokenHash } = generateRandomToken(24);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await execute(
        `UPDATE users SET reset_token_hash = $2, reset_token_expires_at = $3, updated_at = NOW() WHERE id = $1`,
        [user.id, tokenHash, expiresAt.toISOString()]
      );

      if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
        try {
          const transporter = nodemailer.createTransport({
            host: process.env.SMTP_HOST,
            port: Number(process.env.SMTP_PORT || 587),
            auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
          });
          const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
          const resetUrl = `${appUrl}/reset-password?token=${token}`;
          await transporter.sendMail({
            from: process.env.SMTP_FROM || process.env.SMTP_USER,
            to: email,
            subject: 'JesStudio — Password Reset',
            html: `<p>Reset your password using this link (expires in 1 hour): <a href="${resetUrl}">${resetUrl}</a></p>`,
          });
          emailDispatched = true;
        } catch {
          emailDispatched = false;
        }
      }
    }

    return NextResponse.json({
      ok: true,
      emailDispatched,
      message:
        'If an account exists for that email, a password reset link has been prepared (requires SMTP configured in environment to deliver externally).',
    });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
