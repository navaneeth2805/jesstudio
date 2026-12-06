'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Film, Play, AlertTriangle } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function EditorContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [aspectRatio, setAspectRatio] = useState<'16:9' | '9:16' | '1:1'>('16:9');
  const [resolution, setResolution] = useState<'720p' | '1080p' | '4K'>('1080p');
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [ffmpegStatus, setFfmpegStatus] = useState<{ available: boolean; version?: string; error?: string } | null>(null);
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [bundle, setBundle] = useState<Record<string, unknown> | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.projects || [];
        setProjects(list);
        if (!projectId && list.length > 0) setProjectId(list[0].id);
      });
  }, [projectId]);

  const loadData = useCallback(async () => {
    if (!projectId) return;
    const [rRes, pRes] = await Promise.all([
      fetch(`/api/render?projectId=${projectId}`),
      fetch(`/api/projects/${projectId}`),
    ]);
    if (rRes.ok) {
      const d = await rRes.json();
      setFfmpegStatus(d.ffmpeg);
      setJobs(d.jobs || []);
    }
    if (pRes.ok) setBundle(await pRes.json());
  }, [projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function startRender() {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/render', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, aspectRatio, resolution, includeSubtitles }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('Render Stopped', d.error, 'error');
      } else {
        pushToast('Render Job Status', d.message, 'success');
      }
      loadData();
    } finally {
      setBusy(false);
    }
  }

  const project = (bundle?.project || {}) as Record<string, unknown>;
  const scenes = (bundle?.storyboard as Array<Record<string, unknown>>) || [];

  return (
    <AppShell
      title="Video Production & Rendering Workspace"
      subtitle="Assemble approved scenes, voiceover, and subtitles using FFmpeg or your configured HTTPS render service."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.project_name}</option>
          ))}
        </select>

        {ffmpegStatus && (
          <div className="flex items-center gap-2 text-xs">
            <StatusBadge status={ffmpegStatus.available ? 'CONNECTED' : 'NOT_CONNECTED'} />
            <span className="text-slate-400">
              {ffmpegStatus.available ? ffmpegStatus.version : 'Local FFmpeg not detected'}
            </span>
          </div>
        )}
      </div>

      {ffmpegStatus && !ffmpegStatus.available && (
        <div className="glass-card rounded-2xl p-4 mb-6 border-amber-500/30 bg-amber-500/10 flex items-start gap-3 text-xs text-amber-200">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Local FFmpeg Binary Not Detected</p>
            <p className="mt-0.5 opacity-90">{ffmpegStatus.error}</p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <div className="lg:col-span-2 glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Video Preview</h3>
          {project.rendered_video_url ? (
            <video controls src={String(project.rendered_video_url)} className="w-full rounded-xl aspect-video bg-black" />
          ) : (
            <div className="aspect-video rounded-xl bg-[#101729] border border-white/10 flex flex-col items-center justify-center text-center p-6">
              <Film className="w-10 h-10 text-slate-500 mb-2" />
              <p className="text-xs font-medium text-slate-300">No rendered video yet</p>
              <p className="text-[11px] text-slate-400 mt-1">
                A playable video URL will appear here only after FFmpeg or your render service completes rendering.
              </p>
            </div>
          )}
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Export Settings</h3>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Aspect Ratio</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '16:9' | '9:16' | '1:1')}
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            >
              <option value="16:9">16:9 (YouTube Standard)</option>
              <option value="9:16">9:16 (YouTube Shorts)</option>
              <option value="1:1">1:1 (Square)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Resolution</label>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as '720p' | '1080p' | '4K')}
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            >
              <option value="720p">720p HD</option>
              <option value="1080p">1080p Full HD</option>
              <option value="4K">4K UHD (provider dependent)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={includeSubtitles}
              onChange={(e) => setIncludeSubtitles(e.target.checked)}
            />
            Include SRT Subtitle Track
          </label>
          <button
            onClick={startRender}
            disabled={busy || !projectId}
            className="w-full btn-gradient py-2.5 rounded-xl text-xs flex items-center justify-center gap-1.5"
          >
            <Play className="w-3.5 h-3.5" /> {busy ? 'Submitting Render...' : 'Render Final Video'}
          </button>
        </div>
      </div>

      {/* Multi-track Timeline Overview */}
      <div className="glass-card rounded-2xl p-5 mb-6">
        <h3 className="text-sm font-semibold text-white mb-3">
          Scene Timeline ({scenes.length} Scenes)
        </h3>
        <div className="flex gap-2 overflow-x-auto pb-2">
          {scenes.map((sc) => (
            <div
              key={String(sc.id)}
              className="min-w-[180px] p-3 rounded-xl bg-white/[0.04] border border-white/10 shrink-0"
            >
              <p className="text-[11px] font-mono text-cyan-300">
                S{String(sc.scene_number)} • {String(sc.start_time)}–{String(sc.end_time)}
              </p>
              <p className="text-xs text-white mt-1 line-clamp-2">{String(sc.narration)}</p>
              <p className="text-[10px] text-slate-400 mt-1">{String(sc.asset_type)} • {String(sc.transition)}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Render Jobs History */}
      <div className="glass-card rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-white mb-3">Render Jobs</h3>
        {jobs.length === 0 ? (
          <p className="text-xs text-slate-400">No render jobs submitted yet.</p>
        ) : (
          <div className="space-y-2">
            {jobs.map((j) => (
              <div key={String(j.id)} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs">
                <div>
                  <span className="font-medium text-white">{String(j.provider)}</span>
                  <span className="text-slate-400 ml-2">
                    {String(j.aspect_ratio)} • {String(j.resolution)} • {String(j.progress_pct)}%
                  </span>
                  {Boolean(j.error_message) && (
                    <p className="text-[11px] text-rose-300 mt-0.5">{String(j.error_message)}</p>
                  )}
                </div>
                <StatusBadge status={String(j.status)} />
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function EditorPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <EditorContent />
    </Suspense>
  );
}
