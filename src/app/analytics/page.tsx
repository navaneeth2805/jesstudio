'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { BarChart3, Tv, AlertCircle } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';

interface AnalyticsResponse {
  automation_analytics: {
    total_projects: number;
    completed_projects: number;
    failed_projects: number;
    average_production_seconds: number | null;
    total_renders: number;
    completed_renders: number;
    publishing_success_rate: number | null;
    usage_by_provider: Array<{ provider: string; units: string; cost_usd: string }>;
  };
  youtube_analytics: {
    connected: boolean;
    metrics?: {
      views: number;
      estimatedMinutesWatched: number;
      subscribersGained: number;
      averageViewDuration: number;
      rows: Array<{ date: string; views: number; watchMinutes: number; subscribersGained: number }>;
    };
    error?: string;
  };
  connected_channels: Array<{ id: string; channel_name: string; oauth_connected: boolean }>;
}

export default function AnalyticsPage() {
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [channelId, setChannelId] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = channelId ? `?channelId=${channelId}` : '';
    fetch(`/api/analytics${qs}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setData(d);
      })
      .finally(() => setLoading(false));
  }, [channelId]);

  const auto = data?.automation_analytics;
  const yt = data?.youtube_analytics;

  return (
    <AppShell
      title="Analytics Dashboard"
      subtitle="Real YouTube Analytics API metrics (when authorized) and live WF-13 automation telemetry."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <BarChart3 className="w-4 h-4 text-cyan-400" />
          <span>Channel Scope</span>
        </div>
        <select
          value={channelId}
          onChange={(e) => setChannelId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs"
        >
          <option value="">First Connected Channel</option>
          {(data?.connected_channels || []).map((c) => (
            <option key={c.id} value={c.id}>
              {c.channel_name} ({c.oauth_connected ? 'OAuth Connected' : 'Not Connected'})
            </option>
          ))}
        </select>
      </div>

      {/* Automation Analytics */}
      <h2 className="text-sm font-semibold text-white mb-3">Automation Analytics</h2>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-400">Total Projects</p>
          <p className="text-2xl font-bold text-white mt-1">{loading ? '—' : auto?.total_projects ?? 0}</p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-400">Completed / Failed</p>
          <p className="text-2xl font-bold text-white mt-1">
            {loading ? '—' : `${auto?.completed_projects ?? 0} / ${auto?.failed_projects ?? 0}`}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-400">Avg Production Time</p>
          <p className="text-2xl font-bold text-white mt-1">
            {auto?.average_production_seconds !== null && auto?.average_production_seconds !== undefined
              ? `${auto.average_production_seconds}s`
              : 'N/A'}
          </p>
        </div>
        <div className="glass-card rounded-2xl p-4">
          <p className="text-xs text-slate-400">Publish Success Rate</p>
          <p className="text-2xl font-bold text-white mt-1">
            {auto?.publishing_success_rate !== null && auto?.publishing_success_rate !== undefined
              ? `${auto.publishing_success_rate}%`
              : 'N/A'}
          </p>
        </div>
      </div>

      {/* YouTube Channel Analytics */}
      <h2 className="text-sm font-semibold text-white mb-3">YouTube Channel Analytics (28 Days)</h2>
      {!yt || !yt.connected ? (
        <div className="glass-card rounded-2xl p-8 text-center space-y-3">
          <Tv className="w-10 h-10 text-slate-500 mx-auto" />
          <p className="text-sm font-semibold text-white">YouTube Analytics Not Connected</p>
          <p className="text-xs text-slate-400 max-w-lg mx-auto">
            {yt?.error ||
              'Connect a YouTube channel via Google OAuth 2.0 with YouTube Analytics permissions to view real views, watch time, and subscriber metrics. No fabricated metrics are displayed.'}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <Link href="/channels" className="btn-gradient px-4 py-2 rounded-xl text-xs">
              Connect Channel
            </Link>
            <Link href="/integrations" className="btn-glass px-4 py-2 rounded-xl text-xs">
              Configure Google OAuth
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Views</p>
              <p className="text-2xl font-bold text-white mt-1">{yt.metrics?.views.toLocaleString()}</p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Watch Time (min)</p>
              <p className="text-2xl font-bold text-white mt-1">
                {yt.metrics?.estimatedMinutesWatched.toLocaleString()}
              </p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Subscribers Gained</p>
              <p className="text-2xl font-bold text-white mt-1">
                {yt.metrics?.subscribersGained.toLocaleString()}
              </p>
            </div>
            <div className="glass-card rounded-2xl p-4">
              <p className="text-xs text-slate-400">Avg View Duration</p>
              <p className="text-2xl font-bold text-white mt-1">{yt.metrics?.averageViewDuration}s</p>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-5">
            <h3 className="text-sm font-semibold text-white mb-4">Daily Views & Watch Time</h3>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={yt.metrics?.rows || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                  <XAxis dataKey="date" tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#101729',
                      border: '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      fontSize: '12px',
                    }}
                  />
                  <Area type="monotone" dataKey="views" stroke="#8B5CF6" fill="#8B5CF6" fillOpacity={0.25} />
                  <Area type="monotone" dataKey="watchMinutes" stroke="#06B6D4" fill="#06B6D4" fillOpacity={0.2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Provider Usage Table */}
      <div className="glass-card rounded-2xl p-5 mt-6">
        <h3 className="text-sm font-semibold text-white mb-3">Provider Usage Breakdown</h3>
        {!auto || auto.usage_by_provider.length === 0 ? (
          <p className="text-xs text-slate-400 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5" /> No API usage recorded yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {auto.usage_by_provider.map((u) => (
              <div key={u.provider} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
                <p className="font-semibold text-white">{u.provider}</p>
                <p className="text-slate-400 mt-1">
                  Units: {Number(u.units).toLocaleString()} • Est. Cost: \${Number(u.cost_usd || 0).toFixed(4)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
