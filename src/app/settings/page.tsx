'use client';

import React, { useEffect, useState } from 'react';
import { Save, Shield, CreditCard } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

export default function SettingsPage() {
  const { pushToast } = useToast();
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [billing, setBilling] = useState<{
    stripe_configured: boolean;
    razorpay_configured: boolean;
    note: string;
  } | null>(null);
  const [usage, setUsage] = useState<Array<{ provider: string; total_units: string; total_cost: string }>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setProfile(d.profile);
          setBilling(d.billing);
          setUsage(d.usage || []);
        }
      });
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: profile.full_name,
          company_name: profile.company_name,
          timezone: profile.timezone,
          preferred_ai_provider: profile.preferred_ai_provider,
          notification_preferences: profile.notification_preferences,
        }),
      });
      if (res.ok) pushToast('Settings Saved', undefined, 'success');
      else pushToast('Failed to save settings', undefined, 'error');
    } finally {
      setSaving(false);
    }
  }

  const prefs = (profile?.notification_preferences as {
    email_approvals?: boolean;
    email_failures?: boolean;
    in_app_all?: boolean;
  }) || { email_approvals: true, email_failures: true, in_app_all: true };

  return (
    <AppShell
      title="Settings, Profile & Billing"
      subtitle="Manage user preferences, notification rules, and SaaS subscription architecture."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form onSubmit={saveProfile} className="lg:col-span-2 glass-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Creator Profile</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Full Name</label>
              <input
                value={String(profile?.full_name || '')}
                onChange={(e) => setProfile({ ...(profile || {}), full_name: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Email</label>
              <input
                disabled
                value={String(profile?.email || '')}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs opacity-60"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Workspace / Company</label>
              <input
                value={String(profile?.company_name || '')}
                onChange={(e) => setProfile({ ...(profile || {}), company_name: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Default AI Provider</label>
              <select
                value={String(profile?.preferred_ai_provider || 'ANTHROPIC')}
                onChange={(e) =>
                  setProfile({ ...(profile || {}), preferred_ai_provider: e.target.value })
                }
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="ANTHROPIC">Anthropic Claude (WF-13 Default)</option>
                <option value="OPENAI">OpenAI GPT-4o</option>
              </select>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 space-y-2">
            <p className="text-xs font-semibold text-white">Notification Preferences</p>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={prefs.email_approvals !== false}
                onChange={(e) =>
                  setProfile({
                    ...(profile || {}),
                    notification_preferences: { ...prefs, email_approvals: e.target.checked },
                  })
                }
              />
              Email notifications for script & approval gates
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={prefs.email_failures !== false}
                onChange={(e) =>
                  setProfile({
                    ...(profile || {}),
                    notification_preferences: { ...prefs, email_failures: e.target.checked },
                  })
                }
              />
              Email notifications for failed automations
            </label>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="btn-gradient px-5 py-2 rounded-xl text-xs flex items-center gap-1.5">
              <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Preferences'}
            </button>
          </div>
        </form>

        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-cyan-400" /> Subscription Plan
              </h3>
              <StatusBadge status={String(profile?.subscription_plan || 'FREE')} />
            </div>
            <p className="text-xs text-slate-300/85">
              {billing?.note || 'Loading billing status...'}
            </p>
            <div className="text-[11px] text-slate-400 space-y-1">
              <p>Stripe: {billing?.stripe_configured ? 'Connected' : 'Not Configured'}</p>
              <p>Razorpay: {billing?.razorpay_configured ? 'Connected' : 'Not Configured'}</p>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Shield className="w-4 h-4 text-emerald-400" /> Data Isolation & Usage
            </h3>
            <p className="text-xs text-slate-400">
              All 32 tables enforce PostgreSQL Row Level Security and AES-256-GCM encrypted credentials.
            </p>
            <div className="pt-2 space-y-1">
              {usage.map((u) => (
                <div key={u.provider} className="flex justify-between text-xs text-slate-300">
                  <span>{u.provider}</span>
                  <span className="font-mono">\${Number(u.total_cost || 0).toFixed(4)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
