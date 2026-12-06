'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Search, Copy, Archive, Trash2, ExternalLink, Plus } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateShort, formatSeconds } from '@/lib/utils';

interface ProjectRow {
  id: string;
  package_code: string;
  project_name: string;
  topic: string;
  content_type: string;
  production_status: string;
  quality_status: string;
  actual_duration_seconds: number | null;
  selected_thumbnail_url: string | null;
  rendered_video_url: string | null;
  channel_name: string;
  created_at: string;
}

export default function ProjectsPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [loading, setLoading] = useState(true);

  const loadProjects = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (search) qs.set('q', search);
      if (statusFilter) qs.set('status', statusFilter);
      if (showArchived) qs.set('archived', 'true');
      const res = await fetch(`/api/projects?${qs.toString()}`);
      if (res.ok) {
        const d = await res.json();
        setProjects(d.projects || []);
      }
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, showArchived]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  async function duplicateProject(id: string) {
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'duplicate' }),
    });
    if (res.ok) {
      pushToast('Project Duplicated', undefined, 'success');
      loadProjects();
    }
  }

  async function archiveProject(id: string) {
    await fetch(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ archived: !showArchived }),
    });
    pushToast(showArchived ? 'Project Restored' : 'Project Archived', undefined, 'info');
    loadProjects();
  }

  async function deleteProject(id: string, name: string) {
    if (!window.confirm(`Permanently delete "${name}"?`)) return;
    await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    pushToast('Project Deleted', name, 'info');
    loadProjects();
  }

  return (
    <AppShell
      title="Video Projects"
      subtitle="Search, review, duplicate, export, and manage all WF-13 video production packages."
    >
      <div className="glass-card rounded-2xl p-4 mb-6 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects, topics, package IDs..."
              className="w-full glass-input rounded-xl pl-9 pr-3 py-2 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="glass-input rounded-xl px-3 py-2 text-xs"
          >
            <option value="">All Statuses</option>
            {[
              'DRAFT',
              'IN_PROGRESS',
              'SCRIPT_PENDING',
              'REVIEW_REQUIRED',
              'SCRIPT_APPROVED',
              'PRODUCTION_PENDING',
              'RENDERING',
              'VIDEO_READY',
              'APPROVED',
              'SCHEDULED',
              'PUBLISHED',
              'FAILED',
            ].map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
            />
            Archived
          </label>
        </div>

        <Link href="/create-video" className="btn-gradient px-4 py-2 rounded-xl text-xs flex items-center gap-1.5 justify-center">
          <Plus className="w-3.5 h-3.5" /> New Video Project
        </Link>
      </div>

      {loading ? (
        <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
          Loading projects...
        </div>
      ) : projects.length === 0 ? (
        <div className="glass-card rounded-2xl p-10 text-center">
          <p className="text-sm font-medium text-white">No video projects found</p>
          <p className="text-xs text-slate-400 mt-1">
            Launch the AI Video Creation Workspace to generate your first production package.
          </p>
          <button
            onClick={() => router.push('/create-video')}
            className="mt-4 btn-gradient px-5 py-2 rounded-xl text-xs"
          >
            Create Video
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {projects.map((p) => (
            <div key={p.id} className="glass-card rounded-2xl overflow-hidden flex flex-col justify-between">
              <div>
                <div className="aspect-video bg-[#101729] relative flex items-center justify-center border-b border-white/10">
                  {p.selected_thumbnail_url ? (
                    <img
                      src={p.selected_thumbnail_url}
                      alt={p.project_name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center px-4">
                      <p className="text-[11px] font-mono text-cyan-300">{p.package_code}</p>
                      <p className="text-xs text-slate-400 mt-1">Thumbnail prompt ready (not rendered)</p>
                    </div>
                  )}
                  <div className="absolute top-2.5 right-2.5 flex gap-1.5">
                    <StatusBadge status={p.production_status} />
                  </div>
                </div>

                <div className="p-4">
                  <Link
                    href={`/projects/${p.id}`}
                    className="text-sm font-semibold text-white hover:text-cyan-300 line-clamp-2"
                  >
                    {p.project_name}
                  </Link>
                  <p className="text-xs text-slate-400 mt-1">
                    {p.channel_name} • {p.content_type} • {formatSeconds(p.actual_duration_seconds)}
                  </p>
                  <div className="flex items-center justify-between mt-3">
                    <StatusBadge status={p.quality_status} />
                    <span className="text-[11px] text-slate-400">{formatDateShort(p.created_at)}</span>
                  </div>
                </div>
              </div>

              <div className="px-4 py-3 border-t border-white/10 flex items-center gap-2">
                <Link
                  href={`/projects/${p.id}`}
                  className="btn-gradient px-3 py-1.5 rounded-lg text-xs flex items-center gap-1"
                >
                  <ExternalLink className="w-3 h-3" /> Open
                </Link>
                <button
                  onClick={() => duplicateProject(p.id)}
                  title="Duplicate"
                  className="btn-glass p-1.5 rounded-lg text-slate-300"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => archiveProject(p.id)}
                  title={showArchived ? 'Restore' : 'Archive'}
                  className="btn-glass p-1.5 rounded-lg text-slate-300"
                >
                  <Archive className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => deleteProject(p.id, p.project_name)}
                  title="Delete"
                  className="btn-glass p-1.5 rounded-lg text-rose-300 ml-auto"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
