'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  Tv,
  CheckCircle2,
  Link2,
  Unlink,
  Trash2,
  Star,
  Settings,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

interface ChannelRecord {
  id: string;
  channel_code: string;
  channel_name: string;
  channel_url: string;
  youtube_channel_id: string;
  oauth_connected: boolean;
  is_default: boolean;
  active: boolean;
  last_test_status: string;
  last_test_message: string;
  niche: string;
  target_audience: string;
  target_country: string;
  preferred_language: string;
  default_video_style: string;
  avg_video_duration_minutes: number;
  default_video_visibility: string;
}

function ChannelsContent() {
  const searchParams = useSearchParams();
  const { pushToast } = useToast();
  const [channels, setChannels] = useState<ChannelRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    channel_name: '',
    channel_url: '',
    youtube_channel_id: '',
    niche: '',
    target_audience: '',
    target_country: 'United States',
    preferred_language: 'English',
    content_categories: 'Education, Technology',
    brand_voice: 'Clear, authoritative, and engaging',
    default_video_style: 'FACELESS',
    avg_video_duration_minutes: 8,
    publishing_frequency: 'WEEKLY',
    cta_preferences: 'Subscribe for weekly deep dives',
    default_video_visibility: 'PRIVATE',
    thumbnail_style: 'Clean, high contrast, single focal point',
    restricted_topics: '',
    channel_keywords: '',
    tts_provider: 'NONE',
    video_rendering_provider: 'NONE',
    image_generation_provider: 'NONE',
    notification_email: '',
    is_default: false,
  });

  const loadChannels = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/channels');
      if (res.ok) {
        const data = await res.json();
        setChannels(data.channels || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadChannels();
    const oauthErr = searchParams.get('oauthError');
    const oauthOk = searchParams.get('oauthSuccess');
    if (oauthErr) pushToast('YouTube OAuth Error', oauthErr, 'error');
    if (oauthOk) pushToast('YouTube Connected', 'Channel OAuth credentials saved.', 'success');
  }, [loadChannels, searchParams, pushToast]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const splitCsv = (s: string) =>
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

      const res = await fetch('/api/channels', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          content_categories: splitCsv(form.content_categories),
          restricted_topics: splitCsv(form.restricted_topics),
          channel_keywords: splitCsv(form.channel_keywords),
          avg_video_duration_minutes: Number(form.avg_video_duration_minutes),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        pushToast('Failed to add channel', data.error, 'error');
        return;
      }
      pushToast('Channel Created', `Code: ${data.channel_code}`, 'success');
      setShowAdd(false);
      setForm((f) => ({ ...f, channel_name: '', channel_url: '', youtube_channel_id: '' }));
      loadChannels();
    } finally {
      setSaving(false);
    }
  }

  async function connectOAuth(channelId: string) {
    const res = await fetch(`/api/youtube/oauth/start?channelId=${channelId}`);
    const data = await res.json();
    if (!res.ok) {
      pushToast('Google OAuth Not Configured', data.error, 'warning');
      return;
    }
    window.location.href = data.url;
  }

  async function disconnectOAuth(channelId: string) {
    await fetch(`/api/channels/${channelId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'disconnect_oauth' }),
    });
    pushToast('YouTube Disconnected', 'OAuth tokens cleared.', 'info');
    loadChannels();
  }

  async function testConnection(channelId: string) {
    const res = await fetch(`/api/channels/${channelId}/test`, { method: 'POST' });
    const data = await res.json();
    pushToast(
      data.ok ? 'Connection Verified' : 'Connection Check Failed',
      data.message,
      data.ok ? 'success' : 'warning'
    );
    loadChannels();
  }

  async function setDefault(channelId: string) {
    await fetch(`/api/channels/${channelId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_default: true }),
    });
    pushToast('Default Channel Updated', undefined, 'success');
    loadChannels();
  }

  async function removeChannel(channelId: string, name: string) {
    if (!window.confirm(`Delete channel "${name}" and its settings?`)) return;
    await fetch(`/api/channels/${channelId}`, { method: 'DELETE' });
    pushToast('Channel Removed', name, 'info');
    loadChannels();
  }

  return (
    <AppShell
      title="YouTube Channel Management"
      subtitle="Configure brand voice, restricted topics, providers, and Google OAuth 2.0 credentials per channel."
    >
      <div className="flex items-center justify-between mb-6">
        <p className="text-xs text-slate-400">
          Each channel is isolated to your user account and feeds WF-13 channel guardrails.
        </p>
        <button
          onClick={() => setShowAdd((v) => !v)}
          className="btn-gradient px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4" />
          {showAdd ? 'Cancel' : 'Add YouTube Channel'}
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={handleCreate}
          className="glass-card-elevated rounded-2xl p-6 mb-8 space-y-5"
        >
          <h2 className="text-base font-semibold text-white">New Channel Configuration</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Channel Name *</label>
              <input
                required
                value={form.channel_name}
                onChange={(e) => setForm({ ...form, channel_name: e.target.value })}
                placeholder="Tech Explained Daily"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Channel URL</label>
              <input
                value={form.channel_url}
                onChange={(e) => setForm({ ...form, channel_url: e.target.value })}
                placeholder="https://www.youtube.com/@handle"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">YouTube Channel ID</label>
              <input
                value={form.youtube_channel_id}
                onChange={(e) => setForm({ ...form, youtube_channel_id: e.target.value })}
                placeholder="UC..."
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Niche</label>
              <input
                value={form.niche}
                onChange={(e) => setForm({ ...form, niche: e.target.value })}
                placeholder="AI, Science, Productivity"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Target Audience</label>
              <input
                value={form.target_audience}
                onChange={(e) => setForm({ ...form, target_audience: e.target.value })}
                placeholder="Developers and tech founders"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Target Country</label>
              <input
                value={form.target_country}
                onChange={(e) => setForm({ ...form, target_country: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Preferred Language</label>
              <input
                value={form.preferred_language}
                onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Default Video Style</label>
              <select
                value={form.default_video_style}
                onChange={(e) => setForm({ ...form, default_video_style: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="FACELESS">Faceless</option>
                <option value="PRESENTER_LED">Presenter-led</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Avg Video Duration (min)</label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={30}
                value={form.avg_video_duration_minutes}
                onChange={(e) =>
                  setForm({ ...form, avg_video_duration_minutes: Number(e.target.value) })
                }
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Publishing Frequency</label>
              <select
                value={form.publishing_frequency}
                onChange={(e) => setForm({ ...form, publishing_frequency: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="DAILY">Daily</option>
                <option value="3X_WEEKLY">3x Weekly</option>
                <option value="WEEKLY">Weekly</option>
                <option value="BIWEEKLY">Bi-weekly</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Default Visibility</label>
              <select
                value={form.default_video_visibility}
                onChange={(e) => setForm({ ...form, default_video_visibility: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="PRIVATE">Private</option>
                <option value="UNLISTED">Unlisted</option>
                <option value="PUBLIC">Public</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Notification Email</label>
              <input
                type="email"
                value={form.notification_email}
                onChange={(e) => setForm({ ...form, notification_email: e.target.value })}
                placeholder="alerts@example.com"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Brand Voice</label>
              <input
                value={form.brand_voice}
                onChange={(e) => setForm({ ...form, brand_voice: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">CTA Preferences</label>
              <input
                value={form.cta_preferences}
                onChange={(e) => setForm({ ...form, cta_preferences: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Thumbnail Style</label>
              <input
                value={form.thumbnail_style}
                onChange={(e) => setForm({ ...form, thumbnail_style: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Content Categories (CSV)</label>
              <input
                value={form.content_categories}
                onChange={(e) => setForm({ ...form, content_categories: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Restricted Topics (CSV)</label>
              <input
                value={form.restricted_topics}
                onChange={(e) => setForm({ ...form, restricted_topics: e.target.value })}
                placeholder="gambling, crypto scams"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Channel Keywords (CSV)</label>
              <input
                value={form.channel_keywords}
                onChange={(e) => setForm({ ...form, channel_keywords: e.target.value })}
                placeholder="ai tools, automation"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">TTS Provider</label>
              <select
                value={form.tts_provider}
                onChange={(e) => setForm({ ...form, tts_provider: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="NONE">NONE</option>
                <option value="OPENAI">OPENAI</option>
                <option value="ELEVENLABS">ELEVENLABS</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Image Provider</label>
              <select
                value={form.image_generation_provider}
                onChange={(e) => setForm({ ...form, image_generation_provider: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                <option value="NONE">NONE</option>
                <option value="OPENAI">OPENAI</option>
                <option value="CUSTOM_HTTP">CUSTOM_HTTP</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Render Service URL / NONE</label>
              <input
                value={form.video_rendering_provider}
                onChange={(e) => setForm({ ...form, video_rendering_provider: e.target.value })}
                placeholder="NONE or https://render.example.com/jobs"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="btn-glass px-4 py-2 rounded-xl text-xs"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-gradient px-5 py-2 rounded-xl text-xs">
              {saving ? 'Saving...' : 'Save Channel'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading channels...
        </div>
      ) : channels.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <Tv className="w-10 h-10 text-cyan-400 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-white">No YouTube Channels Connected</h3>
          <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
            Add your first channel to define brand voice, restricted topic guardrails, and OAuth publishing targets.
          </p>
          <button
            onClick={() => setShowAdd(true)}
            className="mt-4 btn-gradient px-5 py-2.5 rounded-xl text-xs"
          >
            Add Your First Channel
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {channels.map((ch) => (
            <div key={ch.id} className="glass-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-semibold text-white">{ch.channel_name}</h3>
                      {ch.is_default && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30">
                          DEFAULT
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 font-mono mt-0.5">
                      {ch.channel_code} {ch.youtube_channel_id ? `• ${ch.youtube_channel_id}` : ''}
                    </p>
                  </div>
                  <StatusBadge status={ch.oauth_connected ? 'CONNECTED' : 'NOT_CONNECTED'} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 text-xs text-slate-300">
                  <div><span className="text-slate-400">Niche:</span> {ch.niche || '—'}</div>
                  <div><span className="text-slate-400">Style:</span> {ch.default_video_style}</div>
                  <div><span className="text-slate-400">Language:</span> {ch.preferred_language}</div>
                  <div><span className="text-slate-400">Visibility:</span> {ch.default_video_visibility}</div>
                </div>

                {ch.last_test_message && (
                  <p className="mt-3 text-[11px] text-slate-400 bg-white/[0.03] rounded-lg px-3 py-1.5 border border-white/10">
                    Last test ({ch.last_test_status}): {ch.last_test_message}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
                {ch.oauth_connected ? (
                  <button
                    onClick={() => disconnectOAuth(ch.id)}
                    className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 text-amber-300"
                  >
                    <Unlink className="w-3.5 h-3.5" /> Disconnect YouTube
                  </button>
                ) : (
                  <button
                    onClick={() => connectOAuth(ch.id)}
                    className="btn-gradient px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Link2 className="w-3.5 h-3.5" /> Connect YouTube
                  </button>
                )}
                <button
                  onClick={() => testConnection(ch.id)}
                  className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" /> Test Connection
                </button>
                {!ch.is_default && (
                  <button
                    onClick={() => setDefault(ch.id)}
                    className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                  >
                    <Star className="w-3.5 h-3.5" /> Set Default
                  </button>
                )}
                <Link
                  href={`/channels/${ch.id}`}
                  className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5"
                >
                  <Settings className="w-3.5 h-3.5" /> Configure
                </Link>
                <button
                  onClick={() => removeChannel(ch.id, ch.channel_name)}
                  className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1.5 text-rose-300 ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

export default function ChannelsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <ChannelsContent />
    </Suspense>
  );
}
