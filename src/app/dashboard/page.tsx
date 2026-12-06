'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Tv,
  FolderKanban,
  Video,
  CheckSquare,
  UploadCloud,
  CalendarClock,
  Smartphone,
  AlertTriangle,
  Sparkles,
  ArrowRight,
  Workflow,
  Cpu,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateShort, formatSeconds } from '@/lib/utils';

interface DashboardData {
  stats: {
    connected_channels: number;
    total_projects: number;
    videos_generated: number;
    awaiting_approval: number;
    published_videos: number;
    scheduled_videos: number;
    shorts_generated: number;
    failed_automations: number;
  };
  recent_projects: Array<{
    id: string;
    package_code: string;
    project_name: string;
    topic: string;
    content_type: string;
    production_status: string;
    quality_status: string;
    actual_duration_seconds: number | null;
    channel_name: string;
    created_at: string;
  }>;
  automation_activity: Array<{
    id: string;
    trigger_source: string;
    status: string;
    current_stage: string;
    error_message: string | null;
    started_at: string;
  }>;
  upcoming_scheduled: Array<{
    id: string;
    project_name: string;
    channel_name: string;
    visibility: string;
    scheduled_publish_at: string;
    status: string;
  }>;
  ai_usage: Array<{
    provider: string;
    tokens_input: number;
    tokens_output: number;
    units: string;
    estimated_cost_usd: string;
  }>;
  projects_by_status: Array<{ status: string; count: number }>;
  channel_performance: Array<{
    id: string;
    channel_name: string;
    oauth_connected: boolean;
    project_count: number;
    published_count: number;
  }>;
}

interface ChannelOption {
  id: string;
  channel_code: string;
  channel_name: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [channelFilter, setChannelFilter] = useState('');
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);

  // Quick video creation state
  const [quickChannelId, setQuickChannelId] = useState('');
  const [quickTopic, setQuickTopic] = useState('');
  const [quickType, setQuickType] = useState('LONG_FORM');
  const [quickDuration, setQuickDuration] = useState(8);
  const [quickDiscovery, setQuickDiscovery] = useState(false);
  const [runningQuick, setRunningQuick] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ days: String(days) });
      if (channelFilter) qs.set('channelId', channelFilter);
      const [dashRes, chRes] = await Promise.all([
        fetch(`/api/dashboard?${qs.toString()}`),
        fetch('/api/channels'),
      ]);
      if (dashRes.ok) setData(await dashRes.json());
      if (chRes.ok) {
        const chJson = await chRes.json();
        const list = chJson.channels || [];
        setChannels(list);
        if (!quickChannelId && list.length > 0) {
          setQuickChannelId(list[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [days, channelFilter, quickChannelId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  async function handleQuickRun(e: React.FormEvent) {
    e.preventDefault();
    if (!quickChannelId) {
      pushToast('No Channel Selected', 'Add a YouTube channel first in Channels.', 'warning');
      router.push('/channels');
      return;
    }
    setRunningQuick(true);
    try {
      const res = await fetch('/api/wf13/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel_id: quickChannelId,
          topic: quickTopic,
          primary_keyword: quickTopic,
          content_type: quickType,
          target_duration_minutes: quickDuration,
          discovery_only: quickDiscovery,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        pushToast('Pipeline Stopped', json.error || 'Check Integrations & channel settings.', 'error');
      } else if (json.projectId) {
        pushToast('WF-13 Package Ready', `Created ${json.packageCode}`, 'success');
        router.push(`/projects/${json.projectId}`);
      } else {
        pushToast('Discovery Ideas Ready', `Request ${json.requestCode} completed.`, 'success');
        router.push(`/research?requestId=${json.requestId}`);
      }
      loadDashboard();
    } catch {
      pushToast('Request Failed', 'Could not reach WF-13 pipeline API.', 'error');
    } finally {
      setRunningQuick(false);
    }
  }

  const statCards = [
    { label: 'Connected Channels', value: data?.stats.connected_channels ?? 0, icon: Tv, accent: 'text-cyan-400' },
    { label: 'Total Video Projects', value: data?.stats.total_projects ?? 0, icon: FolderKanban, accent: 'text-violet-400' },
    { label: 'Videos Generated', value: data?.stats.videos_generated ?? 0, icon: Video, accent: 'text-emerald-400' },
    { label: 'Awaiting Approval', value: data?.stats.awaiting_approval ?? 0, icon: CheckSquare, accent: 'text-amber-400' },
    { label: 'Published Videos', value: data?.stats.published_videos ?? 0, icon: UploadCloud, accent: 'text-emerald-400' },
    { label: 'Scheduled Videos', value: data?.stats.scheduled_videos ?? 0, icon: CalendarClock, accent: 'text-cyan-400' },
    { label: 'Shorts Generated', value: data?.stats.shorts_generated ?? 0, icon: Smartphone, accent: 'text-violet-400' },
    { label: 'Failed Automations', value: data?.stats.failed_automations ?? 0, icon: AlertTriangle, accent: 'text-rose-400' },
  ];

  return (
    <AppShell
      title="Automation Command Dashboard"
      subtitle="Monitor WF-13 video pipelines, channel capacity, AI usage, and publishing approvals."
    >
      {/* Welcome & Filters */}
      <div className="glass-card rounded-2xl p-5 mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            Welcome to WF-13 Production Studio
          </h2>
          <p className="text-xs text-slate-300/80 mt-1">
            All numbers below reflect live records in your isolated PostgreSQL workspace.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="glass-input rounded-xl px-3 py-2 text-xs"
          >
            <option value="">All Channels</option>
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.channel_name}
              </option>
            ))}
          </select>
          <select
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="glass-input rounded-xl px-3 py-2 text-xs"
          >
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Link href="/create-video" className="btn-gradient px-4 py-2 rounded-xl text-xs">
            Open 12-Step Wizard
          </Link>
        </div>
      </div>

      {/* 8 Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.label} className="glass-card rounded-2xl p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-400">{card.label}</span>
                <Icon className={`w-4 h-4 ${card.accent}`} />
              </div>
              <p className="text-2xl font-bold text-white mt-2">
                {loading ? '—' : card.value}
              </p>
            </div>
          );
        })}
      </div>

      {/* Quick Video Creation + Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 mb-6">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Sparkles className="w-4 h-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-white">Quick WF-13 Video Run</h3>
          </div>
          <form onSubmit={handleQuickRun} className="space-y-3">
            <div>
              <label className="block text-[11px] text-slate-300 mb-1">YouTube Channel</label>
              <select
                value={quickChannelId}
                onChange={(e) => setQuickChannelId(e.target.value)}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              >
                {channels.length === 0 && <option value="">No channels configured</option>}
                {channels.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.channel_name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-slate-300 mb-1">Topic or Primary Keyword</label>
              <input
                type="text"
                required
                value={quickTopic}
                onChange={(e) => setQuickTopic(e.target.value)}
                placeholder="e.g., AI Agents in 2026"
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Content Type</label>
                <select
                  value={quickType}
                  onChange={(e) => {
                    const v = e.target.value;
                    setQuickType(v);
                    setQuickDuration(v === 'YOUTUBE_SHORT' ? 1 : 8);
                  }}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                >
                  <option value="LONG_FORM">Long Form</option>
                  <option value="YOUTUBE_SHORT">YouTube Shorts</option>
                  <option value="EDUCATIONAL">Educational</option>
                  <option value="TUTORIAL">Tutorial</option>
                  <option value="EXPLAINER">Explainer</option>
                  <option value="DOCUMENTARY">Documentary</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-300 mb-1">Target Minutes</label>
                <input
                  type="number"
                  step="0.25"
                  min={quickType === 'YOUTUBE_SHORT' ? 0.25 : 2}
                  max={quickType === 'YOUTUBE_SHORT' ? 3 : 30}
                  value={quickDuration}
                  onChange={(e) => setQuickDuration(Number(e.target.value))}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={quickDiscovery}
                onChange={(e) => setQuickDiscovery(e.target.checked)}
                className="rounded border-white/20 bg-transparent"
              />
              Discovery Only (generate scored ideas & stop)
            </label>
            <button
              type="submit"
              disabled={runningQuick}
              className="w-full btn-gradient py-2.5 rounded-xl text-xs flex items-center justify-center gap-2"
            >
              {runningQuick ? 'Running WF-13 Pipeline...' : 'Run WF-13 Automation'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Status Distribution Chart */}
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Project Status Distribution</h3>
          {data && data.projects_by_status.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.projects_by_status}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="status" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101729',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="count" fill="#8B5CF6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No video projects yet. Create a channel and run your first video.
            </div>
          )}
        </div>

        {/* Channel Performance Chart */}
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Channel Output Breakdown</h3>
          {data && data.channel_performance.length > 0 ? (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.channel_performance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="channel_name" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} allowDecimals={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101729',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="project_count" name="Projects" fill="#06B6D4" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="published_count" name="Published" fill="#10B981" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              No channels connected yet.
            </div>
          )}
        </div>
      </div>

      {/* Recent Projects & Automation Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-white">Recent Video Projects</h3>
            <Link href="/projects" className="text-xs text-cyan-400 hover:underline">
              View all
            </Link>
          </div>
          {!data || data.recent_projects.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No projects created yet. Start in Create Video or Quick Run.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.recent_projects.map((p) => (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="block p-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-white truncate">{p.project_name}</p>
                    <StatusBadge status={p.production_status} />
                  </div>
                  <div className="flex items-center justify-between mt-1.5 text-[11px] text-slate-400">
                    <span>{p.channel_name} • {p.content_type}</span>
                    <span>{formatSeconds(p.actual_duration_seconds)} • {formatDateShort(p.created_at)}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Workflow className="w-4 h-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">Automation Execution Status</h3>
            </div>
            <Link href="/automation" className="text-xs text-cyan-400 hover:underline">
              Automation Center
            </Link>
          </div>
          {!data || data.automation_activity.length === 0 ? (
            <p className="text-xs text-slate-400 py-6 text-center">
              No workflow executions recorded yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.automation_activity.map((ex) => (
                <div
                  key={ex.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-white truncate">
                      Stage: {ex.current_stage}
                    </p>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      Trigger: {ex.trigger_source} • {formatDateShort(ex.started_at)}
                    </p>
                    {ex.error_message && (
                      <p className="text-[11px] text-rose-300 truncate mt-0.5">
                        {ex.error_message}
                      </p>
                    )}
                  </div>
                  <StatusBadge status={ex.status} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Upcoming Scheduled & AI Usage */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Upcoming Scheduled Videos</h3>
          {!data || data.upcoming_scheduled.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              No scheduled YouTube uploads. Approve and schedule videos in Publishing.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.upcoming_scheduled.map((s) => (
                <div
                  key={s.id}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between"
                >
                  <div>
                    <p className="text-xs font-medium text-white">{s.project_name}</p>
                    <p className="text-[11px] text-slate-400">
                      {s.channel_name} • {formatDateShort(s.scheduled_publish_at)} ({s.visibility})
                    </p>
                  </div>
                  <StatusBadge status={s.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <div className="flex items-center gap-2 mb-4">
            <Cpu className="w-4 h-4 text-violet-400" />
            <h3 className="text-sm font-semibold text-white">AI & API Usage ({days}d)</h3>
          </div>
          {!data || data.ai_usage.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              No AI or research API usage logged in this period yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.ai_usage.map((u) => (
                <div
                  key={u.provider}
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs"
                >
                  <div>
                    <p className="font-medium text-white">{u.provider}</p>
                    <p className="text-[11px] text-slate-400">
                      In: {u.tokens_input.toLocaleString()} • Out: {u.tokens_output.toLocaleString()} • Units: {Number(u.units).toLocaleString()}
                    </p>
                  </div>
                  <span className="font-mono text-cyan-300">
                    \${Number(u.estimated_cost_usd || 0).toFixed(4)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
