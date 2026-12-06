'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ShieldCheck,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Scissors,
  LayoutGrid,
  Tag,
  Smartphone,
  Captions,
  CheckSquare,
  Download,
  RefreshCw,
} from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

export default function ProjectDetailPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { pushToast } = useToast();
  const [bundle, setBundle] = useState<Record<string, unknown> | null>(null);
  const [tab, setTab] = useState('quality');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/projects/${projectId}`);
      if (res.ok) setBundle(await res.json());
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadBundle();
  }, [loadBundle]);

  async function rerunQuality() {
    setBusy(true);
    try {
      const res = await fetch('/api/quality', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      if (res.ok) {
        pushToast('Quality Checks Updated', undefined, 'success');
        loadBundle();
      }
    } finally {
      setBusy(false);
    }
  }

  async function requestPublishingApproval() {
    setBusy(true);
    try {
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_stage',
          projectId,
          stage: 'PUBLISHING_APPROVAL',
          notes: 'Submitted for explicit final publishing approval',
        }),
      });
      if (res.ok) {
        pushToast('Publishing Approval Requested', 'Review and approve in Approval Center.', 'success');
        loadBundle();
      }
    } finally {
      setBusy(false);
    }
  }

  function exportJsonPackage() {
    if (!bundle) return;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${(bundle.project as Record<string, string>)?.package_code || 'wf13-package'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading || !bundle) {
    return (
      <AppShell title="Project Workspace">
        <div className="glass-card rounded-2xl p-8 text-xs text-slate-400">
          {loading ? 'Loading project package...' : 'Project not found.'}
        </div>
      </AppShell>
    );
  }

  const project = bundle.project as Record<string, unknown>;
  const script = bundle.script as Record<string, unknown> | null;
  const storyboard = (bundle.storyboard as Array<Record<string, unknown>>) || [];
  const assets = (bundle.assets as Array<Record<string, unknown>>) || [];
  const voiceover = bundle.voiceover as Record<string, unknown> | null;
  const metadata = bundle.metadata as Record<string, unknown> | null;
  const thumbnails = (bundle.thumbnails as Array<Record<string, unknown>>) || [];
  const shorts = (bundle.shorts as Array<Record<string, unknown>>) || [];
  const subtitles = bundle.subtitles as Record<string, unknown> | null;
  const qualityChecks = (bundle.qualityChecks as Array<Record<string, unknown>>) || [];
  const sources = (bundle.sources as Array<Record<string, unknown>>) || [];

  const tabs = [
    { id: 'quality', label: 'Quality & Gate', icon: ShieldCheck },
    { id: 'script', label: 'Script', icon: FileText },
    { id: 'storyboard', label: `Storyboard (${storyboard.length})`, icon: Film },
    { id: 'assets', label: `Assets (${assets.length})`, icon: ImageIcon },
    { id: 'voiceover', label: 'Voiceover', icon: Mic },
    { id: 'thumbnails', label: `Thumbnails (${thumbnails.length})`, icon: LayoutGrid },
    { id: 'metadata', label: 'SEO Metadata', icon: Tag },
    { id: 'shorts', label: `Shorts (${shorts.length})`, icon: Smartphone },
    { id: 'subtitles', label: 'Subtitles', icon: Captions },
  ];

  return (
    <AppShell
      title={String(project.project_name)}
      subtitle={`${project.package_code} • ${project.channel_name} • ${project.content_type}`}
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={String(project.production_status)} />
          <StatusBadge status={String(project.quality_status)} />
          <StatusBadge status={String(project.upload_status)} />
          {Boolean(project.youtube_url) && (
            <a
              href={String(project.youtube_url)}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-cyan-400 hover:underline ml-2"
            >
              Watch on YouTube ↗
            </a>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button onClick={exportJsonPackage} className="btn-glass px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5">
            <Download className="w-3.5 h-3.5" /> Export JSON
          </button>
          <Link href={`/editor?projectId=${projectId}`} className="btn-glass px-3 py-1.5 rounded-xl text-xs flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5" /> Open Video Editor
          </Link>
          <button
            onClick={requestPublishingApproval}
            disabled={busy}
            className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs flex items-center gap-1.5"
          >
            <CheckSquare className="w-3.5 h-3.5" /> Request Final Publishing Approval
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1.5 mb-5">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5 transition ${
                tab === t.id
                  ? 'btn-gradient'
                  : 'btn-glass text-slate-300'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* QUALITY CONTROL TAB */}
      {tab === 'quality' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-white">
                Automated Quality Validation Dashboard
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Deterministic checks + heuristics flag risks for human review. They never prove factual claims are true.
              </p>
            </div>
            <button onClick={rerunQuality} disabled={busy} className="btn-glass px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5">
              <RefreshCw className="w-3.5 h-3.5" /> Re-run Checks
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {qualityChecks.map((qc) => (
              <div key={String(qc.id)} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-white uppercase tracking-wide">
                    {String(qc.check_name).replace(/_/g, ' ')}
                  </p>
                  <p className="text-xs text-slate-300/80 mt-1">{String(qc.detail)}</p>
                </div>
                <StatusBadge status={String(qc.status)} />
              </div>
            ))}
          </div>

          {sources.length > 0 && (
            <div className="pt-4 border-t border-white/10">
              <h3 className="text-xs font-semibold text-white mb-2">Research Sources ({sources.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {sources.slice(0, 8).map((s) => (
                  <a
                    key={String(s.id)}
                    href={String(s.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-cyan-300 hover:underline truncate"
                  >
                    [{String(s.source_ref)}] {String(s.title)}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* SCRIPT TAB */}
      {tab === 'script' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">
              {String(script?.title || 'Script')}
            </h2>
            <Link href={`/scripts?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Edit in Script Studio
            </Link>
          </div>
          <pre className="whitespace-pre-wrap text-xs text-slate-200 font-mono bg-black/30 p-4 rounded-xl border border-white/10 max-h-[520px] overflow-y-auto">
            {String(script?.markdown || 'No script generated yet.')}
          </pre>
        </div>
      )}

      {/* STORYBOARD TAB */}
      {tab === 'storyboard' && (
        <div className="glass-card rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-semibold text-white">Scene-by-Scene Storyboard</h2>
            <Link href={`/storyboards?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Edit Timeline
            </Link>
          </div>
          {storyboard.map((sc) => (
            <div key={String(sc.id)} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="flex justify-between text-xs text-cyan-300 font-medium">
                <span>Scene {String(sc.scene_number)} • {String(sc.section)} ({String(sc.start_time)}–{String(sc.end_time)})</span>
                <span>{String(sc.asset_type)} • {String(sc.transition)}</span>
              </div>
              <p className="text-xs text-slate-200 mt-1">{String(sc.narration)}</p>
              <p className="text-[11px] text-slate-400 mt-1">{String(sc.visual_description)}</p>
            </div>
          ))}
        </div>
      )}

      {/* ASSETS TAB */}
      {tab === 'assets' && (
        <div className="glass-card rounded-2xl p-6 space-y-3">
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-base font-semibold text-white">Asset Generation Center</h2>
            <Link href={`/assets?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Manage & Generate Assets
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {assets.map((a) => (
              <div key={String(a.id)} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-cyan-300">
                    {String(a.asset_code)} (Scene {String(a.scene_number)})
                  </span>
                  <StatusBadge status={String(a.generation_status)} />
                </div>
                <p className="text-[11px] text-slate-300 mt-2 line-clamp-2">{String(a.prompt)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* VOICEOVER TAB */}
      {tab === 'voiceover' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Voiceover Status</h2>
            <Link href={`/voiceover?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Open Voiceover Studio
            </Link>
          </div>
          <StatusBadge status={String(voiceover?.audio_status || 'NOT_GENERATED')} />
          {Boolean(voiceover?.audio_url) && (
            <audio controls src={String(voiceover?.audio_url)} className="w-full mt-3" />
          )}
          <p className="text-xs text-slate-300">
            Profile: {String(voiceover?.recommended_voice_profile || 'Not specified')} • Pace: {String(voiceover?.pace_wpm || 150)} WPM
          </p>
        </div>
      )}

      {/* THUMBNAILS TAB */}
      {tab === 'thumbnails' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Thumbnail Concepts</h2>
            <Link href={`/thumbnails?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Generate & Select Thumbnails
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {thumbnails.map((th) => (
              <div key={String(th.id)} className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-white">{String(th.concept_name)}</span>
                  <StatusBadge status={String(th.generation_status)} />
                </div>
                {Boolean(th.image_url) && (
                  <img src={String(th.image_url)} alt={String(th.concept_name)} className="rounded-lg mb-2 aspect-video object-cover" />
                )}
                <p className="text-xs text-cyan-300 font-bold">{String(th.main_text)}</p>
                <p className="text-[11px] text-slate-400 mt-1">{String(th.image_prompt)}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SEO METADATA TAB */}
      {tab === 'metadata' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">YouTube SEO Metadata</h2>
          <p className="text-sm text-cyan-300 font-medium">{String(metadata?.recommended_title || '')}</p>
          <pre className="whitespace-pre-wrap text-xs text-slate-300 bg-black/30 p-4 rounded-xl border border-white/10">
            {String(metadata?.description || '')}
          </pre>
        </div>
      )}

      {/* SHORTS TAB */}
      {tab === 'shorts' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Generated YouTube Shorts</h2>
            <Link href={`/shorts?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Edit Shorts
            </Link>
          </div>
          {shorts.map((sh) => (
            <div key={String(sh.id)} className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
              <p className="text-xs font-semibold text-white">{String(sh.title)} ({String(sh.est_seconds)}s)</p>
              <p className="text-xs text-slate-300 mt-1">{String(sh.script)}</p>
            </div>
          ))}
        </div>
      )}

      {/* SUBTITLES TAB */}
      {tab === 'subtitles' && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-white">Subtitles & Transcript</h2>
            <Link href={`/subtitles?projectId=${projectId}`} className="btn-gradient px-3.5 py-1.5 rounded-xl text-xs">
              Download SRT / VTT
            </Link>
          </div>
          <StatusBadge status={String(subtitles?.timing_source || 'ESTIMATED_FROM_SCRIPT')} />
          <pre className="whitespace-pre-wrap text-xs font-mono text-slate-300 bg-black/30 p-4 rounded-xl border border-white/10 max-h-96 overflow-y-auto">
            {String(subtitles?.srt_content || 'No subtitles generated yet.')}
          </pre>
        </div>
      )}
    </AppShell>
  );
}
