import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { queryOne, execute, query } from '@/lib/db';
import { withAuth, badRequest } from '@/lib/api/http';
import { getResolvedIntegration } from '@/lib/integrations/credentials';

export async function GET() {
  return withAuth(async (user) => {
    const profile = await queryOne<Record<string, unknown>>(
      `SELECT u.id, u.email, u.role, u.created_at,
              p.full_name, p.avatar_url, p.company_name, p.timezone,
              p.preferred_ai_provider, p.subscription_plan, p.subscription_status,
              p.onboarding_completed, p.notification_preferences
       FROM users u
       LEFT JOIN user_profiles p ON p.user_id = u.id
       WHERE u.id = $1`,
      [user.id]
    );

    const usageSummary = await query(
      `SELECT provider, SUM(units)::numeric AS total_units, SUM(estimated_cost_usd)::numeric AS total_cost
       FROM usage_records WHERE user_id = $1 GROUP BY provider`,
      [user.id]
    );

    const stripe = await getResolvedIntegration(user.id, 'STRIPE');

    return NextResponse.json({
      profile,
      usage: usageSummary.rows,
      billing: {
        stripe_configured: stripe.status === 'CONNECTED',
        razorpay_configured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
        note:
          stripe.status === 'CONNECTED'
            ? 'Stripe billing is connected.'
            : 'Payment integration is not configured yet. Paid entitlements are disabled until Stripe or Razorpay is configured.',
      },
    });
  });
}

const UpdateProfileSchema = z.object({
  full_name: z.string().min(1).max(120).optional(),
  company_name: z.string().max(120).optional(),
  timezone: z.string().max(60).optional(),
  preferred_ai_provider: z.enum(['ANTHROPIC', 'OPENAI']).optional(),
  onboarding_completed: z.boolean().optional(),
  notification_preferences: z
    .object({
      email_approvals: z.boolean(),
      email_failures: z.boolean(),
      in_app_all: z.boolean(),
    })
    .optional(),
});

export async function PATCH(req: NextRequest) {
  return withAuth(async (user) => {
    const body = await req.json();
    const parsed = UpdateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest('Invalid profile update', parsed.error.flatten());
    }
    const d = parsed.data;
    await execute(
      `UPDATE user_profiles
       SET full_name = COALESCE($2, full_name),
           company_name = COALESCE($3, company_name),
           timezone = COALESCE($4, timezone),
           preferred_ai_provider = COALESCE($5, preferred_ai_provider),
           onboarding_completed = COALESCE($6, onboarding_completed),
           notification_preferences = COALESCE($7::jsonb, notification_preferences),
           updated_at = NOW()
       WHERE user_id = $1`,
      [
        user.id,
        d.full_name ?? null,
        d.company_name ?? null,
        d.timezone ?? null,
        d.preferred_ai_provider ?? null,
        d.onboarding_completed ?? null,
        d.notification_preferences ? JSON.stringify(d.notification_preferences) : null,
      ]
    );
    return NextResponse.json({ ok: true });
  });
}
