'use client';

import React, { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Save } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { useToast } from '@/components/ui/ToastProvider';

export default function ChannelDetailPage() {
  const { channelId } = useParams<{ channelId: string }>();
  const router = useRouter();
  const { pushToast } = useToast();
  const [channel, setChannel] = useState<Record<string, unknown> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/channels/${channelId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.channel) setChannel(d.channel);
      });
  }, [channelId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!channel) return;
    setSaving(true);
    try {
      const toArr = (v: unknown) =>
        Array.isArray(v)
          ? v
          : String(v || '')
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean);

      const res = await fetch(`/api/channels/${channelId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...channel,
          content_categories: toArr(channel.content_categories),
          restricted_topics: toArr(channel.restricted_topics),
          channel_keywords: toArr(channel.channel_keywords),
        }),
      });
      if (res.ok) {
        pushToast('Channel Settings Saved', undefined, 'success');
        router.push('/channels');
      } else {
        pushToast('Failed to save channel settings', undefined, 'error');
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell title="Edit Channel Settings" subtitle="Customize WF-13 defaults and safety guardrails.">
      <Link href="/channels" className="inline-flex items-center gap-1.5 text-xs text-cyan-400 mb-4">
        <ArrowLeft className="w-3.5 h-3.5" /> Back to Channels
      </Link>

      {!channel ? (
        <div className="glass-card rounded-2xl p-8 text-xs text-slate-400">Loading channel...</div>
      ) : (
        <form onSubmit={handleSave} className="glass-card rounded-2xl p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              ['channel_name', 'Channel Name'],
              ['channel_url', 'Channel URL'],
              ['youtube_channel_id', 'YouTube Channel ID'],
              ['niche', 'Niche'],
              ['target_audience', 'Target Audience'],
              ['target_country', 'Target Country'],
              ['preferred_language', 'Preferred Language'],
              ['brand_voice', 'Brand Voice'],
              ['cta_preferences', 'CTA Preferences'],
              ['thumbnail_style', 'Thumbnail Style'],
              ['publishing_frequency', 'Publishing Frequency'],
              ['notification_email', 'Notification Email'],
              ['tts_provider', 'TTS Provider'],
              ['image_generation_provider', 'Image Provider'],
              ['video_rendering_provider', 'Render Service URL / NONE'],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="block text-xs text-slate-300 mb-1">{label}</label>
                <input
                  value={String(channel[key] ?? '')}
                  onChange={(e) => setChannel({ ...channel, [key]: e.target.value })}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
            ))}

            <div>
              <label className="block text-xs text-slate-300 mb-1">Default Video Style</label>
              <select
                value={String(channel.default_video_style || 'FACELESS')}
                onChange={(e) => setChannel({ ...channel, default_video_style: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="FACELESS">FACELESS</option>
                <option value="PRESENTER_LED">PRESENTER_LED</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Default Visibility</label>
              <select
                value={String(channel.default_video_visibility || 'PRIVATE')}
                onChange={(e) => setChannel({ ...channel, default_video_visibility: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="PRIVATE">PRIVATE</option>
                <option value="UNLISTED">UNLISTED</option>
                <option value="PUBLIC">PUBLIC</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Avg Duration (Minutes)</label>
              <input
                type="number"
                step="0.5"
                value={Number(channel.avg_video_duration_minutes || 8)}
                onChange={(e) =>
                  setChannel({ ...channel, avg_video_duration_minutes: Number(e.target.value) })
                }
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Restricted Topics (CSV)</label>
              <input
                value={
                  Array.isArray(channel.restricted_topics)
                    ? (channel.restricted_topics as string[]).join(', ')
                    : String(channel.restricted_topics || '')
                }
                onChange={(e) => setChannel({ ...channel, restricted_topics: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Channel Keywords (CSV)</label>
              <input
                value={
                  Array.isArray(channel.channel_keywords)
                    ? (channel.channel_keywords as string[]).join(', ')
                    : String(channel.channel_keywords || '')
                }
                onChange={(e) => setChannel({ ...channel, channel_keywords: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-200 pt-5">
              <input
                type="checkbox"
                checked={channel.active !== false}
                onChange={(e) => setChannel({ ...channel, active: e.target.checked })}
              />
              Channel Active
            </label>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      )}
    </AppShell>
  );
}
