'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { Play, Pause, RotateCcw, Plus, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/navigation/AppShell';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { formatDateShort } from '@/lib/utils';

export default function AutomationCenterPage() {
  const { pushToast } = useToast();
  const [workflows, setWorkflows] = useState<Array<Record<string, unknown>>>([]);
  const [executions, setExecutions] = useState<Array<Record<string, unknown>>>([]);
  const [errorLogs, setErrorLogs] = useState<Array<Record<string, unknown>>>([]);
  const [channels, setChannels] = useState<Array<{ id: string; channel_name: string }>>([]);

  const [name, setName] = useState('');
  const [channelId, setChannelId] = useState('');
  const [engine, setEngine] = useState<'WF13_NATIVE' | 'N8N'>('WF13_NATIVE');
  const [frequency, setFrequency] = useState<'MANUAL' | 'DAILY' | 'WEEKLY'>('WEEKLY');
  const [defaultTopic, setDefaultTopic] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [aRes, cRes] = await Promise.all([fetch('/api/automation'), fetch('/api/channels')]);
    if (aRes.ok) {
      const d = await aRes.json();
      setWorkflows(d.workflows || []);
      setExecutions(d.executions || []);
      setErrorLogs(d.errorLogs || []);
    }
    if (cRes.ok) {
      const c = await cRes.json();
      const list = c.channels || [];
      setChannels(list);
      if (!channelId && list.length > 0) setChannelId(list[0].id);
    }
  }, [channelId]);

  useEffect(() => {
    load();
  }, [load]);

  async function createAutomation(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/automation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name,
          channelId,
          engine,
          scheduleFrequency: frequency,
          defaultPayload: {
            channel_id: channelId,
            topic: defaultTopic,
            primary_keyword: defaultTopic,
            content_type: 'LONG_FORM',
            target_duration_minutes: 8,
          },
        }),
      });
      if (res.ok) {
        pushToast('Automation Created', name, 'success');
        setName('');
        setDefaultTopic('');
        load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function runAction(payload: Record<string, unknown>) {
    setBusy(true);
    try {
      const res = await fetch('/api/automation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const d = await res.json();
      if (!res.ok) pushToast('Automation Error', d.error || d.message, 'error');
      else pushToast('Automation Updated', d.message || undefined, 'success');
      load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Automation Center"
      subtitle="Manage WF-13 native schedules, external n8n webhooks, execution history, and failure retries."
    >
      <form onSubmit={createAutomation} className="glass-card rounded-2xl p-5 mb-6 grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Automation Name</label>
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Weekly AI Digest"
            className="w-full glass-input rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Channel</label>
          <select
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
            className="w-full glass-input rounded-xl px-3 py-2 text-xs"
          >
            {channels.map((c) => (
              <option key={c.id} value={c.id}>{c.channel_name}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] text-slate-300 mb-1">Default Topic</label>
          <input
            required
            value={defaultTopic}
            onChange={(e) => setDefaultTopic(e.target.value)}
            placeholder="AI Coding Tools"
            className="w-full glass-input rounded-xl px-3 py-2 text-xs"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <select
            value={engine}
            onChange={(e) => setEngine(e.target.value as 'WF13_NATIVE' | 'N8N')}
            className="glass-input rounded-xl px-2 py-2 text-xs"
          >
            <option value="WF13_NATIVE">WF-13 Native</option>
            <option value="N8N">n8n Webhook</option>
          </select>
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as 'MANUAL' | 'DAILY' | 'WEEKLY')}
            className="glass-input rounded-xl px-2 py-2 text-xs"
          >
            <option value="MANUAL">Manual</option>
            <option value="DAILY">Daily</option>
            <option value="WEEKLY">Weekly</option>
          </select>
        </div>
        <button type="submit" disabled={busy} className="btn-gradient py-2 rounded-xl text-xs flex items-center justify-center gap-1.5">
          <Plus className="w-3.5 h-3.5" /> Add Automation
        </button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="glass-card rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Configured Automations</h3>
          {workflows.length === 0 ? (
            <p className="text-xs text-slate-400">No automations configured yet.</p>
          ) : (
            workflows.map((w) => (
              <div key={String(w.id)} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-white">{String(w.name)}</p>
                  <p className="text-[11px] text-slate-400">
                    {String(w.engine)} • {String(w.schedule_frequency)} • {String(w.channel_name || 'No channel')}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={w.paused ? 'PAUSED' : w.enabled ? 'CONNECTED' : 'DISABLED'} />
                  <button
                    onClick={() => runAction({ action: 'run_now', workflowId: w.id })}
                    disabled={busy}
                    className="btn-gradient px-2.5 py-1.5 rounded-lg text-[11px] flex items-center gap-1"
                  >
                    <Play className="w-3 h-3" /> Run
                  </button>
                  <button
                    onClick={() => runAction({ action: 'pause', workflowId: w.id, paused: !w.paused })}
                    className="btn-glass p-1.5 rounded-lg"
                    title={w.paused ? 'Resume' : 'Pause'}
                  >
                    <Pause className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => runAction({ action: 'delete', workflowId: w.id })}
                    className="btn-glass p-1.5 rounded-lg text-rose-300"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="glass-card rounded-2xl p-5 space-y-3">
          <h3 className="text-sm font-semibold text-white">Execution History</h3>
          {executions.length === 0 ? (
            <p className="text-xs text-slate-400">No workflow executions yet.</p>
          ) : (
            <div className="space-y-2 max-h-96 overflow-y-auto">
              {executions.map((ex) => (
                <div key={String(ex.id)} className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-white">
                      {String(ex.project_name || ex.current_stage)}
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusBadge status={String(ex.status)} />
                      {ex.status === 'FAILED' && (
                        <button
                          onClick={() => runAction({ action: 'retry', executionId: ex.id })}
                          className="btn-glass px-2 py-1 rounded text-[11px] flex items-center gap-1 text-cyan-300"
                        >
                          <RotateCcw className="w-3 h-3" /> Retry
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    Trigger: {String(ex.trigger_source)} • Stage: {String(ex.current_stage)} • {formatDateShort(String(ex.started_at))}
                  </p>
                  {Boolean(ex.error_message) && (
                    <p className="text-[11px] text-rose-300 mt-1">{String(ex.error_message)}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="glass-card rounded-2xl p-5">
        <h3 className="text-sm font-semibold text-white mb-3">WF-13 Error & Rejection Log</h3>
        {errorLogs.length === 0 ? (
          <p className="text-xs text-slate-400">No errors logged.</p>
        ) : (
          <div className="space-y-2">
            {errorLogs.map((el) => (
              <div key={String(el.id)} className="p-3 rounded-xl bg-rose-500/[0.06] border border-rose-500/20 text-xs flex justify-between gap-3">
                <div>
                  <p className="font-medium text-rose-200">{String(el.failed_node)} ({String(el.request_id || '—')})</p>
                  <p className="text-[11px] text-slate-300 mt-0.5">{String(el.error_message)}</p>
                </div>
                <StatusBadge status={String(el.recovery_status)} />
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
