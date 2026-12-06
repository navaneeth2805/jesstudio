'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Sparkles, Upload } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function AssetsContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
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

  const loadAssets = useCallback(async () => {
    if (!projectId) return;
    const res = await fetch(`/api/assets?projectId=${projectId}`);
    if (res.ok) {
      const d = await res.json();
      setAssets(d.assets || []);
    }
  }, [projectId]);

  useEffect(() => {
    loadAssets();
  }, [loadAssets]);

  async function generateAsset(assetId: string, mode: 'image' | 'video') {
    setBusyId(assetId);
    try {
      const res = await fetch('/api/assets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assetId, mode }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('Generation Failed', d.error || 'Provider not configured.', 'error');
      } else {
        pushToast('Asset Updated', `Status: ${d.status}`, 'success');
      }
      loadAssets();
    } finally {
      setBusyId('');
    }
  }

  async function uploadCustom(assetId: string, file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('projectId', projectId);
    fd.append('assetId', assetId);
    const res = await fetch('/api/assets', { method: 'POST', body: fd });
    const d = await res.json();
    if (!res.ok) {
      pushToast('Upload Failed', d.error, 'error');
    } else {
      pushToast('Media Uploaded', undefined, 'success');
      loadAssets();
    }
  }

  return (
    <AppShell
      title="AI Asset Generation Center"
      subtitle="Clearly distinguishes PROMPT_ONLY_NOT_GENERATED from actual GENERATED media assets."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex items-center justify-between gap-3">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.project_name}</option>
          ))}
        </select>
        <span className="text-xs text-slate-400">
          {assets.filter((a) => a.generation_status === 'GENERATED').length} / {assets.length} generated
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {assets.map((a) => (
          <div key={String(a.id)} className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono text-cyan-300">
                {String(a.asset_code)} • Scene {String(a.scene_number)} • {String(a.asset_type)}
              </span>
              <StatusBadge status={String(a.generation_status)} />
            </div>

            {a.generation_status === 'GENERATED' && Boolean(a.asset_url) && (
              <div className="rounded-xl overflow-hidden border border-white/10 bg-black/40 aspect-video flex items-center justify-center">
                {String(a.asset_url).match(/\.(mp4|webm)$/i) ? (
                  <video controls src={String(a.asset_url)} className="w-full h-full object-cover" />
                ) : (
                  <img src={String(a.asset_url)} alt={String(a.asset_code)} className="w-full h-full object-cover" />
                )}
              </div>
            )}

            <p className="text-xs text-slate-300">{String(a.prompt)}</p>
            <p className="text-[11px] text-slate-400">
              Provider: {String(a.provider)} • License: {String(a.license_info)}
            </p>
            {Boolean(a.error_message) && (
              <p className="text-[11px] text-rose-300">{String(a.error_message)}</p>
            )}

            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
              <button
                onClick={() => generateAsset(String(a.id), 'image')}
                disabled={busyId === a.id}
                className="btn-gradient px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                {busyId === a.id ? 'Working...' : 'Generate Image'}
              </button>
              <button
                onClick={() => generateAsset(String(a.id), 'video')}
                disabled={busyId === a.id}
                className="btn-glass px-3 py-1.5 rounded-lg text-xs"
              >
                Generate Video Clip
              </button>
              <label className="btn-glass px-3 py-1.5 rounded-lg text-xs flex items-center gap-1 cursor-pointer ml-auto">
                <Upload className="w-3 h-3" /> Upload Media
                <input
                  type="file"
                  accept="image/*,video/mp4,video/webm"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) uploadCustom(String(a.id), f);
                  }}
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}

export default function AssetsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <AssetsContent />
    </Suspense>
  );
}
