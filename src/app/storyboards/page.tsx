'use client';

import React, { Suspense, useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import { Plus, Trash2, ArrowUp, ArrowDown, Save } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { useToast } from '@/components/ui/ToastProvider';

const ASSET_TYPES = [
  'STOCK_FOOTAGE',
  'AI_IMAGE',
  'AI_VIDEO',
  'SCREEN_RECORDING',
  'CHART',
  'ANIMATION',
  'TEXT_OVERLAY',
  'PRESENTER_FOOTAGE',
];
const TRANSITIONS = ['CUT', 'FADE', 'DISSOLVE', 'SLIDE', 'ZOOM'];

function StoryboardsContent() {
  const params = useSearchParams();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [projectId, setProjectId] = useState(params.get('projectId') || '');
  const [scenes, setScenes] = useState<Array<Record<string, unknown>>>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch('/api/projects')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = d?.projects || [];
        setProjects(list);
        if (!projectId && list.length > 0) setProjectId(list[0].id);
      });
  }, [projectId]);

  const loadScenes = useCallback(async () => {
    if (!projectId) return;
    const res = await fetch(`/api/storyboards?projectId=${projectId}`);
    if (res.ok) {
      const d = await res.json();
      setScenes(d.scenes || []);
    }
  }, [projectId]);

  useEffect(() => {
    loadScenes();
  }, [loadScenes]);

  function moveScene(idx: number, dir: -1 | 1) {
    const next = [...scenes];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setScenes(next);
  }

  function addScene() {
    setScenes((prev) => [
      ...prev,
      {
        scene_number: prev.length + 1,
        section: 'NEW SECTION',
        start_sec: 0,
        end_sec: 5,
        start_time: '00:00',
        end_time: '00:05',
        narration: '',
        visual_description: '',
        camera_direction: 'static',
        on_screen_text: '',
        asset_type: 'STOCK_FOOTAGE',
        asset_prompt: '',
        transition: 'CUT',
        license_note: 'Verify licence before use',
      },
    ]);
  }

  async function saveStoryboard() {
    if (!projectId) return;
    setSaving(true);
    try {
      const res = await fetch('/api/storyboards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, scenes }),
      });
      if (res.ok) {
        pushToast('Storyboard Saved', `${scenes.length} scenes persisted.`, 'success');
        loadScenes();
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="Visual Storyboard Timeline"
      subtitle="Reorder scenes, edit camera direction, transitions, on-screen text, and asset prompts."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center justify-between gap-3">
        <select
          value={projectId}
          onChange={(e) => setProjectId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs min-w-[240px]"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.project_name}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <button onClick={addScene} className="btn-glass px-3.5 py-2 rounded-xl text-xs flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5" /> Add Scene
          </button>
          <button onClick={saveStoryboard} disabled={saving} className="btn-gradient px-4 py-2 rounded-xl text-xs flex items-center gap-1.5">
            <Save className="w-3.5 h-3.5" /> {saving ? 'Saving...' : 'Save Storyboard'}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {scenes.map((sc, idx) => (
          <div key={idx} className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-cyan-300">
                Scene #{idx + 1} • {String(sc.section || '')} ({String(sc.start_time || '00:00')}–{String(sc.end_time || '00:05')})
              </span>
              <div className="flex items-center gap-1.5">
                <button onClick={() => moveScene(idx, -1)} className="btn-glass p-1.5 rounded-lg">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => moveScene(idx, 1)} className="btn-glass p-1.5 rounded-lg">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setScenes((prev) => prev.filter((_, i) => i !== idx))}
                  className="btn-glass p-1.5 rounded-lg text-rose-300"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                value={String(sc.asset_type || 'STOCK_FOOTAGE')}
                onChange={(e) => {
                  const next = [...scenes];
                  next[idx] = { ...sc, asset_type: e.target.value };
                  setScenes(next);
                }}
                className="glass-input rounded-xl px-3 py-2 text-xs"
              >
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <select
                value={String(sc.transition || 'CUT')}
                onChange={(e) => {
                  const next = [...scenes];
                  next[idx] = { ...sc, transition: e.target.value };
                  setScenes(next);
                }}
                className="glass-input rounded-xl px-3 py-2 text-xs"
              >
                {TRANSITIONS.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
              <input
                value={String(sc.camera_direction || '')}
                onChange={(e) => {
                  const next = [...scenes];
                  next[idx] = { ...sc, camera_direction: e.target.value };
                  setScenes(next);
                }}
                placeholder="Camera direction"
                className="glass-input rounded-xl px-3 py-2 text-xs"
              />
              <input
                value={String(sc.on_screen_text || '')}
                onChange={(e) => {
                  const next = [...scenes];
                  next[idx] = { ...sc, on_screen_text: e.target.value };
                  setScenes(next);
                }}
                placeholder="On-screen text (<=6 words)"
                className="glass-input rounded-xl px-3 py-2 text-xs"
              />
            </div>

            <textarea
              rows={2}
              value={String(sc.narration || '')}
              onChange={(e) => {
                const next = [...scenes];
                next[idx] = { ...sc, narration: e.target.value };
                setScenes(next);
              }}
              placeholder="Narration"
              className="w-full glass-input rounded-xl p-3 text-xs"
            />
            <textarea
              rows={2}
              value={String(sc.asset_prompt || '')}
              onChange={(e) => {
                const next = [...scenes];
                next[idx] = { ...sc, asset_prompt: e.target.value };
                setScenes(next);
              }}
              placeholder="Visual / AI asset generation prompt"
              className="w-full glass-input rounded-xl p-3 text-xs"
            />
          </div>
        ))}
      </div>
    </AppShell>
  );
}

export default function StoryboardsPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#080B14]" />}>
      <StoryboardsContent />
    </Suspense>
  );
}
