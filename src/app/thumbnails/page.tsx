'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Upload, CheckCircle2 } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function ThumbnailsContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [thumbnails, setThumbnails] = useState<Array<Record<string, unknown>>>([]);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.projects || [];
        setProjects(list);
        if (!projectId && list.length > 0) setProjectId(list[0].id);
      });
  }, [projectId]);

  const loadThumbs = useCallback(async () => {
    if (!projectId) return;
    const res = await fetch(`/api/thumbnails?projectId=${projectId}`);
    if (res.ok) {
      const d = await res.json();
      setThumbnails(d.thumbnails || []);
    }
  }, [projectId]);

  useEffect(() => {
    loadThumbs();
  }, [loadThumbs]);

  async function generateThumb(thumbnailId: string) {
    setBusyId(thumbnailId);
    try {
      const res = await fetch('/api/thumbnails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', thumbnailId }),
      });
      const d = await res.json();
      if (!res.ok) pushToast('Image Generation Failed', d.error, 'error');
      else pushToast('Thumbnail Generated', undefined, 'success');
      loadThumbs();
    } finally {
      setBusyId('');
    }
  }

  async function selectThumb(thumbnailId: string) {
    await fetch('/api/thumbnails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'select', thumbnailId }),
    });
    pushToast('Final Thumbnail Selected', undefined, 'success');
    loadThumbs();
  }

  async function saveText(thumbnailId: string, mainText: string) {
    await fetch('/api/thumbnails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'edit', thumbnailId, main_text: mainText }),
    });
    pushToast('Thumbnail Text Updated', undefined, 'info');
  }

  async function uploadCustom(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('projectId', projectId);
    const res = await fetch('/api/thumbnails', { method: 'POST', body: fd });
    const d = await res.json();
    if (!res.ok) pushToast('Upload Failed', d.error, 'error');
    else {
      pushToast('Custom Thumbnail Uploaded & Selected', undefined, 'success');
      loadThumbs();
    }
  }

  return (
    <AppShell
      title="Thumbnail Studio"
      subtitle="Generate 16:9 YouTube thumbnails from WF-13 concepts or upload custom artwork."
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

        <label className="btn-glass px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer">
          <Upload className="w-3.5 h-3.5" /> Upload Custom Thumbnail
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) uploadCustom(f);
            }}
          />
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {thumbnails.map((th, idx) => (
          <div
            key={String(th.id)}
            className={`glass-card rounded-2xl p-5 space-y-3 ${
              th.is_selected ? 'border-emerald-400/60' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">{String(th.concept_name)}</span>
              <StatusBadge status={String(th.generation_status)} />
            </div>

            {th.image_url ? (
              <img
                src={String(th.image_url)}
                alt={String(th.concept_name)}
                className="w-full aspect-video rounded-xl object-cover border border-white/10"
              />
            ) : (
              <div className="aspect-video rounded-xl bg-[#101729] border border-white/10 flex items-center justify-center text-center p-4">
                <p className="text-xs text-slate-400">Prompt Ready (Image Not Generated)</p>
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Main Overlay Text</label>
              <div className="flex gap-2">
                <input
                  value={String(th.main_text || '')}
                  onChange={(e) => {
                    const next = [...thumbnails];
                    next[idx] = { ...th, main_text: e.target.value };
                    setThumbnails(next);
                  }}
                  className="flex-1 glass-input rounded-lg px-2.5 py-1.5 text-xs"
                />
                <button
                  onClick={() => saveText(String(th.id), String(th.main_text || ''))}
                  className="btn-glass px-2.5 py-1.5 rounded-lg text-[11px]"
                >
                  Save
                </button>
              </div>
            </div>

            <p className="text-[11px] text-slate-400 line-clamp-3">{String(th.image_prompt || '')}</p>

            <div className="flex gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => generateThumb(String(th.id))}
                disabled={busyId === th.id}
                className="btn-gradient px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                {busyId === th.id ? 'Generating...' : 'Generate Image'}
              </button>
              <button
                onClick={() => selectThumb(String(th.id))}
                className={`px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 ml-auto ${
                  th.is_selected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'btn-glass'
                }`}
              >
                <CheckCircle2 className="w-3 h-3" />
                {th.is_selected ? 'Selected' : 'Select Final'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

export default function ThumbnailsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <ThumbnailsContent />
    </Suspense>
  );
}
