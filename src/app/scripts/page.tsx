'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Save, Wand2, CheckCircle2, History } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatSeconds } from '@/lib/utils';

function ScriptsContent() {
  const params = useSearchParams();
  const projectIdParam = params.get('projectId') || '';
  const { pushToast } = useToast();

  const [scripts, setScripts] = useState<Array<Record<string, unknown>>>([]);
  const [selectedId, setSelectedId] = useState('');
  const [title, setTitle] = useState('');
  const [markdown, setMarkdown] = useState('');
  const [tone, setTone] = useState('');
  const [language, setLanguage] = useState('English');
  const [rewritePrompt, setRewritePrompt] = useState('');
  const [versions, setVersions] = useState<Array<Record<string, unknown>>>([]);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadList = useCallback(async () => {
    const res = await fetch('/api/scripts');
    if (res.ok) {
      const d = await res.json();
      const rows = (d.scripts || []) as Array<Record<string, unknown>>;
      setScripts(rows);
      const match = projectIdParam
        ? rows.find((r) => r.project_id === projectIdParam)
        : rows[0];
      if (match) {
        setSelectedId(String(match.id));
        setTitle(String(match.title || ''));
        setMarkdown(String(match.markdown || ''));
        setTone(String(match.tone || ''));
        setLanguage(String(match.language || 'English'));
        setApproved(Boolean(match.approved));
      }
    }
  }, [projectIdParam]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  useEffect(() => {
    const cur = scripts.find((s) => s.id === selectedId);
    if (!cur) return;
    fetch(`/api/scripts?projectId=${cur.project_id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.versions) setVersions(d.versions);
      });
  }, [selectedId, scripts]);

  async function saveScript() {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/scripts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scriptId: selectedId,
          action: 'save',
          title,
          markdown,
          tone,
          language,
          change_note: 'Saved from Script Studio',
        }),
      });
      if (res.ok) {
        const d = await res.json();
        pushToast('Script Saved', `Version ${d.version} (${d.word_count} words)`, 'success');
        loadList();
      }
    } finally {
      setBusy(false);
    }
  }

  async function approveScript() {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/scripts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scriptId: selectedId, action: 'approve' }),
      });
      if (res.ok) {
        setApproved(true);
        pushToast('Script Approved', 'Ready for storyboard & audio.', 'success');
      }
    } finally {
      setBusy(false);
    }
  }

  async function aiRewrite() {
    if (!selectedId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/scripts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scriptId: selectedId,
          action: 'rewrite',
          tone,
          language,
          rewriteInstruction: rewritePrompt,
          selectedText: markdown,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('AI Rewrite Failed', d.error, 'error');
        return;
      }
      setMarkdown(d.rewritten);
      pushToast('Script Rewritten', 'Review changes and click Save Version.', 'success');
    } finally {
      setBusy(false);
    }
  }

  const wordCount = markdown.replace(/^#.*$/gm, '').replace(/\[S\d+\]/g, '').split(/\s+/).filter(Boolean).length;
  const estSecs = Math.round((wordCount / 150) * 60);

  return (
    <AppShell
      title="AI Script Studio"
      subtitle="Edit narration beats [S1..Sn], change tone or language, track versions, and approve scripts."
    >
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
        <div className="glass-card rounded-2xl p-4 space-y-2">
          <p className="text-xs font-semibold text-white mb-2">Project Scripts</p>
          {scripts.length === 0 ? (
            <p className="text-xs text-slate-400">No scripts yet.</p>
          ) : (
            scripts.map((s) => (
              <button
                key={String(s.id)}
                onClick={() => {
                  setSelectedId(String(s.id));
                  setTitle(String(s.title || ''));
                  setMarkdown(String(s.markdown || ''));
                  setTone(String(s.tone || ''));
                  setLanguage(String(s.language || 'English'));
                  setApproved(Boolean(s.approved));
                }}
                className={`w-full text-left p-3 rounded-xl border text-xs transition ${
                  selectedId === s.id
                    ? 'bg-violet-500/20 border-violet-400/50 text-white'
                    : 'bg-white/[0.02] border-white/10 text-slate-300'
                }`}
              >
                <p className="font-medium truncate">{String(s.project_name)}</p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  v{String(s.current_version)} • {String(s.word_count)} words
                </p>
              </button>
            ))
          )}

          {versions.length > 0 && (
            <div className="pt-4 border-t border-white/10">
              <p className="text-xs font-semibold text-white flex items-center gap-1.5 mb-2">
                <History className="w-3.5 h-3.5 text-cyan-400" /> Version History
              </p>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {versions.map((v) => (
                  <button
                    key={String(v.id)}
                    onClick={() => setMarkdown(String(v.markdown || ''))}
                    className="w-full text-left p-2 rounded-lg bg-white/[0.03] text-[11px] text-slate-300 hover:bg-white/[0.07]"
                  >
                    v{String(v.version_number)} — {String(v.change_note || 'Edit')}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="xl:col-span-3 glass-card rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <StatusBadge status={approved ? 'APPROVED' : 'SCRIPT_PENDING'} />
              <span className="text-xs text-slate-400">
                {wordCount} words • Est. {formatSeconds(estSecs)} @ 150 WPM
              </span>
            </div>
            <div className="flex gap-2">
              <button onClick={saveScript} disabled={busy || !selectedId} className="btn-glass px-4 py-2 rounded-xl text-xs flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Save Version
              </button>
              <button onClick={approveScript} disabled={busy || !selectedId} className="btn-gradient px-4 py-2 rounded-xl text-xs flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Script
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Script Title"
              className="md:col-span-1 glass-input rounded-xl px-3 py-2 text-xs"
            />
            <input
              value={tone}
              onChange={(e) => setTone(e.target.value)}
              placeholder="Tone"
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
            <input
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              placeholder="Language"
              className="glass-input rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <textarea
            rows={18}
            value={markdown}
            onChange={(e) => setMarkdown(e.target.value)}
            className="w-full glass-input rounded-xl p-4 text-xs font-mono leading-relaxed"
          />

          <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-white/10">
            <input
              value={rewritePrompt}
              onChange={(e) => setRewritePrompt(e.target.value)}
              placeholder="AI rewrite instruction (e.g., Make hook punchier and translate to Spanish)"
              className="flex-1 glass-input rounded-xl px-3 py-2 text-xs"
            />
            <button
              onClick={aiRewrite}
              disabled={busy || !selectedId}
              className="btn-glass px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 justify-center"
            >
              <Wand2 className="w-3.5 h-3.5 text-violet-400" /> AI Rewrite
            </button>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

export default function ScriptsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <ScriptsContent />
    </Suspense>
  );
}
