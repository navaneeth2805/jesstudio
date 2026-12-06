'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { ExternalLink, Bookmark, Sparkles, ArrowRight } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function ResearchContent() {
  const params = useSearchParams();
  const router = useRouter();
  const requestId = params.get('requestId') || '';
  const { pushToast } = useToast();
  const [ideas, setIdeas] = useState<Array<Record<string, unknown>>>([]);
  const [sources, setSources] = useState<Array<Record<string, unknown>>>([]);
  const [competitors, setCompetitors] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = requestId ? `?requestId=${encodeURIComponent(requestId)}` : '';
      const res = await fetch(`/api/ideas${qs}`);
      if (res.ok) {
        const d = await res.json();
        setIdeas(d.ideas || []);
        setSources(d.sources || []);
        setCompetitors(d.competitors || []);
      }
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleSaveIdea(id: string, current: boolean) {
    await fetch('/api/ideas', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ideaId: id, is_saved: !current }),
    });
    pushToast(!current ? 'Idea Saved' : 'Idea Unsaved', undefined, 'info');
    load();
  }

  return (
    <AppShell
      title="Research & Topic Discovery"
      subtitle="Brave Search sources, competitor references (no fabricated metrics), and 6-dimension scored ideas."
    >
      <div className="flex justify-end mb-5">
        <button
          onClick={() => router.push('/create-video')}
          className="btn-gradient px-4 py-2 rounded-xl text-xs flex items-center gap-1.5"
        >
          <Sparkles className="w-3.5 h-3.5" /> New Research Request
        </button>
      </div>

      {loading ? (
        <div className="glass-card rounded-2xl p-8 text-xs text-slate-400">Loading research...</div>
      ) : (
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <h2 className="text-base font-semibold text-white mb-4">
              Scored Video Ideas ({ideas.length})
            </h2>
            {ideas.length === 0 ? (
              <p className="text-xs text-slate-400">No ideas discovered yet. Run Topic Research in Create Video.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {ideas.map((idea) => (
                  <div key={String(idea.id)} className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-[10px] font-mono text-cyan-300">{String(idea.idea_code)}</span>
                        <h3 className="text-sm font-semibold text-white mt-0.5">{String(idea.topic)}</h3>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-bold text-white">{String(idea.score)}</span>
                        <span className="block text-[10px] text-slate-400">{String(idea.priority)}</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2 text-[11px]">
                      <StatusBadge status={String(idea.trend_status)} />
                      <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300">
                        {String(idea.search_intent)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300">
                        {String(idea.production_complexity)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2">{String(idea.trend_basis || '')}</p>
                    <div className="mt-3 flex items-center justify-between">
                      <button
                        onClick={() => toggleSaveIdea(String(idea.id), Boolean(idea.is_saved))}
                        className="btn-glass px-3 py-1 rounded-lg text-[11px] flex items-center gap-1"
                      >
                        <Bookmark className="w-3 h-3" />
                        {idea.is_saved ? 'Saved' : 'Save Idea'}
                      </button>
                      <button
                        onClick={() => router.push('/create-video')}
                        className="text-xs text-cyan-400 hover:underline flex items-center gap-1"
                      >
                        Produce Video <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="glass-card rounded-2xl p-6">
              <h2 className="text-sm font-semibold text-white mb-3">
                Verified HTTPS Sources ({sources.length})
              </h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {sources.map((s) => (
                  <a
                    key={String(s.id)}
                    href={String(s.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-3 rounded-xl bg-white/[0.03] border border-white/10 hover:border-cyan-400/40"
                  >
                    <div className="flex justify-between text-[11px] text-cyan-300">
                      <span>{String(s.source_ref)} • {String(s.query_kind)}</span>
                      <ExternalLink className="w-3 h-3" />
                    </div>
                    <p className="text-xs font-medium text-white mt-0.5">{String(s.title)}</p>
                    <p className="text-[11px] text-slate-400 line-clamp-2 mt-0.5">{String(s.snippet)}</p>
                  </a>
                ))}
              </div>
            </div>

            <div className="glass-card rounded-2xl p-6">
              <h2 className="text-sm font-semibold text-white mb-3">
                Competitor Video References ({competitors.length})
              </h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {competitors.map((c) => (
                  <a
                    key={String(c.id)}
                    href={String(c.url)}
                    target="_blank"
                    rel="noreferrer"
                    className="block p-3 rounded-xl bg-white/[0.03] border border-white/10"
                  >
                    <p className="text-xs font-medium text-white">{String(c.title)}</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Channel: {String(c.channel_name || 'N/A')} • Views:{' '}
                      {c.public_view_count !== null && c.public_view_count !== undefined
                        ? Number(c.public_view_count).toLocaleString()
                        : 'Not available'}
                    </p>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function ResearchPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <ResearchContent />
    </Suspense>
  );
}
