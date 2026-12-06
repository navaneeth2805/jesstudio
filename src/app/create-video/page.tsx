'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Sparkles,
  Search,
  Target,
  FileText,
  Film,
  Image as ImageIcon,
  Mic,
  Scissors,
  LayoutGrid,
  Tag,
  Smartphone,
  Captions,
  CheckCircle2,
  ArrowRight,
  ExternalLink,
  UploadCloud,
} from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import type {
  ContentStrategy,
  QualityReport,
  ResearchSourceItem,
  ScoredVideoIdea,
  ShortDraft,
  StoryboardScene,
  ThumbnailConcept,
} from '@/types/wf13';

const WIZARD_STEPS = [
  { id: 1, title: 'Video Request', icon: Sparkles },
  { id: 2, title: 'Topic Research', icon: Search },
  { id: 3, title: 'AI Strategy', icon: Target },
  { id: 4, title: 'Script Editor', icon: FileText },
  { id: 5, title: 'Storyboard', icon: Film },
  { id: 6, title: 'AI Assets', icon: ImageIcon },
  { id: 7, title: 'Voiceover', icon: Mic },
  { id: 8, title: 'Video Render', icon: Scissors },
  { id: 9, title: 'Thumbnails', icon: LayoutGrid },
  { id: 10, title: 'SEO Metadata', icon: Tag },
  { id: 11, title: 'YouTube Shorts', icon: Smartphone },
  { id: 12, title: 'Subtitles & QA', icon: Captions },
];

const CONTENT_TYPES = [
  'LONG_FORM',
  'YOUTUBE_SHORT',
  'EDUCATIONAL',
  'TUTORIAL',
  'PRODUCT_REVIEW',
  'EXPLAINER',
  'DOCUMENTARY',
  'STORYTELLING',
  'NEWS_COMMENTARY',
  'LISTICLE',
];

interface ChannelOption {
  id: string;
  channel_code: string;
  channel_name: string;
  preferred_language: string;
  target_country: string;
  target_audience: string;
  default_video_style: string;
}

export default function CreateVideoWorkspacePage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [step, setStep] = useState(1);
  const [busy, setBusy] = useState(false);
  const [channels, setChannels] = useState<ChannelOption[]>([]);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Step 1 form
  const [form, setForm] = useState({
    channel_id: '',
    topic: '',
    primary_keyword: '',
    content_type: 'LONG_FORM',
    target_duration_minutes: 8,
    language: 'English',
    target_audience: '',
    video_style: 'FACELESS',
    tone: 'Clear, authoritative, and engaging',
    target_country: 'United States',
    cta: 'Subscribe for weekly deep dives',
    publishing_mode: 'DRAFT',
    generate_shorts: true,
    discovery_only: false,
    engine: 'WF13_NATIVE',
  });

  // Pipeline state across steps
  const [requestId, setRequestId] = useState<string>('');
  const [projectId, setProjectId] = useState<string>('');
  const [sources, setSources] = useState<ResearchSourceItem[]>([]);
  const [ideas, setIdeas] = useState<ScoredVideoIdea[]>([]);
  const [selectedIdeaTopic, setSelectedIdeaTopic] = useState<string>('');
  const [strategy, setStrategy] = useState<ContentStrategy | null>(null);
  const [scriptId, setScriptId] = useState<string>('');
  const [scriptMarkdown, setScriptMarkdown] = useState<string>('');
  const [scriptTitle, setScriptTitle] = useState<string>('');
  const [storyboard, setStoryboard] = useState<StoryboardScene[]>([]);
  const [assets, setAssets] = useState<Array<Record<string, unknown>>>([]);
  const [voiceover, setVoiceover] = useState<Record<string, unknown> | null>(null);
  const [thumbnails, setThumbnails] = useState<Array<ThumbnailConcept & { id?: string }>>([]);
  const [metadata, setMetadata] = useState<Record<string, unknown> | null>(null);
  const [shorts, setShorts] = useState<ShortDraft[]>([]);
  const [subtitles, setSubtitles] = useState<Record<string, unknown> | null>(null);
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [renderJobs, setRenderJobs] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    fetch('/api/channels')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list: ChannelOption[] = d?.channels || [];
        setChannels(list);
        if (list.length > 0) {
          const ch = list[0];
          setForm((prev) => ({
            ...prev,
            channel_id: ch.id,
            language: ch.preferred_language || 'English',
            target_country: ch.target_country || 'United States',
            target_audience: ch.target_audience || '',
            video_style: ch.default_video_style || 'FACELESS',
          }));
        }
      });
  }, []);

  async function refreshProjectBundle(pid: string) {
    const res = await fetch(`/api/projects/${pid}`);
    if (!res.ok) return;
    const d = await res.json();
    if (d.script) {
      setScriptId(d.script.id);
      setScriptMarkdown(d.script.markdown || '');
      setScriptTitle(d.script.title || '');
    }
    setStoryboard(d.storyboard || []);
    setAssets(d.assets || []);
    setVoiceover(d.voiceover || null);
    setThumbnails(d.thumbnails || []);
    setMetadata(d.metadata || null);
    setShorts(d.shorts || []);
    setSubtitles(d.subtitles || null);
    setRenderJobs(d.renderJobs || []);
    if (Array.isArray(d.qualityChecks) && d.qualityChecks.length > 0) {
      const checks = d.qualityChecks.map((q: Record<string, string>) => ({
        check: q.check_name,
        status: q.status,
        detail: q.detail,
      }));
      setQuality({
        overall: d.qualityChecks[0].overall_status,
        checks,
        counts: {
          pass: checks.filter((x: { status: string }) => x.status === 'PASS').length,
          warn: checks.filter((x: { status: string }) => x.status === 'WARN').length,
          fail: checks.filter((x: { status: string }) => x.status === 'FAIL').length,
        },
        note: 'Deterministic checks plus heuristics.',
      });
    }
  }

  function validateDuration(): string | null {
    const dur = Number(form.target_duration_minutes);
    if (form.content_type === 'YOUTUBE_SHORT') {
      if (!(dur >= 0.25 && dur <= 3)) {
        return 'YouTube Shorts duration must be between 0.25 and 3 minutes.';
      }
    } else if (!(dur >= 2 && dur <= 30)) {
      return 'Long-form and standard video duration must be between 2 and 30 minutes.';
    }
    return null;
  }

  // Run Full WF-13 Pipeline in one click
  async function handleRunFullPipeline() {
    const durErr = validateDuration();
    if (durErr) {
      pushToast('Duration Validation', durErr, 'warning');
      return;
    }
    if (!form.channel_id) {
      pushToast('Select a Channel', 'Create or select a YouTube channel first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/wf13/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        pushToast('WF-13 Execution Failed', json.error || 'Check Integrations.', 'error');
        return;
      }
      if (json.projectId) {
        pushToast('WF-13 Complete', `Generated package ${json.packageCode}`, 'success');
        router.push(`/projects/${json.projectId}`);
      } else {
        pushToast('Discovery Ideas Ready', `Request ${json.requestCode}`, 'success');
        router.push(`/research?requestId=${json.requestId}`);
      }
    } finally {
      setBusy(false);
    }
  }

  // Step 1 -> Step 2: Run Brave Research + 4 Scored Ideas + Strategy
  async function handleStartResearch() {
    const durErr = validateDuration();
    if (durErr) {
      pushToast('Duration Validation', durErr, 'warning');
      return;
    }
    if (!form.channel_id) {
      pushToast('Channel Required', 'Add a channel in Channels first.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/wf13/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'research_and_ideas', ...form }),
      });
      const json = await res.json();
      if (!res.ok) {
        pushToast('Research Error', json.error || 'Ensure Brave Search and AI keys are connected.', 'error');
        return;
      }
      setRequestId(json.requestId);
      setSources(json.research?.sources || []);
      setIdeas(json.ideas || []);
      setStrategy(json.strategy || null);
      setSelectedIdeaTopic(json.ideas?.[0]?.topic || form.topic);
      setStep(2);
      pushToast('Research & 4 Ideas Ready', `Collected ${json.research?.sources?.length || 0} sources.`, 'success');
    } finally {
      setBusy(false);
    }
  }

  // Step 3 -> Step 4: Approve Strategy & Generate Script
  async function handleApproveStrategyAndScript() {
    if (!requestId || !strategy) return;
    setBusy(true);
    try {
      const stratRes = await fetch('/api/wf13/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step: 'approve_strategy',
          requestId,
          strategy,
          selectedTopic: selectedIdeaTopic || form.topic,
        }),
      });
      const stratJson = await stratRes.json();
      if (!stratRes.ok) {
        pushToast('Strategy Approval Failed', stratJson.error, 'error');
        return;
      }
      const pid = stratJson.projectId;
      setProjectId(pid);

      const scriptRes = await fetch('/api/wf13/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'generate_script', projectId: pid }),
      });
      const scriptJson = await scriptRes.json();
      if (!scriptRes.ok) {
        pushToast('Script Generation Failed', scriptJson.error, 'error');
        return;
      }
      await refreshProjectBundle(pid);
      setStep(4);
      pushToast('Script Generated', `${scriptJson.script.word_count} words parsed.`, 'success');
    } finally {
      setBusy(false);
    }
  }

  // Step 4 -> Step 5: Save & Generate Storyboard
  async function handleGenerateStoryboard() {
    if (!projectId) return;
    setBusy(true);
    try {
      if (scriptId) {
        await fetch('/api/scripts', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            scriptId,
            title: scriptTitle,
            markdown: scriptMarkdown,
            action: 'save',
          }),
        });
      }
      const res = await fetch('/api/wf13/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'generate_storyboard', projectId }),
      });
      const json = await res.json();
      if (!res.ok) {
        pushToast('Storyboard Failed', json.error, 'error');
        return;
      }
      await refreshProjectBundle(projectId);
      setStep(5);
      pushToast('Storyboard Ready', `${json.storyboard?.length || 0} scenes mapped.`, 'success');
    } finally {
      setBusy(false);
    }
  }

  // Step 5 -> Step 6 & Packaging (Metadata, Thumbnails, Shorts, Subtitles, QA)
  async function handleGeneratePackaging() {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/wf13/step', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 'generate_packaging', projectId }),
      });
      const json = await res.json();
      if (!res.ok) {
        pushToast('Packaging Failed', json.error, 'error');
        return;
      }
      await refreshProjectBundle(projectId);
      setStep(6);
      pushToast('Production Package Generated', 'Assets, thumbnails, SEO, Shorts & QA ready.', 'success');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="AI Video Creation Workspace"
      subtitle="Run the 12-step WF-13 pipeline interactively or launch an automated end-to-end build."
    >
      {/* 12-Step Progress Strip */}
      <div className="glass-card rounded-2xl p-3 mb-6 overflow-x-auto">
        <div className="flex items-center gap-1.5 min-w-max">
          {WIZARD_STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.id;
            const completed = step > s.id;
            return (
              <button
                key={s.id}
                onClick={() => {
                  if (s.id === 1 || requestId || projectId) setStep(s.id);
                }}
                className={`px-3 py-2 rounded-xl text-xs flex items-center gap-1.5 transition ${
                  active
                    ? 'btn-gradient'
                    : completed
                    ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                    : 'bg-white/[0.03] text-slate-400 border border-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{s.id}. {s.title}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* STEP 1 — VIDEO REQUEST */}
      {step === 1 && (
        <div className="glass-card rounded-2xl p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/10">
            <div>
              <h2 className="text-lg font-semibold text-white">Step 1 — Video Request</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Validated against WF-13 duration bounds, duplicate guard, and channel restricted topics.
              </p>
            </div>
            {projectId && (
              <Link href={`/projects/${projectId}`} className="btn-glass px-3 py-1.5 rounded-lg text-xs">
                Open Current Project
              </Link>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Select YouTube Channel *</label>
              <select
                value={form.channel_id}
                onChange={(e) => setForm({ ...form, channel_id: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              >
                {channels.length === 0 && <option value="">No channels — create one first</option>}
                {channels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.channel_name} ({ch.channel_code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Video Topic {!form.discovery_only ? '*' : '(optional in Discovery Only)'}
              </label>
              <input
                value={form.topic}
                onChange={(e) => setForm({ ...form, topic: e.target.value })}
                placeholder="e.g., How Vector Databases Work"
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Primary Keyword *</label>
              <input
                value={form.primary_keyword}
                onChange={(e) => setForm({ ...form, primary_keyword: e.target.value })}
                placeholder="vector databases explained"
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Content Type</label>
              <select
                value={form.content_type}
                onChange={(e) => {
                  const ct = e.target.value;
                  setForm({
                    ...form,
                    content_type: ct,
                    target_duration_minutes: ct === 'YOUTUBE_SHORT' ? 1 : 8,
                  });
                }}
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              >
                {CONTENT_TYPES.map((ct) => (
                  <option key={ct} value={ct}>
                    {ct.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">
                Target Duration (min) —{' '}
                {form.content_type === 'YOUTUBE_SHORT' ? '0.25–3 min' : '2–30 min'}
              </label>
              <input
                type="number"
                step="0.25"
                min={form.content_type === 'YOUTUBE_SHORT' ? 0.25 : 2}
                max={form.content_type === 'YOUTUBE_SHORT' ? 3 : 30}
                value={form.target_duration_minutes}
                onChange={(e) =>
                  setForm({ ...form, target_duration_minutes: Number(e.target.value) })
                }
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Video Style</label>
              <select
                value={form.video_style}
                onChange={(e) => setForm({ ...form, video_style: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              >
                <option value="FACELESS">Faceless</option>
                <option value="PRESENTER_LED">Presenter-led</option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Language</label>
              <input
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Target Audience</label>
              <input
                value={form.target_audience}
                onChange={(e) => setForm({ ...form, target_audience: e.target.value })}
                placeholder="Software engineers and AI builders"
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-300 mb-1">Publishing Mode</label>
              <select
                value={form.publishing_mode}
                onChange={(e) => setForm({ ...form, publishing_mode: e.target.value })}
                className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
              >
                <option value="DRAFT">Draft</option>
                <option value="SCHEDULED">Scheduled (requires explicit approval)</option>
                <option value="PUBLISH">Publish (requires explicit approval)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.generate_shorts}
                onChange={(e) => setForm({ ...form, generate_shorts: e.target.checked })}
              />
              Generate YouTube Shorts (up to 3)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={form.discovery_only}
                onChange={(e) => setForm({ ...form, discovery_only: e.target.checked })}
              />
              Discovery Only Mode (stop after 4 scored ideas)
            </label>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs text-cyan-400 hover:underline"
            >
              {showAdvanced ? 'Hide Advanced Settings' : 'Show Advanced Settings'}
            </button>
          </div>

          {showAdvanced && (
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-3 border-t border-white/10">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Tone</label>
                <input
                  value={form.tone}
                  onChange={(e) => setForm({ ...form, tone: e.target.value })}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Target Country</label>
                <input
                  value={form.target_country}
                  onChange={(e) => setForm({ ...form, target_country: e.target.value })}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Call to Action</label>
                <input
                  value={form.cta}
                  onChange={(e) => setForm({ ...form, cta: e.target.value })}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Execution Engine</label>
                <select
                  value={form.engine}
                  onChange={(e) => setForm({ ...form, engine: e.target.value })}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                >
                  <option value="WF13_NATIVE">WF-13 Native Backend</option>
                  <option value="N8N">External n8n Webhook</option>
                </select>
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-white/10">
            <button
              type="button"
              disabled={busy}
              onClick={handleStartResearch}
              className="btn-glass px-5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2"
            >
              <Search className="w-3.5 h-3.5 text-cyan-400" />
              {busy ? 'Researching...' : 'Step 2: Run Topic Research & Ideas'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleRunFullPipeline}
              className="btn-gradient px-6 py-2.5 rounded-xl text-xs flex items-center gap-2"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {busy ? 'Executing WF-13...' : 'Run Full WF-13 Automation'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 2 — AI TOPIC RESEARCH & SCORED IDEAS */}
      {step === 2 && (
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Step 2 — Scored Video Ideas (6 Weighted Dimensions)
                </h2>
                <p className="text-xs text-slate-400">
                  Weights: Audience 25% • Topic 20% • Search Intent 20% • Channel Fit 15% • Originality 10% • Feasibility 10%. Scores never predict views.
                </p>
              </div>
              <button onClick={handleStartResearch} disabled={busy} className="btn-glass px-3 py-2 rounded-xl text-xs">
                Regenerate Ideas
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {ideas.map((idea) => {
                const selected = selectedIdeaTopic === idea.topic;
                return (
                  <div
                    key={idea.idea_id}
                    onClick={() => setSelectedIdeaTopic(idea.topic)}
                    className={`p-4 rounded-2xl border cursor-pointer transition ${
                      selected
                        ? 'bg-violet-500/15 border-violet-400/60'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-mono text-cyan-300">{idea.idea_id}</span>
                        <h3 className="text-sm font-semibold text-white mt-0.5">{idea.topic}</h3>
                      </div>
                      <div className="text-right">
                        <span className="text-lg font-bold text-white">{idea.score}</span>
                        <span className="text-[10px] text-slate-400 block">/ 100 ({idea.priority})</span>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 mt-2 text-[11px] text-slate-300">
                      <StatusBadge status={idea.trend_status} />
                      <span className="px-2 py-0.5 rounded bg-white/5">{idea.search_intent}</span>
                      <span className="px-2 py-0.5 rounded bg-white/5">{idea.recommended_format}</span>
                      <span className="px-2 py-0.5 rounded bg-white/5">Complexity: {idea.production_complexity}</span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-1.5 text-[10px] text-slate-400">
                      <span>Audience: {idea.dimension_scores.audience_relevance}</span>
                      <span>Topic: {idea.dimension_scores.topic_relevance}</span>
                      <span>Intent: {idea.dimension_scores.search_intent_alignment}</span>
                      <span>Fit: {idea.dimension_scores.channel_fit}</span>
                      <span>Originality: {idea.dimension_scores.originality_potential}</span>
                      <span>Feasibility: {idea.dimension_scores.production_feasibility}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-5 flex justify-end gap-3">
              <button onClick={() => setStep(1)} className="btn-glass px-4 py-2 rounded-xl text-xs">
                Back
              </button>
              <button
                onClick={() => setStep(3)}
                className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
              >
                Continue to Step 3: Strategy <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Research Sources */}
          <div className="glass-card rounded-2xl p-6">
            <h3 className="text-sm font-semibold text-white mb-3">
              Retrieved Brave Research Sources ({sources.length})
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
              {sources.map((s) => (
                <a
                  key={s.id}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-xl bg-white/[0.03] border border-white/10 hover:border-cyan-400/40 block"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-cyan-300">{s.id} • {s.kind}</span>
                    <ExternalLink className="w-3 h-3 text-slate-400" />
                  </div>
                  <p className="text-xs font-medium text-white mt-1 line-clamp-1">{s.title}</p>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{s.snippet}</p>
                </a>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* STEP 3 — STRATEGY */}
      {step === 3 && strategy && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <h2 className="text-lg font-semibold text-white">Step 3 — Content Strategy Brief</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1">Main Objective</label>
              <textarea
                rows={2}
                value={strategy.main_objective}
                onChange={(e) => setStrategy({ ...strategy, main_objective: e.target.value })}
                className="w-full glass-input rounded-xl p-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Main Message</label>
              <textarea
                rows={2}
                value={strategy.main_message}
                onChange={(e) => setStrategy({ ...strategy, main_message: e.target.value })}
                className="w-full glass-input rounded-xl p-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Unique Angle</label>
              <textarea
                rows={2}
                value={strategy.unique_angle}
                onChange={(e) => setStrategy({ ...strategy, unique_angle: e.target.value })}
                className="w-full glass-input rounded-xl p-3 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-300 mb-1">Opening Hook Strategy</label>
              <textarea
                rows={2}
                value={strategy.opening_hook_strategy}
                onChange={(e) => setStrategy({ ...strategy, opening_hook_strategy: e.target.value })}
                className="w-full glass-input rounded-xl p-3 text-xs"
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3">
            <button onClick={() => setStep(2)} className="btn-glass px-4 py-2 rounded-xl text-xs">
              Back
            </button>
            <button
              onClick={handleApproveStrategyAndScript}
              disabled={busy}
              className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? 'Generating Script...' : 'Approve Strategy & Generate Script'}
            </button>
          </div>
        </div>
      )}

      {/* STEP 4 — SCRIPT EDITOR */}
      {step === 4 && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">Step 4 — AI Script Editor</h2>
            {projectId && (
              <Link href={`/scripts?projectId=${projectId}`} className="text-xs text-cyan-400 hover:underline">
                Open Full Script Studio
              </Link>
            )}
          </div>
          <input
            value={scriptTitle}
            onChange={(e) => setScriptTitle(e.target.value)}
            className="w-full glass-input rounded-xl px-4 py-2.5 text-sm font-medium"
            placeholder="Working Title"
          />
          <textarea
            rows={16}
            value={scriptMarkdown}
            onChange={(e) => setScriptMarkdown(e.target.value)}
            className="w-full glass-input rounded-xl p-4 text-xs font-mono leading-relaxed"
          />
          <div className="flex justify-end gap-3">
            <button onClick={() => setStep(3)} className="btn-glass px-4 py-2 rounded-xl text-xs">
              Back
            </button>
            <button
              onClick={handleGenerateStoryboard}
              disabled={busy}
              className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-2"
            >
              {busy ? 'Generating Storyboard...' : 'Save Script & Generate Storyboard'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* STEP 5 — STORYBOARD */}
      {step === 5 && (
        <div className="glass-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-white">
              Step 5 — Visual Storyboard ({storyboard.length} Scenes)
            </h2>
            <button
              onClick={handleGeneratePackaging}
              disabled={busy}
              className="btn-gradient px-5 py-2.5 rounded-xl text-xs"
            >
              {busy ? 'Generating Package...' : 'Generate Assets, Thumbnails, SEO, Shorts & QA'}
            </button>
          </div>
          <div className="space-y-3 max-h-[520px] overflow-y-auto">
            {storyboard.map((sc) => (
              <div key={sc.scene_number} className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="flex items-center justify-between text-xs mb-2">
                  <span className="font-semibold text-cyan-300">
                    Scene {sc.scene_number} • {sc.section} ({sc.start_time}–{sc.end_time})
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {sc.asset_type} • {sc.transition} • {sc.camera_direction}
                  </span>
                </div>
                <p className="text-xs text-slate-200">{sc.narration}</p>
                <p className="text-[11px] text-slate-400 mt-1.5">
                  Visual Prompt: {sc.asset_prompt}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STEPS 6–12 SUMMARY + STUDIO LINKS */}
      {step >= 6 && (
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  Production Package Ready (Steps 6–12)
                </h2>
                <p className="text-xs text-slate-400">
                  Manage assets, voiceover, FFmpeg rendering, thumbnails, Shorts, subtitles, and quality control below or in the full Project Workspace.
                </p>
              </div>
              {projectId && (
                <Link href={`/projects/${projectId}`} className="btn-gradient px-4 py-2 rounded-xl text-xs">
                  Open Full Project Workspace
                </Link>
              )}
            </div>

            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <Link href={`/assets?projectId=${projectId}`} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 hover:border-violet-400/40">
                <p className="text-xs text-slate-400">Step 6: Assets</p>
                <p className="text-lg font-bold text-white mt-1">{assets.length} Planned</p>
                <p className="text-[11px] text-cyan-300 mt-1">Generate or Upload Media →</p>
              </Link>
              <Link href={`/voiceover?projectId=${projectId}`} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 hover:border-violet-400/40">
                <p className="text-xs text-slate-400">Step 7: Voiceover</p>
                <div className="mt-1.5"><StatusBadge status={String(voiceover?.audio_status || 'NOT_GENERATED')} /></div>
                <p className="text-[11px] text-cyan-300 mt-2">Open Voiceover Studio →</p>
              </Link>
              <Link href={`/editor?projectId=${projectId}`} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 hover:border-violet-400/40">
                <p className="text-xs text-slate-400">Step 8: Rendering</p>
                <p className="text-lg font-bold text-white mt-1">{renderJobs.length} Jobs</p>
                <p className="text-[11px] text-cyan-300 mt-1">Open Video Editor & FFmpeg →</p>
              </Link>
              <Link href={`/thumbnails?projectId=${projectId}`} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 hover:border-violet-400/40">
                <p className="text-xs text-slate-400">Step 9: Thumbnails</p>
                <p className="text-lg font-bold text-white mt-1">{thumbnails.length} Concepts</p>
                <p className="text-[11px] text-cyan-300 mt-1">Generate / Select Thumbnail →</p>
              </Link>
            </div>

            {metadata && (
              <div className="mt-5 p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <p className="text-xs font-semibold text-white">Step 10: SEO Recommended Title</p>
                <p className="text-sm text-cyan-300 mt-1">{String(metadata.recommended_title || '')}</p>
              </div>
            )}

            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <p className="text-xs font-semibold text-white mb-2">
                  Step 11: YouTube Shorts ({shorts.length})
                </p>
                {shorts.map((sh) => (
                  <p key={sh.short_id} className="text-xs text-slate-300 py-1 border-b border-white/5 last:border-0">
                    {sh.title || sh.angle} ({sh.est_seconds}s)
                  </p>
                ))}
                <Link href={`/shorts?projectId=${projectId}`} className="text-[11px] text-cyan-400 mt-2 inline-block hover:underline">
                  Edit Shorts →
                </Link>
              </div>

              <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-semibold text-white">Step 12: Subtitles & Quality Gate</p>
                  {quality && <StatusBadge status={quality.overall} />}
                </div>
                <p className="text-[11px] text-slate-400">
                  Timing: {String(subtitles?.timing_source || 'ESTIMATED_FROM_SCRIPT')} • Cues: {String(subtitles?.cue_count || 0)}
                </p>
                <div className="mt-3 flex gap-3">
                  <Link href={`/subtitles?projectId=${projectId}`} className="text-[11px] text-cyan-400 hover:underline">
                    View SRT / VTT →
                  </Link>
                  <Link href="/approvals" className="text-[11px] text-violet-300 hover:underline flex items-center gap-1">
                    <UploadCloud className="w-3 h-3" /> Send to Approval Center →
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
