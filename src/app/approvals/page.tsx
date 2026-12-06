'use client';

import React, { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { CheckCircle2, XCircle, MessageSquareWarning, Plus } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateShort } from '@/lib/utils';

const APPROVAL_STAGES = [
  'IDEA_REVIEW',
  'STRATEGY_REVIEW',
  'SCRIPT_REVIEW',
  'STORYBOARD_REVIEW',
  'PRODUCTION_REVIEW',
  'FINAL_VIDEO_REVIEW',
  'PUBLISHING_APPROVAL',
];

export default function ApprovalsPage() {
  const { pushToast } = useToast();
  const [approvals, setApprovals] = useState<Array<Record<string, unknown>>>([]);
  const [history, setHistory] = useState<Array<Record<string, unknown>>>([]);
  const [projects, setProjects] = useState<Array<{ id: string; project_name: string }>>([]);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [newProjectId, setNewProjectId] = useState('');
  const [newStage, setNewStage] = useState('PUBLISHING_APPROVAL');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    const [aRes, pRes] = await Promise.all([fetch('/api/approvals'), fetch('/api/projects')]);
    if (aRes.ok) {
      const d = await aRes.json();
      setApprovals(d.approvals || []);
      setHistory(d.history || []);
    }
    if (pRes.ok) {
      const p = await pRes.json();
      const list = p.projects || [];
      setProjects(list);
      if (!newProjectId && list.length > 0) setNewProjectId(list[0].id);
    }
  }, [newProjectId]);

  useEffect(() => {
    load();
  }, [load]);

  async function decide(
    approvalId: string,
    decision: 'APPROVED' | 'REJECTED' | 'CHANGES_REQUESTED'
  ) {
    setBusyId(approvalId);
    try {
      const res = await fetch('/api/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'decide',
          approvalId,
          decision,
          notes: notesById[approvalId] || '',
        }),
      });
      const d = await res.json();
      if (!res.ok) {
        pushToast('Approval Blocked', d.error, 'error');
      } else {
        pushToast(`Marked ${decision}`, undefined, decision === 'APPROVED' ? 'success' : 'info');
      }
      load();
    } finally {
      setBusyId('');
    }
  }

  async function createApprovalStage(e: React.FormEvent) {
    e.preventDefault();
    if (!newProjectId) return;
    const res = await fetch('/api/approvals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'create_stage',
        projectId: newProjectId,
        stage: newStage,
      }),
    });
    if (res.ok) {
      pushToast('Approval Stage Created', newStage, 'success');
      load();
    }
  }

  return (
    <AppShell
      title="Approval Management Center"
      subtitle="Human-in-the-loop gate across all 7 production stages. Public publishing always requires explicit PUBLISHING_APPROVAL."
    >
      <form onSubmit={createApprovalStage} className="glass-card rounded-2xl p-4 mb-6 flex flex-wrap items-center gap-3">
        <select
          value={newProjectId}
          onChange={(e) => setNewProjectId(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs min-w-[220px]"
        >
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.project_name}</option>
          ))}
        </select>
        <select
          value={newStage}
          onChange={(e) => setNewStage(e.target.value)}
          className="glass-input rounded-xl px-3 py-2 text-xs"
        >
          {APPROVAL_STAGES.map((st) => (
            <option key={st} value={st}>{st}</option>
          ))}
        </select>
        <button type="submit" className="btn-gradient px-4 py-2 rounded-xl text-xs flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> Create Review Gate
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-4">
          {approvals.length === 0 ? (
            <div className="glass-card rounded-2xl p-8 text-center text-xs text-slate-400">
              No approval requests yet.
            </div>
          ) : (
            approvals.map((a) => (
              <div key={String(a.id)} className="glass-card rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      href={`/projects/${a.project_id}`}
                      className="text-sm font-semibold text-white hover:text-cyan-300"
                    >
                      {String(a.project_name)}
                    </Link>
                    <p className="text-xs text-slate-400">
                      {String(a.package_code)} • {String(a.channel_name || '')} • Stage: {String(a.stage)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={String(a.quality_status)} />
                    <StatusBadge status={String(a.decision)} />
                  </div>
                </div>

                {Boolean(a.notes) && (
                  <p className="text-xs text-slate-300 bg-white/[0.03] p-2.5 rounded-lg border border-white/10">
                    {String(a.notes)}
                  </p>
                )}

                <input
                  value={notesById[String(a.id)] || ''}
                  onChange={(e) =>
                    setNotesById({ ...notesById, [String(a.id)]: e.target.value })
                  }
                  placeholder="Add review comment or change request..."
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => decide(String(a.id), 'APPROVED')}
                    disabled={busyId === a.id}
                    className="btn-gradient px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => decide(String(a.id), 'CHANGES_REQUESTED')}
                    disabled={busyId === a.id}
                    className="btn-glass px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1 text-amber-300"
                  >
                    <MessageSquareWarning className="w-3.5 h-3.5" /> Request Changes
                  </button>
                  <button
                    onClick={() => decide(String(a.id), 'REJECTED')}
                    disabled={busyId === a.id}
                    className="btn-glass px-3.5 py-1.5 rounded-lg text-xs flex items-center gap-1 text-rose-300"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="glass-card rounded-2xl p-5">
          <h3 className="text-sm font-semibold text-white mb-3">Approval History</h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-400">No decisions recorded yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[560px] overflow-y-auto">
              {history.map((h) => (
                <div key={String(h.id)} className="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-white truncate">{String(h.project_name)}</span>
                    <StatusBadge status={String(h.action)} />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {String(h.stage)} • by {String(h.actor)} • {formatDateShort(String(h.created_at))}
                  </p>
                  {Boolean(h.comment) && (
                    <p className="text-[11px] text-slate-300 mt-1">{String(h.comment)}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
