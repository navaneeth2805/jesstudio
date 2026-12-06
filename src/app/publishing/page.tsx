'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { UploadCloud, ExternalLink } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateShort } from '@/lib/utils';

export default function PublishingPage() {
  const { pushToast } = useToast();
  const [jobs, setJobs] = useState<Array<Record<string, unknown>>>([]);
  const [projects, setProjects] = useState<Array<Record<string, unknown>>>([]);
  const [projectId, setProjectId] = useState('');
  const [visibility, setVisibility] = useState<'PRIVATE' | 'UNLISTED' | 'PUBLIC'>('PRIVATE');
  const [scheduledAt, setScheduledAt] = useState('');
  const [uploadSubtitles, setUploadSubtitles] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [pubRes, projRes] = await Promise.all([
      fetch('/api/publishing'),
      fetch('/api/projects'),
    ]);
    if (pubRes.ok) {
      const d = await pubRes.json();
      setJobs(d.jobs || []);
    }
    if (projRes.ok) {
      const p = await projRes.json();
      const list = p.projects || [];
      setProjects(list);
      if (!projectId && list.length > 0) setProjectId(list[0].id);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  async function submitPublish(action: 'queue' | 'publish_now') {
    if (!projectId) return;
    setBusy(true);
    try {
      const res = await fetch('/api/publishing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          projectId,
          visibility,
          scheduledPublishAt: scheduledAt || undefined,
          uploadSubtitles,
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('Publishing Blocked', d.error, 'error');
      } else {
        pushToast(
          action === 'publish_now' ? 'Published to YouTube' : 'Publishing Job Queued',
          d.youtubeUrl || undefined,
          'success'
        );
      }
      load();
    } finally {
      setBusy(false);
    }
  }

  async function triggerExisting(publishingJobId: string) {
    setBusy(true);
    try {
      const res = await fetch('/api/publishing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'publish_now', publishingJobId }),
      });
      const d = await res.json();
      if (!res.ok) pushToast('Upload Failed', d.error, 'error');
      else pushToast('Uploaded to YouTube', d.youtubeUrl, 'success');
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="YouTube Publishing Automation"
      subtitle="Upload rendered videos, thumbnails, and metadata via YouTube Data API v3. Requires explicit PUBLISHING_APPROVAL."
    >
      <div className="glass-card rounded-2xl p-6 mb-6 space-y-4">
        <h2 className="text-base font-semibold text-white">Create Publishing Job</h2>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="md:col-span-2">
            <label className="block text-xs text-slate-300 mb-1">Approved Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
            >
              {projects.map((p) => (
                <option key={String(p.id)} value={String(p.id)}>
                  {String(p.project_name)} ({String(p.production_status)})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Visibility</label>
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'PRIVATE' | 'UNLISTED' | 'PUBLIC')}
              className="w-full glass-input rounded-xl px-3 py-2.5 text-xs"
            >
              <option value="PRIVATE">Private</option>
              <option value="UNLISTED">Unlisted</option>
              <option value="PUBLIC">Public</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Schedule Time (optional)</label>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2 text-xs"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={uploadSubtitles}
            onChange={(e) => setUploadSubtitles(e.target.checked)}
          />
          Upload subtitles when supported
        </label>

        <div className="flex flex-wrap gap-3 pt-2">
          <button
            onClick={() => submitPublish('queue')}
            disabled={busy || !projectId}
            className="btn-glass px-4 py-2.5 rounded-xl text-xs"
          >
            Schedule / Queue Upload
          </button>
          <button
            onClick={() => submitPublish('publish_now')}
            disabled={busy || !projectId}
            className="btn-gradient px-5 py-2.5 rounded-xl text-xs flex items-center gap-1.5"
          >
            <UploadCloud className="w-4 h-4" />
            {busy ? 'Uploading...' : 'Upload & Publish to YouTube'}
          </button>
        </div>
      </div>

      <div className="glass-card rounded-2xl p-6">
        <h3 className="text-sm font-semibold text-white mb-4">Publishing & Upload Queue</h3>
        {jobs.length === 0 ? (
          <p className="text-xs text-slate-400">No publishing jobs created yet.</p>
        ) : (
          <div className="space-y-3">
            {jobs.map((j) => (
              <div key={String(j.id)} className="p-4 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-white">
                    {String(j.project_name)} • {String(j.channel_name)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Visibility: {String(j.visibility)} •{' '}
                    {j.scheduled_publish_at
                      ? `Scheduled: ${formatDateShort(String(j.scheduled_publish_at))}`
                      : 'Immediate'}{' '}
                    • OAuth: {j.oauth_connected ? 'Connected' : 'Not Connected'}
                  </p>
                  {Boolean(j.error_message) && (
                    <p className="text-[11px] text-rose-300 mt-1">{String(j.error_message)}</p>
                  )}
                  {Boolean(j.youtube_url) && (
                    <a
                      href={String(j.youtube_url)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-cyan-400 hover:underline mt-1"
                    >
                      {String(j.youtube_url)} <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <StatusBadge status={String(j.upload_status || j.status)} />
                  {j.status !== 'PUBLISHED' && (
                    <button
                      onClick={() => triggerExisting(String(j.id))}
                      disabled={busy}
                      className="btn-gradient px-3 py-1.5 rounded-lg text-xs"
                    >
                      Run Upload
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
