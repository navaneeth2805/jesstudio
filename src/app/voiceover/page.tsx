'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Mic, Upload, Download } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';

function VoiceoverContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [vo, setVo] = useState<Record<string, unknown> | null>(null);
  const [provider, setProvider] = useState('OPENAI');
  const [voice, setVoice] = useState('alloy');
  const [speed, setSpeed] = useState(1.0);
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

  const loadVo = useCallback(async () => {
    if (!projectId) return;
    const res = await fetch(`/api/voiceover?projectId=${projectId}`);
    if (res.ok) {
      const d = await res.json();
      setVo(d.voiceover || null);
    }
  }, [projectId]);

  useEffect(() => {
    loadVo();
  }, [loadVo]);

  async function generate() {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/voiceover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          voiceoverId: vo?.id,
          provider,
          voice,
          speed,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('Voiceover Failed', d.error, 'error');
      } else {
        pushToast('Voiceover Generated', `Audio ready via ${d.provider}`, 'success');
      }
      loadVo();
    } finally {
      setBusy(false);
    }
  }

  async function uploadNarration(file: File) {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('projectId', projectId);
    if (vo?.id) fd.append('voiceoverId', String(vo.id));
    const res = await fetch('/api/voiceover', { method: 'POST', body: fd });
    const d = await res.json();
    if (!res.ok) pushToast('Upload Failed', d.error, 'error');
    else {
      pushToast('Narration Uploaded', undefined, 'success');
      loadVo();
    }
  }

  return (
    <AppShell
      title="AI Voiceover Studio"
      subtitle="Generate narration from approved scripts or upload custom recordings."
    >
      <div className="glass-card rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
            className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
          >
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.project_name}</option>
            ))}
          </select>
          <StatusBadge status={String(vo?.audio_status || 'NOT_GENERATED')} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-slate-300 mb-1">TTS Provider</label>
            <select
              value={provider}
              onChange={(e) => setProvider(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            >
              <option value="OPENAI">OpenAI TTS</option>
              <option value="ELEVENLABS">ElevenLabs</option>
              <option value="CUSTOM_HTTP">Custom HTTPS TTS</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Voice / Voice ID</label>
            <input
              value={voice}
              onChange={(e) => setVoice(e.target.value)}
              placeholder="alloy, nova, echo, shimmer..."
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Speech Speed ({speed}x)</label>
            <input
              type="range"
              min="0.75"
              max="1.5"
              step="0.05"
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              className="w-full mt-2"
            />
          </div>
        </div>

        {Boolean(vo?.recommended_voice_profile) && (
          <p className="text-xs text-slate-300 bg-white/[0.03] p-3 rounded-xl border border-white/10">
            Recommended Profile: {String(vo?.recommended_voice_profile)} • Tone: {String(vo?.tone || '')}
          </p>
        )}

        {Boolean(vo?.error_message) && (
          <p className="text-xs text-rose-300 bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">
            {String(vo?.error_message)}
          </p>
        )}

        {Boolean(vo?.audio_url) && (
          <div className="p-4 rounded-xl bg-white/[0.04] border border-white/10 space-y-2">
            <audio controls src={String(vo?.audio_url)} className="w-full" />
            <a
              href={String(vo?.audio_url)}
              download
              className="inline-flex items-center gap-1.5 text-xs text-cyan-400 hover:underline"
            >
              <Download className="w-3.5 h-3.5" /> Download Voiceover Audio
            </a>
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <button onClick={generate} disabled={busy || !projectId} className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5">
            <Mic className="w-3.5 h-3.5" /> {busy ? 'Synthesizing...' : 'Generate AI Voiceover'}
          </button>
          <label className="btn-glass px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5 cursor-pointer">
            <Upload className="w-3.5 h-3.5" /> Upload Custom Narration
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadNarration(f);
              }}
            />
          </label>
        </div>
      </div>
    </AppShell>
  );
}

export default function VoiceoverPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <VoiceoverContent />
    </Suspense>
  );
}
