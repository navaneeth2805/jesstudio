'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Save, Smartphone } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function ShortsContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [shorts, setShorts] = useState<Array<Record<string, unknown>>>([]);
  const [savingId, setSavingId] = useState('');

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.projects || [];
        setProjects(list);
        if (!projectId && list.length > 0) setProjectId(list[0].id);
      });
  }, [projectId]);

  const loadShorts = useCallback(async () => {
    const qs = projectId ? `?projectId=${projectId}` : '';
    const res = await fetch(`/api/shorts${qs}`);
    if (res.ok) {
      const d = await res.json();
      setShorts(d.shorts || []);
    }
  }, [projectId]);

  useEffect(() => {
    loadShorts();
  }, [loadShorts]);

  async function saveShort(s: Record<string, unknown>) {
    setSavingId(String(s.id));
    try {
      const res = await fetch('/api/shorts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shortId: s.id,
          title: s.title,
          hook: s.hook,
          script: s.script,
          description: s.description,
          caption_text: s.caption_text,
          cta: s.cta,
        }),
      });
      if (res.ok) pushToast('Short Saved', String(s.short_code), 'success');
    } finally {
      setSavingId('');
    }
  }

  return (
    <AppShell
      title="YouTube Shorts Studio (9:16)"
      subtitle="Edit standalone Shorts repurposed from your long-form scripts."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex items-center justify-between">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.project_name}</option>
          ))}
        </select>
        <span className="text-xs text-slate-400">{shorts.length} Shorts</span>
      </div>

      {shorts.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center text-xs text-slate-400">
          <Smartphone className="w-8 h-8 text-violet-400 mx-auto mb-2" />
          No YouTube Shorts generated yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {shorts.map((s, idx) => (
            <div key={String(s.id)} className="glass-card rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono text-cyan-300">
                  {String(s.short_code)} • {String(s.est_seconds)}s
                </span>
                <StatusBadge status={String(s.status)} />
              </div>
              <input
                value={String(s.title || '')}
                onChange={(e) => {
                  const next = [...shorts];
                  next[idx] = { ...s, title: e.target.value };
                  setShorts(next);
                }}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs font-semibold"
                placeholder="Short Title (<=60 chars)"
              />
              <input
                value={String(s.hook || '')}
                onChange={(e) => {
                  const next = [...shorts];
                  next[idx] = { ...s, hook: e.target.value };
                  setShorts(next);
                }}
                className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                placeholder="Opening Hook"
              />
              <textarea
                rows={6}
                value={String(s.script || '')}
                onChange={(e) => {
                  const next = [...shorts];
                  next[idx] = { ...s, script: e.target.value };
                  setShorts(next);
                }}
                className="w-full glass-input rounded-xl p-3 text-xs"
              />
              <button
                onClick={() => saveShort(s)}
                disabled={savingId === s.id}
                className="w-full btn-gradient py-2 rounded-xl text-xs flex items-center justify-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {savingId === s.id ? 'Saving...' : 'Save Short'}
              </button>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}

export default function ShortsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <ShortsContent />
    </Suspense>
  );
}
