'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Download, RefreshCw, Save } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function SubtitlesContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [sub, setSub] = useState<Record<string, unknown> | null>(null);
  const [srt, setSrt] = useState('');
  const [vtt, setVtt] = useState('');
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

  const loadSub = useCallback(async () => {
    if (!projectId) return;
    const res = await fetch(`/api/subtitles?projectId=${projectId}`);
    if (res.ok) {
      const d = await res.json();
      setSub(d.subtitle || null);
      setSrt(d.subtitle?.srt_content || '');
      setVtt(d.subtitle?.vtt_content || '');
    }
  }, [projectId]);

  useEffect(() => {
    loadSub();
  }, [loadSub]);

  async function regenerate() {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/subtitles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId }),
      });
      if (res.ok) {
        pushToast('Subtitles Regenerated', undefined, 'success');
        loadSub();
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveEdits() {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/subtitles', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, srt_content: srt, vtt_content: vtt }),
      });
      if (res.ok) pushToast('Subtitles Saved', undefined, 'success');
    } finally {
      setBusy(false);
    }
  }

  function downloadFile(content: string, filename: string) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell
      title="Subtitles & Transcripts"
      subtitle="Download SRT, VTT, full transcripts, and estimated chapter markers."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.project_name}</option>
            ))}
          </select>
          <StatusBadge status={String(sub?.timing_source || 'ESTIMATED_FROM_SCRIPT')} />
        </div>

        <div className="flex flex-wrap gap-2">
          <button onClick={regenerate} disabled={busy} className="btn-glass px-3 py-2 rounded-xl text-xs flex items-center gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" /> Regenerate
          </button>
          <button onClick={saveEdits} disabled={busy} className="btn-gradient px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> Save
          </button>
          <button onClick={() => downloadFile(srt, 'subtitles.srt')} disabled={!srt} className="btn-glass px-3 py-2 rounded-xl text-xs flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> .SRT
          </button>
          <button onClick={() => downloadFile(vtt, 'subtitles.vtt')} disabled={!vtt} className="btn-glass px-3 py-2 rounded-xl text-xs flex items-center gap-1">
            <Download className="w-3.5 h-3.5" /> .VTT
          </button>
        </div>
      </div>

      {Boolean(sub?.note) && (
        <div className="glass-card rounded-xl p-3.5 mb-5 text-xs text-amber-200 border-amber-500/30 bg-amber-500/10">
          {String(sub?.note)}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-2">SRT Subtitles</h3>
          <textarea
            rows={16}
            value={srt}
            onChange={(e) => setSrt(e.target.value)}
            className="w-full glass-input rounded-xl p-3 text-xs font-mono"
          />
        </div>
        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-2">WebVTT Subtitles</h3>
          <textarea
            rows={16}
            value={vtt}
            onChange={(e) => setVtt(e.target.value)}
            className="w-full glass-input rounded-xl p-3 text-xs font-mono"
          />
        </div>
      </div>
    </AppShell>
  );
}

export default function SubtitlesPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <SubtitlesContent />
    </Suspense>
  );
}
